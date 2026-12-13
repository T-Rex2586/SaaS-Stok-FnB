import { PlanTier } from "@prisma/client";
import { getCurrentPeriodYmWib, SAAS_PLANS } from "@/domain/saas/plans";
import { adminPrisma } from "@/lib/db/prisma";

export async function getSuperAdminOverview() {
  const periodYm = getCurrentPeriodYmWib();

  const [tenants, usageThisMonth] = await Promise.all([
    adminPrisma.tenant.findMany({
      include: {
        subscription: true,
        _count: {
          select: {
            users: true,
            outlets: true,
            receipts: true,
            menus: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    adminPrisma.usageCounter.findMany({
      where: { periodYm },
    }),
  ]);

  const usageMap = new Map(usageThisMonth.map((u) => [u.tenantId, u]));

  let activePaidCount = 0;
  let trialingCount = 0;
  let suspendedCount = 0;
  let mrrRupiah = 0;
  let totalScansMonth = 0;
  let totalGeminiCallsMonth = 0;

  const tenantRows = tenants.map((t) => {
    const sub = t.subscription;
    const usage = usageMap.get(t.id);
    if (t.isSuspended) suspendedCount++;
    if (sub?.status === "ACTIVE" && sub.priceMonthlyRp > 0) {
      activePaidCount++;
      mrrRupiah += sub.priceMonthlyRp;
    } else if (!sub || sub.status === "TRIALING") {
      trialingCount++;
    }

    totalScansMonth += usage?.receiptScansUsed ?? 0;
    totalGeminiCallsMonth += usage?.geminiCallsUsed ?? 0;

    return {
      id: t.id,
      name: t.name,
      businessType: t.businessType,
      isSuspended: t.isSuspended,
      suspendedReason: t.suspendedReason,
      createdAt: t.createdAt,
      planTier: sub?.planTier ?? "FREE_TRIAL",
      subscriptionStatus: sub?.status ?? "TRIALING",
      monthlyScanLimit: sub?.monthlyScanLimit ?? 15,
      receiptScansUsed: usage?.receiptScansUsed ?? 0,
      geminiCallsUsed: usage?.geminiCallsUsed ?? 0,
      storageBytesUsed: (usage?.storageBytesUsed ?? 0n).toString(),
      usersCount: t._count.users,
      outletsCount: t._count.outlets,
      receiptsCount: t._count.receipts,
      menusCount: t._count.menus,
    };
  });

  return {
    periodYm,
    metrics: {
      totalTenants: tenants.length,
      activePaidCount,
      trialingCount,
      suspendedCount,
      mrrRupiah,
      totalScansMonth,
      totalGeminiCallsMonth,
    },
    tenants: tenantRows,
  };
}

export async function setTenantSuspensionByAdmin(params: {
  actorUserId: string;
  targetTenantId: string;
  isSuspended: boolean;
  reason?: string;
}) {
  const updated = await adminPrisma.tenant.update({
    where: { id: params.targetTenantId },
    data: {
      isSuspended: params.isSuspended,
      suspendedReason: params.isSuspended
        ? params.reason?.trim() || "Penangguhan administratif platform"
        : null,
    },
  });

  await adminPrisma.auditLog.create({
    data: {
      tenantId: params.targetTenantId,
      actorUserId: params.actorUserId,
      action: params.isSuspended ? "TENANT_SUSPENDED" : "TENANT_UNSUSPENDED",
      entityType: "TENANT",
      entityId: params.targetTenantId,
      metadata: { reason: updated.suspendedReason },
    },
  });

  return updated;
}

export async function overrideTenantPlanByAdmin(params: {
  actorUserId: string;
  targetTenantId: string;
  planTier: PlanTier;
}) {
  const plan = SAAS_PLANS[params.planTier];
  const now = new Date();
  const periodEnd = new Date(now);
  periodEnd.setDate(periodEnd.getDate() + (plan.trialDays || 30));

  const sub = await adminPrisma.subscription.upsert({
    where: { tenantId: params.targetTenantId },
    update: {
      planTier: params.planTier,
      status: params.planTier === "FREE_TRIAL" ? "TRIALING" : "ACTIVE",
      monthlyScanLimit: plan.monthlyScanLimit,
      maxOutlets: plan.maxOutlets,
      maxStaffUsers: plan.maxStaffUsers,
      priceMonthlyRp: plan.priceMonthlyRp,
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
    },
    create: {
      tenantId: params.targetTenantId,
      planTier: params.planTier,
      status: params.planTier === "FREE_TRIAL" ? "TRIALING" : "ACTIVE",
      monthlyScanLimit: plan.monthlyScanLimit,
      maxOutlets: plan.maxOutlets,
      maxStaffUsers: plan.maxStaffUsers,
      priceMonthlyRp: plan.priceMonthlyRp,
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
    },
  });

  await adminPrisma.auditLog.create({
    data: {
      tenantId: params.targetTenantId,
      actorUserId: params.actorUserId,
      action: "ADMIN_PLAN_OVERRIDE",
      entityType: "SUBSCRIPTION",
      entityId: sub.id,
      metadata: { planTier: params.planTier },
    },
  });

  return sub;
}
