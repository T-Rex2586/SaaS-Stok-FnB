import { describe, expect, it } from "vitest";
import { calculateOjolChannelPricing } from "./ojol-calculator";

describe("Indonesian Ojol Delivery Channel Pricing Calculator (Pure Domain)", () => {
  it("menjaga laba bersih Rupiah di GoFood setara makan di tempat setelah komisi 20% + Rp1.000 + kemasan Rp500", () => {
    // Paket Ayam Geprek: HPP makan di tempat Rp10.824, harga warung Rp16.000 -> laba warung Rp5.176.
    // Di GoFood: tambah kemasan Rp500 (HPP efektif Rp11.324), biaya transaksi Rp1.000, komisi 20%.
    // Butuh dana kotor sebelum komisi = (11.324 + 5.176 + 1.000) / 0.80 = 17.500 / 0.80 = Rp21.875 -> psikologis Rp22.000.
    const res = calculateOjolChannelPricing({
      channel: "GOFOOD",
      baseHppRp: 10824,
      dineInPriceRp: 16000,
      targetNetMarginPct: 40,
      goalMode: "MATCH_DINE_IN_PROFIT",
      commissionPct: 20,
      taxOnCommissionPct: 0,
      fixedPlatformFeeRp: 1000,
      extraPackagingRp: 500,
      merchantPromoPct: 0,
      merchantPromoFixedRp: 0,
      activeListedPriceRp: 18000, // Banyak UMKM cuma menaikkan Rp2.000 di ojol sehingga bocor!
    });

    expect(res.rawRecommendedListedPriceRp).toBe(21875);
    expect(res.psychologicalListedPriceRp).toBe(22000);
    // Pada Rp22.000: potongan 20% (Rp4.400) + Rp1.000 = Rp5.400 -> cair Rp16.600 -> kurangi HPP Rp11.324 = laba Rp5.276!
    expect(res.recommendedBreakdown.netPayoutToMerchantRp).toBe(16600);
    expect(res.recommendedBreakdown.netProfitRp).toBe(5276);

    // Sedangkan pada harga lama Rp18.000: cair 18.000 - 3.600 - 1.000 = 13.400 -> laba cuma Rp2.076 (< Rp5.176) -> ALERT!
    expect(res.activeBreakdown?.netProfitRp).toBe(2076);
    expect(res.isChannelMarginAlert).toBe(true);
  });

  it("memperhitungkan PPN 11% atas komisi GrabFood/ShopeeFood serta subsidi promo diskon toko 10%", () => {
    const res = calculateOjolChannelPricing({
      channel: "SHOPEEFOOD",
      baseHppRp: 10000,
      dineInPriceRp: 15000,
      targetNetMarginPct: 40,
      goalMode: "TARGET_NET_MARGIN",
      commissionPct: 20,
      taxOnCommissionPct: 11, // Efektif 22.2%
      extraPackagingRp: 500, // HPP efektif Rp10.500 -> butuh net payout 10.500 / 0.60 = Rp17.500
      merchantPromoPct: 10, // Total potongan proporsional 32.2% -> keepFraction 0.678
    });

    expect(res.effectiveCommissionRatePct).toBe(22.2);
    expect(res.targetNetPayoutRp).toBe(17500);
    expect(res.psychologicalListedPriceRp).toBeGreaterThanOrEqual(
      res.rawRecommendedListedPriceRp - 150
    );
    expect(res.recommendedBreakdown.netProfitRp).toBeGreaterThan(0);
  });

  it("menandai sehat (isChannelMarginAlert = false) apabila harga tayang ojol sudah menutup target margin", () => {
    const res = calculateOjolChannelPricing({
      channel: "GRABFOOD",
      baseHppRp: 1676, // Es Teh Manis Jumbo
      dineInPriceRp: 5000,
      targetNetMarginPct: 60,
      goalMode: "MATCH_DINE_IN_PROFIT",
      commissionPct: 20,
      taxOnCommissionPct: 11,
      extraPackagingRp: 0,
      activeListedPriceRp: 7000,
    });

    expect(res.isChannelMarginAlert).toBe(false);
  });
});
