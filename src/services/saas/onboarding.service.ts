import {
  BUSINESS_PRESETS,
  BusinessPresetKey,
} from "@/domain/saas/onboarding-templates";
import { SAAS_PLANS } from "@/domain/saas/plans";
import { hashPassword } from "@/lib/auth/password";
import { adminPrisma } from "@/lib/db/prisma";
import {
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "@/services/email/resend.service";
import { generateOpaqueToken, hashOpaqueToken } from "./token.util";

export interface SelfServiceRegisterInput {
  businessName: string;
  outletName?: string;
  outletAddress?: string;
  businessPreset: BusinessPresetKey;
  ownerName: string;
  email: string;
  password: string;
}

function slugifyTenant(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${base || "usaha"}-${rand}`;
}

export async function registerNewTenantSelfService(
  input: SelfServiceRegisterInput
) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existingUser = await adminPrisma.user.findUnique({
    where: { email: normalizedEmail },
  });
  if (existingUser) {
    throw new Error("Email tersebut sudah terdaftar. Silakan masuk atau gunakan fitur lupa kata sandi.");
  }

  const passwordHash = await hashPassword(input.password);
  const { rawToken, tokenHash } = generateOpaqueToken();
  const trialPlan = SAAS_PLANS.FREE_TRIAL;
  const trialEnd = new Date();
  trialEnd.setDate(trialEnd.getDate() + trialPlan.trialDays);

  const verifyExpires = new Date();
  verifyExpires.setHours(verifyExpires.getHours() + 24);

  const preset = BUSINESS_PRESETS[input.businessPreset] ?? BUSINESS_PRESETS.KOSONG;

  const created = await adminPrisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.create({
      data: {
        name: input.businessName.trim(),
        slug: slugifyTenant(input.businessName),
        businessType: input.businessPreset,
        defaultCostingMethod: "WEIGHTED_AVG",
        timezone: "Asia/Jakarta",
      },
    });

    const outlet = await tx.outlet.create({
      data: {
        tenantId: tenant.id,
        name: input.outletName?.trim() || "Outlet Utama",
        address: input.outletAddress?.trim() || null,
        isDefault: true,
      },
    });

    await tx.subscription.create({
      data: {
        tenantId: tenant.id,
        planTier: "FREE_TRIAL",
        status: "TRIALING",
        monthlyScanLimit: trialPlan.monthlyScanLimit,
        maxOutlets: trialPlan.maxOutlets,
        maxStaffUsers: trialPlan.maxStaffUsers,
        priceMonthlyRp: 0,
        currentPeriodEnd: trialEnd,
      },
    });

    const user = await tx.user.create({
      data: {
        tenantId: tenant.id,
        defaultOutletId: outlet.id,
        fullName: input.ownerName.trim(),
        email: normalizedEmail,
        passwordHash,
        role: "OWNER",
      },
    });

    await tx.authToken.create({
      data: {
        userId: user.id,
        tokenHash,
        purpose: "EMAIL_VERIFY",
        expiresAt: verifyExpires,
      },
    });

    for (const ing of preset.ingredients) {
      await tx.ingredient.create({
        data: {
          tenantId: tenant.id,
          name: ing.name,
          category: ing.category,
          baseUnit: ing.baseUnit,
          currentStock: 0,
          minStock: ing.minStock,
          units: {
            create: ing.units.map((u) => ({
              tenantId: tenant.id,
              unitName: u.unitName,
              toBaseFactor: u.toBaseFactor,
            })),
          },
        },
      });
    }

    await tx.auditLog.create({
      data: {
        tenantId: tenant.id,
        actorUserId: user.id,
        action: "TENANT_REGISTERED",
        entityType: "TENANT",
        entityId: tenant.id,
        metadata: {
          preset: input.businessPreset,
          seededIngredients: preset.ingredients.length,
        },
      },
    });

    return { tenant, outlet, user };
  });

  const emailDelivery = await sendVerificationEmail({
    to: created.user.email,
    fullName: created.user.fullName,
    tenantName: created.tenant.name,
    rawToken,
  });

  return {
    ...created,
    emailDelivery,
  };
}

export async function verifyEmailWithToken(rawToken: string) {
  const tokenHash = hashOpaqueToken(rawToken);
  const record = await adminPrisma.authToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!record || record.purpose !== "EMAIL_VERIFY") {
    throw new Error("Tautan verifikasi tidak valid.");
  }
  if (record.consumedAt) {
    return { alreadyVerified: true, email: record.user.email };
  }
  if (record.expiresAt.getTime() < Date.now()) {
    throw new Error("Tautan verifikasi sudah kedaluwarsa. Minta kirim ulang dari halaman pengaturan.");
  }

  await adminPrisma.$transaction([
    adminPrisma.authToken.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    }),
    adminPrisma.user.update({
      where: { id: record.userId },
      data: { emailVerifiedAt: new Date() },
    }),
  ]);

  return { alreadyVerified: false, email: record.user.email };
}

export async function requestPasswordReset(email: string) {
  const normalized = email.trim().toLowerCase();
  const user = await adminPrisma.user.findUnique({
    where: { email: normalized },
  });

  // Avoid leaking whether an email address exists in the database.
  if (!user || !user.isActive) {
    return { sent: true, previewUrl: undefined };
  }

  const { rawToken, tokenHash } = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

  await adminPrisma.authToken.create({
    data: {
      userId: user.id,
      tokenHash,
      purpose: "PASSWORD_RESET",
      expiresAt,
    },
  });

  const delivery = await sendPasswordResetEmail({
    to: user.email,
    fullName: user.fullName,
    rawToken,
  });

  return {
    sent: true,
    provider: delivery.provider,
    previewUrl: process.env.NODE_ENV !== "production" ? delivery.previewUrl : undefined,
  };
}

export async function resetPasswordWithToken(rawToken: string, newPassword: string) {
  const tokenHash = hashOpaqueToken(rawToken);
  const record = await adminPrisma.authToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!record || record.purpose !== "PASSWORD_RESET") {
    throw new Error("Tautan atur ulang sandi tidak ditemukan.");
  }
  if (record.consumedAt) {
    throw new Error("Tautan ini sudah pernah digunakan.");
  }
  if (record.expiresAt.getTime() < Date.now()) {
    throw new Error("Tautan atur ulang sandi sudah kedaluwarsa (lebih dari 1 jam).");
  }

  const passwordHash = await hashPassword(newPassword);
  await adminPrisma.$transaction([
    adminPrisma.authToken.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    }),
    adminPrisma.user.update({
      where: { id: record.userId },
      data: { passwordHash },
    }),
  ]);

  return { email: record.user.email };
}
