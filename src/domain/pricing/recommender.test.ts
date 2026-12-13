import { describe, expect, it } from "vitest";
import {
  calculatePriceRecommendation,
  roundToPsychologicalRupiah,
  simulateIngredientPriceChange,
} from "./recommender";

describe("Pricing Recommender & Simulator (Pure Domain)", () => {
  it("membulatkan harga ke titik psikologis UMKM Indonesia (Rp5.000, Rp15.000, Rp17.500, Rp18.000)", () => {
    expect(roundToPsychologicalRupiah(4789, 1676)).toBe(5000);
    expect(roundToPsychologicalRupiah(14850, 9000)).toBe(15000);
    expect(roundToPsychologicalRupiah(17200, 10000)).toBe(17500);
    expect(roundToPsychologicalRupiah(18040, 10824)).toBe(18000);
  });

  it("menghitung harga rekomendasi, margin aktual, break-even porsi, dan posisi kompetitor", () => {
    const rec = calculatePriceRecommendation({
      hppPerPortion: 10824,
      currentSellingPrice: 16000,
      targetMarginPct: 40,
      competitorPrice: 17500,
      fixedMonthlyCost: 3500000,
    });

    expect(rec.rawRecommendedPrice).toBe(18040);
    expect(rec.psychologicalPrice).toBe(18000);
    expect(rec.actualMarginPct).toBe(39.87);
    expect(rec.breakEvenPrice).toBe(10824);
    expect(rec.breakEvenMonthlyPortions).toBe(488); // ceil(3.500.000 / 7.176)
    expect(rec.competitorPosition).toBe("MATCH_COMPETITOR"); // beda Rp500 dari Rp17.500
  });

  it("mensimulasikan dampak kenaikan harga cabai rawit +40% terhadap HPP dan harga rekomendasi", () => {
    const sim = simulateIngredientPriceChange({
      menuHppInput: {
        portionYield: 1,
        costingMethod: "WEIGHTED_AVG",
        sellingPrice: 16000,
        targetMarginPct: 40,
        items: [
          {
            ingredientId: "ayam",
            ingredientName: "Ayam Potong",
            baseUnit: "pcs",
            qtyNeeded: 1,
            yieldPct: 100,
            avgCostMilli: 4_500_000n,
            lastCostMilli: 4_500_000n,
          },
          {
            ingredientId: "cabai",
            ingredientName: "Cabai Rawit",
            baseUnit: "g",
            qtyNeeded: 25,
            yieldPct: 90,
            avgCostMilli: 70_000n, // Rp1.944 -> naik 40% jadi Rp2.722 (+Rp778)
            lastCostMilli: 70_000n,
          },
        ],
        overheads: [{ name: "Gas & Box", amountPerPortion: 1200 }],
      },
      shocks: [{ ingredientId: "cabai", changePct: 40 }],
      competitorPrice: 17500,
    });

    expect(sim.simulatedHpp).toBeGreaterThan(sim.baselineHpp);
    expect(sim.hppDeltaRp).toBe(778);
    expect(sim.simulatedMarginPctAtCurrentPrice).toBeLessThan(sim.baselineMarginPct);
    expect(sim.simulatedRecommendation.psychologicalPrice).toBeGreaterThan(0);
  });
});
