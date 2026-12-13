import { describe, expect, it } from "vitest";
import {
  calculateMenuHpp,
  calculateRecipeStockDeductions,
  calculateWeightedAverageMilli,
} from "./calculator";

describe("HPP & Weighted Average Calculator (Pure Domain)", () => {
  it("menghitung weighted average cost dengan presisi saat stok bertambah", () => {
    // Stok lama: 1.000 g @ Rp45/g (45.000 mili-Rp) = Rp45.000
    // Masuk baru: 2.000 g @ Rp75/g (75.000 mili-Rp) = Rp150.000
    // Total: 3.000 g senilai Rp195.000 -> rata-rata Rp65/g (65.000 mili-Rp)
    const newAvg = calculateWeightedAverageMilli(1000, 45_000n, 2000, 75_000n);
    expect(newAvg).toBe(65_000n);
  });

  it("me-reset weighted average ke harga baru apabila stok awal habis atau negatif", () => {
    expect(calculateWeightedAverageMilli(0, 45_000n, 1000, 72_000n)).toBe(72_000n);
    expect(calculateWeightedAverageMilli(-200, 45_000n, 1000, 72_000n)).toBe(72_000n);
  });

  it("menghitung HPP Paket Ayam Geprek + Nasi beserta yield cabai & overhead serta mendeteksi alert margin", () => {
    const result = calculateMenuHpp({
      portionYield: 1,
      costingMethod: "WEIGHTED_AVG",
      sellingPrice: 16000,
      targetMarginPct: 40,
      items: [
        {
          ingredientId: "ayam",
          ingredientName: "Ayam Broiler Potong",
          baseUnit: "pcs",
          qtyNeeded: 1,
          yieldPct: 100,
          avgCostMilli: 4_450_000n,
          lastCostMilli: 4_600_000n,
        },
        {
          ingredientId: "terigu",
          ingredientName: "Tepung Terigu",
          baseUnit: "g",
          qtyNeeded: 35,
          yieldPct: 100,
          avgCostMilli: 13_000n,
          lastCostMilli: 13_000n,
        },
        {
          ingredientId: "maizena",
          ingredientName: "Tepung Maizena",
          baseUnit: "g",
          qtyNeeded: 10,
          yieldPct: 100,
          avgCostMilli: 18_000n,
          lastCostMilli: 18_500n,
        },
        {
          ingredientId: "minyak",
          ingredientName: "Minyak Goreng",
          baseUnit: "ml",
          qtyNeeded: 45,
          yieldPct: 100,
          avgCostMilli: 17_500n,
          lastCostMilli: 18_000n,
        },
        {
          ingredientId: "cabai",
          ingredientName: "Cabai Rawit Merah",
          baseUnit: "g",
          qtyNeeded: 25,
          yieldPct: 90, // 25 / 0.9 = 27.778 g kotor
          avgCostMilli: 68_000n,
          lastCostMilli: 75_000n,
        },
        {
          ingredientId: "bawang",
          ingredientName: "Bawang Putih",
          baseUnit: "g",
          qtyNeeded: 8,
          yieldPct: 88, // 8 / 0.88 = 9.091 g kotor
          avgCostMilli: 42_000n,
          lastCostMilli: 44_000n,
        },
        {
          ingredientId: "beras",
          ingredientName: "Beras Putih",
          baseUnit: "g",
          qtyNeeded: 100,
          yieldPct: 100,
          avgCostMilli: 14_800n,
          lastCostMilli: 15_000n,
        },
      ],
      overheads: [
        { name: "Gas LPG", amountPerPortion: 350 },
        { name: "Kemasan", amountPerPortion: 500 },
        { name: "Tenaga Kerja", amountPerPortion: 350 },
      ],
    });

    expect(result.ingredientCostPerPortion).toBe(9623);
    expect(result.overheadCostPerPortion).toBe(1200);
    expect(result.totalHppPerPortion).toBe(10823);
    expect(result.currentMarginPct).toBe(32.36);
    expect(result.isMarginAlert).toBe(true); // 32.36% < target 40%
  });

  it("mendukung resep batch multi-porsi (Es Teh 10 cup) dan mode LAST_PRICE", () => {
    const esTeh = calculateMenuHpp({
      portionYield: 10,
      costingMethod: "LAST_PRICE",
      sellingPrice: 5000,
      targetMarginPct: 65,
      items: [
        {
          ingredientId: "teh",
          ingredientName: "Teh Tubruk",
          baseUnit: "g",
          qtyNeeded: 30,
          yieldPct: 100,
          avgCostMilli: 50_000n,
          lastCostMilli: 60_000n, // Dipilih karena LAST_PRICE -> 30 * 60 = Rp1.800
        },
        {
          ingredientId: "gula",
          ingredientName: "Gula Pasir",
          baseUnit: "g",
          qtyNeeded: 300,
          yieldPct: 100,
          avgCostMilli: 16_000n,
          lastCostMilli: 17_500n, // 300 * 17.5 = Rp5.250
        },
        {
          ingredientId: "es",
          ingredientName: "Es Batu",
          baseUnit: "g",
          qtyNeeded: 2000,
          yieldPct: 95,
          avgCostMilli: 2_000n,
          lastCostMilli: 2_000n, // (2000/0.95) * 2 = Rp4.210,5
        },
      ],
      overheads: [{ name: "Cup + Sedotan", amountPerPortion: 550 }],
    });

    expect(esTeh.ingredientCostPerPortion).toBe(1126);
    expect(esTeh.totalHppPerPortion).toBe(1676);
    expect(esTeh.currentMarginPct).toBe(66.48);
    expect(esTeh.isMarginAlert).toBe(false);
  });

  it("menghitung pengurangan stok bahan dari penjualan menu sesuai yield & batch", () => {
    const deductions = calculateRecipeStockDeductions([
      {
        menuId: "geprek",
        qtySold: 10,
        portionYield: 1,
        items: [
          { ingredientId: "ayam", qtyNeeded: 1, yieldPct: 100 },
          { ingredientId: "cabai", qtyNeeded: 25, yieldPct: 50 }, // 50g kotor per porsi * 10 = 500g
        ],
      },
      {
        menuId: "esteh",
        qtySold: 20, // 2 batch @10 porsi
        portionYield: 10,
        items: [{ ingredientId: "gula", qtyNeeded: 300, yieldPct: 100 }], // 600g
      },
    ]);

    expect(deductions.get("ayam")).toBe(10);
    expect(deductions.get("cabai")).toBe(500);
    expect(deductions.get("gula")).toBe(600);
  });
});
