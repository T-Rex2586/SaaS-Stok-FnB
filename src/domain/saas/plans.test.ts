import { describe, expect, it } from "vitest";
import {
  checkSlidingWindowRateLimit,
  evaluateResourceLimit,
  evaluateScanQuota,
  getCurrentPeriodYmWib,
  SAAS_PLANS,
} from "./plans";

describe("SaaS Plans, Metering & Rate Limiter (Pure Domain)", () => {
  it("mengizinkan scan struk selama masa aktif berlaku dan kuota belum habis", () => {
    const future = new Date("2026-12-31T00:00:00Z");
    const now = new Date("2026-12-08T00:00:00Z");

    const check = evaluateScanQuota({
      status: "TRIALING",
      currentPeriodEnd: future,
      monthlyScanLimit: SAAS_PLANS.FREE_TRIAL.monthlyScanLimit,
      receiptScansUsed: 14,
      now,
    });

    expect(check.allowed).toBe(true);
    expect(check.remaining).toBe(1);
  });

  it("menolak scan struk apabila kuota bulanan habis atau periode kedaluwarsa", () => {
    const future = new Date("2026-12-31T00:00:00Z");
    const past = new Date("2026-12-01T00:00:00Z");
    const now = new Date("2026-12-08T00:00:00Z");

    const fullQuota = evaluateScanQuota({
      status: "ACTIVE",
      currentPeriodEnd: future,
      monthlyScanLimit: 15,
      receiptScansUsed: 15,
      now,
    });
    expect(fullQuota.allowed).toBe(false);
    expect(fullQuota.reason).toContain("Kuota scan nota");

    const expired = evaluateScanQuota({
      status: "TRIALING",
      currentPeriodEnd: past,
      monthlyScanLimit: 15,
      receiptScansUsed: 2,
      now,
    });
    expect(expired.allowed).toBe(false);
    expect(expired.reason).toContain("Masa aktif");
  });

  it("memvalidasi batas jumlah outlet dan akun staf sesuai paket", () => {
    expect(evaluateResourceLimit(1, 1, "outlet").allowed).toBe(false);
    expect(evaluateResourceLimit(2, 3, "staf").allowed).toBe(true);
  });

  it("menghasilkan format periode YYYY-MM zona waktu Asia/Jakarta", () => {
    const ym = getCurrentPeriodYmWib(new Date("2026-12-08T01:00:00+07:00"));
    expect(ym).toBe("2026-12");
  });

  it("membatasi burst request menggunakan sliding window per tenant", () => {
    const key = "ocr:tenant-test-1";
    const t0 = 1_000_000;
    expect(checkSlidingWindowRateLimit(key, 2, 60_000, t0).allowed).toBe(true);
    expect(checkSlidingWindowRateLimit(key, 2, 60_000, t0 + 1000).allowed).toBe(true);

    const blocked = checkSlidingWindowRateLimit(key, 2, 60_000, t0 + 2000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(58);

    expect(checkSlidingWindowRateLimit(key, 2, 60_000, t0 + 61_000).allowed).toBe(true);
  });
});
