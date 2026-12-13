import { CostingMethod, PlanTier } from "@prisma/client";
import {
  evaluateResourceLimit,
  getCurrentPeriodYmWib,
  SAAS_PLANS,
} from "@/domain/saas/plans";
import { hashPassword } from "@/lib/auth/password";
import { adminPrisma } from "@/lib/db/prisma";
import { withTenantRLS } from "@/lib/db/rls";
import {
  sendInvoicePaidEmail,
  sendStaffInvitationEmail,
} from "@/services/email/resend.service";
import {
  ensureTenantSubscriptionInTx,
  logTenantAuditInTx,
} from "./metering.service";
import { generateOpaqueToken, hashOpaqueToken } from "./token.util";

export async function getTenantSettingsAndBilling(tenantId: string) {
  const periodYm = getCurrentPeriodYmWib();

  return withTenantRLS(tenantId, async (tx) => {
    const subscription = await ensureTenantSubscriptionInTx(tx, tenantId);
    const [tenant, outlets, members, invitations, usage, invoices, auditLogs] =
      await Promise.all([
        tx.tenant.findUniqueOrThrow({ where: { id: tenantId } }),
        tx.outlet.findMany({ orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] }),
        tx.user.findMany({
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
            isActive: true,
            emailVerifiedAt: true,
            createdAt: true,
            defaultOutlet: { select: { id: true, name: true } },
          },
          orderBy: [{ role: "asc" }, { createdAt: "asc" }],
        }),
        tx.staffInvitation.findMany({
          where: { status: "PENDING" },
          orderBy: { createdAt: "desc" },
        }),
        tx.usageCounter.findUnique({
          where: { tenantId_periodYm: { tenantId, periodYm } },
        }),
        tx.billingInvoice.findMany({
          orderBy: { createdAt: "desc" },
          take: 15,
        }),
        tx.auditLog.findMany({
          include: { actor: { select: { fullName: true, email: true } } },
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
      ]);

    const activeStaffCount = members.filter(
      (m) => m.role === "STAFF" && m.isActive
    ).length;

    return {
      tenant,
      subscription,
      plansCatalog: Object.values(SAAS_PLANS),
      usage: {
        periodYm,
        receiptScansUsed: usage?.receiptScansUsed ?? 0,
        monthlyScanLimit: subscription.monthlyScanLimit,
        geminiCallsUsed: usage?.geminiCallsUsed ?? 0,
        storageBytesUsed: (usage?.storageBytesUsed ?? 0n).toString(),
        outletsUsed: outlets.length,
        maxOutlets: subscription.maxOutlets,
        staffUsed: activeStaffCount + invitations.length,
        maxStaffUsers: subscription.maxStaffUsers,
      },
      outlets,
      members,
      invitations,
      invoices,
      auditLogs,
    };
  });
}

export async function updateTenantProfileSettings(params: {
  tenantId: string;
  actorUserId: string;
  name: string;
  defaultCostingMethod: CostingMethod;
}) {
  return withTenantRLS(params.tenantId, async (tx) => {
    const updated = await tx.tenant.update({
      where: { id: params.tenantId },
      data: {
        name: params.name.trim(),
        defaultCostingMethod: params.defaultCostingMethod,
      },
    });
    await logTenantAuditInTx(tx, {
      tenantId: params.tenantId,
      actorUserId: params.actorUserId,
      action: "TENANT_PROFILE_UPDATED",
      entityType: "TENANT",
      entityId: params.tenantId,
      metadata: {
        name: updated.name,
        defaultCostingMethod: updated.defaultCostingMethod,
      },
    });
    return updated;
  });
}

export async function createAdditionalOutlet(params: {
  tenantId: string;
  actorUserId: string;
  name: string;
  address?: string;
}) {
  return withTenantRLS(params.tenantId, async (tx) => {
    const [sub, currentCount] = await Promise.all([
      ensureTenantSubscriptionInTx(tx, params.tenantId),
      tx.outlet.count(),
    ]);

    const limitCheck = evaluateResourceLimit(
      currentCount,
      sub.maxOutlets,
      "cabang/outlet"
    );
    if (!limitCheck.allowed) {
      throw new Error(limitCheck.reason);
    }

    const outlet = await tx.outlet.create({
      data: {
        tenantId: params.tenantId,
        name: params.name.trim(),
        address: params.address?.trim() || null,
        isDefault: false,
      },
    });

    await logTenantAuditInTx(tx, {
      tenantId: params.tenantId,
      actorUserId: params.actorUserId,
      action: "OUTLET_CREATED",
      entityType: "OUTLET",
      entityId: outlet.id,
      metadata: { name: outlet.name },
    });

    return outlet;
  });
}

export async function inviteStaffMember(params: {
  tenantId: string;
  actorUserId: string;
  inviterName: string;
  tenantName: string;
  email: string;
  fullName: string;
  role: "OWNER" | "STAFF";
  outletId?: string;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const existingGlobal = await adminPrisma.user.findUnique({
    where: { email: normalizedEmail },
  });
  if (existingGlobal) {
    throw new Error("Email tersebut sudah terdaftar pada sebuah akun HPPin.");
  }

  const { rawToken, tokenHash } = generateOpaqueToken();
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  const invitation = await withTenantRLS(params.tenantId, async (tx) => {
    const [sub, activeStaff, pendingInvites] = await Promise.all([
      ensureTenantSubscriptionInTx(tx, params.tenantId),
      tx.user.count({ where: { role: "STAFF", isActive: true } }),
      tx.staffInvitation.count({ where: { status: "PENDING" } }),
    ]);

    if (params.role === "STAFF") {
      const limitCheck = evaluateResourceLimit(
        activeStaff + pendingInvites,
        sub.maxStaffUsers,
        "akun staf"
      );
      if (!limitCheck.allowed) {
        throw new Error(limitCheck.reason);
      }
    }

    const created = await tx.staffInvitation.create({
      data: {
        tenantId: params.tenantId,
        outletId: params.outletId || null,
        invitedById: params.actorUserId,
        email: normalizedEmail,
        fullName: params.fullName.trim(),
        role: params.role,
        tokenHash,
        status: "PENDING",
        expiresAt,
      },
    });

    await logTenantAuditInTx(tx, {
      tenantId: params.tenantId,
      actorUserId: params.actorUserId,
      action: "STAFF_INVITED",
      entityType: "STAFF_INVITATION",
      entityId: created.id,
      metadata: { email: normalizedEmail, role: params.role },
    });

    return created;
  });

  const emailDelivery = await sendStaffInvitationEmail({
    to: normalizedEmail,
    staffName: params.fullName.trim(),
    tenantName: params.tenantName,
    inviterName: params.inviterName,
    role: params.role,
    rawToken,
  });

  return {
    invitation,
    emailDelivery,
  };
}

export async function inspectStaffInvitation(rawToken: string) {
  const tokenHash = hashOpaqueToken(rawToken);
  const inv = await adminPrisma.staffInvitation.findUnique({
    where: { tokenHash },
    include: { tenant: { select: { name: true } } },
  });

  if (!inv || inv.status !== "PENDING") {
    throw new Error("Undangan tidak ditemukan atau sudah tidak berlaku.");
  }
  if (inv.expiresAt.getTime() < Date.now()) {
    throw new Error("Undangan ini telah melewati batas waktu 7 hari.");
  }

  return {
    email: inv.email,
    fullName: inv.fullName,
    role: inv.role,
    tenantName: inv.tenant.name,
  };
}

export async function acceptStaffInvitation(params: {
  rawToken: string;
  password: string;
}) {
  const tokenHash = hashOpaqueToken(params.rawToken);
  const inv = await adminPrisma.staffInvitation.findUnique({
    where: { tokenHash },
    include: {
      tenant: {
        include: { outlets: { orderBy: { isDefault: "desc" } } },
      },
    },
  });

  if (!inv || inv.status !== "PENDING") {
    throw new Error("Undangan tidak valid atau sudah digunakan.");
  }
  if (inv.expiresAt.getTime() < Date.now()) {
    throw new Error("Undangan telah kedaluwarsa.");
  }

  const passwordHash = await hashPassword(params.password);
  const outletId = inv.outletId ?? inv.tenant.outlets[0]?.id ?? null;

  return adminPrisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        tenantId: inv.tenantId,
        defaultOutletId: outletId,
        fullName: inv.fullName,
        email: inv.email,
        passwordHash,
        role: inv.role,
        emailVerifiedAt: new Date(),
      },
    });

    await tx.staffInvitation.update({
      where: { id: inv.id },
      data: { status: "ACCEPTED", acceptedAt: new Date() },
    });

    await tx.auditLog.create({
      data: {
        tenantId: inv.tenantId,
        actorUserId: user.id,
        action: "STAFF_INVITATION_ACCEPTED",
        entityType: "USER",
        entityId: user.id,
      },
    });

    return { user, tenant: inv.tenant, outletId: outletId ?? "" };
  });
}

export async function toggleTeamMemberStatus(params: {
  tenantId: string;
  actorUserId: string;
  targetUserId: string;
  isActive: boolean;
}) {
  if (params.actorUserId === params.targetUserId && !params.isActive) {
    throw new Error("Anda tidak dapat menonaktifkan akun Anda sendiri.");
  }

  return withTenantRLS(params.tenantId, async (tx) => {
    const updated = await tx.user.update({
      where: { id: params.targetUserId },
      data: { isActive: params.isActive },
    });

    await logTenantAuditInTx(tx, {
      tenantId: params.tenantId,
      actorUserId: params.actorUserId,
      action: params.isActive ? "USER_REACTIVATED" : "USER_DEACTIVATED",
      entityType: "USER",
      entityId: updated.id,
      metadata: { email: updated.email },
    });

    return updated;
  });
}

export async function createPlanUpgradeInvoice(params: {
  tenantId: string;
  actorUserId: string;
  targetPlan: "STARTER" | "PRO";
  paymentMethod: "QRIS" | "VIRTUAL_ACCOUNT";
}) {
  const plan = SAAS_PLANS[params.targetPlan];
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = Math.floor(1000 + Math.random() * 9000);
  const invoiceNumber = `INV-${datePart}-${suffix}`;
  const dueDate = new Date(Date.now() + 24 * 60 * 60 * 1000);

  return withTenantRLS(params.tenantId, async (tx) => {
    const invoice = await tx.billingInvoice.create({
      data: {
        tenantId: params.tenantId,
        invoiceNumber,
        planTier: params.targetPlan,
        amountRp: plan.priceMonthlyRp,
        status: "PENDING",
        paymentMethod: params.paymentMethod,
        dueDate,
      },
    });

    await logTenantAuditInTx(tx, {
      tenantId: params.tenantId,
      actorUserId: params.actorUserId,
      action: "INVOICE_CREATED",
      entityType: "BILLING_INVOICE",
      entityId: invoice.id,
      metadata: { invoiceNumber, targetPlan: params.targetPlan },
    });

    return invoice;
  });
}

export async function markInvoicePaidAndActivate(params: {
  invoiceId: string;
  externalRef?: string;
}) {
  const invoice = await adminPrisma.billingInvoice.findUnique({
    where: { id: params.invoiceId },
    include: {
      tenant: {
        include: {
          users: { where: { role: "OWNER", isActive: true }, take: 1 },
        },
      },
    },
  });

  if (!invoice) {
    throw new Error("Tagihan tidak ditemukan.");
  }
  if (invoice.status === "PAID") {
    return { alreadyPaid: true, invoice };
  }

  const plan = SAAS_PLANS[invoice.planTier as PlanTier];
  const now = new Date();
  const periodEnd = new Date(now);
  periodEnd.setDate(periodEnd.getDate() + 30);

  const result = await adminPrisma.$transaction(async (tx) => {
    const paidInv = await tx.billingInvoice.update({
      where: { id: invoice.id },
      data: {
        status: "PAID",
        paidAt: now,
        externalRef: params.externalRef || `PAID-${now.getTime()}`,
      },
    });

    const sub = await tx.subscription.upsert({
      where: { tenantId: invoice.tenantId },
      update: {
        planTier: invoice.planTier,
        status: "ACTIVE",
        monthlyScanLimit: plan.monthlyScanLimit,
        maxOutlets: plan.maxOutlets,
        maxStaffUsers: plan.maxStaffUsers,
        priceMonthlyRp: plan.priceMonthlyRp,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      },
      create: {
        tenantId: invoice.tenantId,
        planTier: invoice.planTier,
        status: "ACTIVE",
        monthlyScanLimit: plan.monthlyScanLimit,
        maxOutlets: plan.maxOutlets,
        maxStaffUsers: plan.maxStaffUsers,
        priceMonthlyRp: plan.priceMonthlyRp,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      },
    });

    await tx.auditLog.create({
      data: {
        tenantId: invoice.tenantId,
        action: "SUBSCRIPTION_ACTIVATED",
        entityType: "SUBSCRIPTION",
        entityId: sub.id,
        metadata: {
          invoiceNumber: invoice.invoiceNumber,
          planTier: invoice.planTier,
        },
      },
    });

    return { paidInv, sub };
  });

  const ownerEmail = invoice.tenant.users[0]?.email;
  if (ownerEmail) {
    await sendInvoicePaidEmail({
      to: ownerEmail,
      tenantName: invoice.tenant.name,
      invoiceNumber: invoice.invoiceNumber,
      planName: plan.name,
      amountRp: invoice.amountRp,
      periodEnd,
    }).catch(() => null);
  }

  return {
    alreadyPaid: false,
    invoice: result.paidInv,
    subscription: result.sub,
  };
}
