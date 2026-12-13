export type PlanTierCode = "FREE_TRIAL" | "STARTER" | "PRO";
export type SubscriptionStatusCode =
  | "TRIALING"
  | "ACTIVE"
  | "PAST_DUE"
  | "CANCELED";

export interface PlanEntitlement {
  tier: PlanTierCode;
  name: string;
  priceMonthlyRp: number;
  monthlyScanLimit: number;
  maxOutlets: number;
  maxStaffUsers: number;
  trialDays: number;
  summary: string;
}

export const SAAS_PLANS: Record<PlanTierCode, PlanEntitlement> = {
  FREE_TRIAL: {
    tier: "FREE_TRIAL",
    name: "Uji Coba 14 Hari",
    priceMonthlyRp: 0,
    monthlyScanLimit: 15,
    maxOutlets: 1,
    maxStaffUsers: 2,
    trialDays: 14,
    summary: "15 scan nota per bulan, 1 outlet, maksimal 2 akun staf.",
  },
  STARTER: {
    tier: "STARTER",
    name: "Paket Warung",
    priceMonthlyRp: 49_000,
    monthlyScanLimit: 120,
    maxOutlets: 1,
    maxStaffUsers: 3,
    trialDays: 0,
    summary: "120 scan nota per bulan, 1 outlet, maksimal 3 akun staf.",
  },
  PRO: {
    tier: "PRO",
    name: "Paket Multi-Cabang",
    priceMonthlyRp: 129_000,
    monthlyScanLimit: 500,
    maxOutlets: 5,
    maxStaffUsers: 15,
    trialDays: 0,
    summary: "500 scan nota per bulan, hingga 5 outlet dan 15 akun staf.",
  },
};

export interface QuotaCheckResult {
  allowed: boolean;
  reason?: string;
  remaining: number;
  limit: number;
  used: number;
}

export function getCurrentPeriodYmWib(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).format(now);
  return parts.slice(0, 7);
}

export function evaluateScanQuota(params: {
  status: SubscriptionStatusCode;
  currentPeriodEnd: Date;
  monthlyScanLimit: number;
  receiptScansUsed: number;
  now?: Date;
}): QuotaCheckResult {
  const now = params.now ?? new Date();

  if (params.status === "CANCELED") {
    return {
      allowed: false,
      reason: "Langganan usaha telah berakhir. Aktifkan paket untuk melanjutkan scan nota.",
      remaining: 0,
      limit: params.monthlyScanLimit,
      used: params.receiptScansUsed,
    };
  }

  if (params.currentPeriodEnd.getTime() < now.getTime()) {
    return {
      allowed: false,
      reason: "Masa aktif paket atau masa uji coba telah habis. Silakan perpanjang paket.",
      remaining: 0,
      limit: params.monthlyScanLimit,
      used: params.receiptScansUsed,
    };
  }

  const remaining = Math.max(0, params.monthlyScanLimit - params.receiptScansUsed);
  if (params.receiptScansUsed >= params.monthlyScanLimit) {
    return {
      allowed: false,
      reason: `Kuota scan nota bulan ini telah penuh (${params.receiptScansUsed}/${params.monthlyScanLimit}). Naikkan paket untuk menambah kuota.`,
      remaining: 0,
      limit: params.monthlyScanLimit,
      used: params.receiptScansUsed,
    };
  }

  return {
    allowed: true,
    remaining,
    limit: params.monthlyScanLimit,
    used: params.receiptScansUsed,
  };
}

export function evaluateResourceLimit(
  currentCount: number,
  maxAllowed: number,
  resourceLabel: string
): QuotaCheckResult {
  const remaining = Math.max(0, maxAllowed - currentCount);
  if (currentCount >= maxAllowed) {
    return {
      allowed: false,
      reason: `Batas ${resourceLabel} pada paket saat ini telah tercapai (${currentCount}/${maxAllowed}).`,
      remaining: 0,
      limit: maxAllowed,
      used: currentCount,
    };
  }
  return {
    allowed: true,
    remaining,
    limit: maxAllowed,
    used: currentCount,
  };
}

// Sliding-window rate limiter per tenant to protect OCR endpoints from burst abuse.
const rateBuckets = new Map<string, number[]>();

export function checkSlidingWindowRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  nowMs: number = Date.now()
): { allowed: boolean; retryAfterSec: number } {
  const cutoff = nowMs - windowMs;
  const timestamps = (rateBuckets.get(key) ?? []).filter((t) => t > cutoff);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0]!;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    rateBuckets.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(nowMs);
  rateBuckets.set(key, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}
