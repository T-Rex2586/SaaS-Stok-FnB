import { Prisma } from "@prisma/client";
import {
  evaluateScanQuota,
  getCurrentPeriodYmWib,
  SAAS_PLANS,
} from "@/domain/saas/plans";
import { withTenantRLS } from "@/lib/db/rls";

export class QuotaExceededError extends Error {
  status = 402;
  constructor(message: string) {
    super(message);
  }
}

export async function ensureTenantSubscriptionInTx(
  tx: Prisma.TransactionClient,
  tenantId: string
) {
  const existing = await tx.subscription.findUnique({
    where: { tenantId },
  });
  if (existing) return existing;

  const trialCfg = SAAS_PLANS.FREE_TRIAL;
  const periodEnd = new Date();
  periodEnd.setDate(periodEnd.getDate() + trialCfg.trialDays);

  return tx.subscription.create({
    data: {
      tenantId,
      planTier: "FREE_TRIAL",
      status: "TRIALING",
      monthlyScanLimit: trialCfg.monthlyScanLimit,
      maxOutlets: trialCfg.maxOutlets,
      maxStaffUsers: trialCfg.maxStaffUsers,
      priceMonthlyRp: 0,
      currentPeriodEnd: periodEnd,
    },
  });
}

export async function assertTenantCanScanReceipt(tenantId: string) {
  const periodYm = getCurrentPeriodYmWib();

  return withTenantRLS(tenantId, async (tx) => {
    const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
    if (tenant?.isSuspended) {
      throw new QuotaExceededError(
        `Akses usaha ditangguhkan: ${tenant.suspendedReason || "Hubungi dukungan HPPin."}`
      );
    }

    const [sub, usage] = await Promise.all([
      ensureTenantSubscriptionInTx(tx, tenantId),
      tx.usageCounter.findUnique({
        where: { tenantId_periodYm: { tenantId, periodYm } },
      }),
    ]);

    const check = evaluateScanQuota({
      status: sub.status,
      currentPeriodEnd: sub.currentPeriodEnd,
      monthlyScanLimit: sub.monthlyScanLimit,
      receiptScansUsed: usage?.receiptScansUsed ?? 0,
    });

    if (!check.allowed) {
      throw new QuotaExceededError(
        check.reason || "Kuota scan struk bulan ini telah habis."
      );
    }

    return check;
  });
}

export async function recordReceiptUsageInTx(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string;
    usedGemini: boolean;
    uploadedBytes: number;
  }
) {
  const periodYm = getCurrentPeriodYmWib();
  return tx.usageCounter.upsert({
    where: {
      tenantId_periodYm: {
        tenantId: params.tenantId,
        periodYm,
      },
    },
    update: {
      receiptScansUsed: { increment: 1 },
      geminiCallsUsed: { increment: params.usedGemini ? 1 : 0 },
      storageBytesUsed: { increment: BigInt(Math.max(0, params.uploadedBytes)) },
    },
    create: {
      tenantId: params.tenantId,
      periodYm,
      receiptScansUsed: 1,
      geminiCallsUsed: params.usedGemini ? 1 : 0,
      storageBytesUsed: BigInt(Math.max(0, params.uploadedBytes)),
    },
  });
}

export async function logTenantAuditInTx(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string;
    actorUserId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    metadata?: Record<string, unknown>;
  }
) {
  return tx.auditLog.create({
    data: {
      tenantId: params.tenantId,
      actorUserId: params.actorUserId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      metadata: (params.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });
}
