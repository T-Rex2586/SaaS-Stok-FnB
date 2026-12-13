import { describe, expect, it } from "vitest";
import {
  calculateCostPerBaseMilli,
  convertToBaseUnit,
  isReasonableFnbUnit,
} from "./converter";

describe("Unit Converter (Pure Domain)", () => {
  it("mengonversi satuan berat standar (kg, ons, gr) ke gram", () => {
    expect(convertToBaseUnit(2.5, "kg", "g")).toEqual({
      baseQty: 2500,
      conversionFactor: 1000,
      matchedUnit: "kg",
    });
    expect(convertToBaseUnit(3, "ons", "g")).toEqual({
      baseQty: 300,
      conversionFactor: 100,
      matchedUnit: "ons",
    });
    expect(convertToBaseUnit(250, "gr", "g")).toEqual({
      baseQty: 250,
      conversionFactor: 1,
      matchedUnit: "g",
    });
  });

  it("mengonversi satuan volume standar (liter, ml) ke ml", () => {
    expect(convertToBaseUnit(2, "Liter", "ml")).toEqual({
      baseQty: 2000,
      conversionFactor: 1000,
      matchedUnit: "liter",
    });
    expect(convertToBaseUnit(500, "ml", "ml")?.baseQty).toBe(500);
  });

  it("memprioritaskan custom unit spesifik bahan (misal papan tempe & ekor ayam)", () => {
    const tempeUnits = [{ unitName: "papan", toBaseFactor: 400 }];
    expect(convertToBaseUnit(5, "papan", "g", tempeUnits)).toEqual({
      baseQty: 2000,
      conversionFactor: 400,
      matchedUnit: "papan",
    });

    const ayamUnits = [{ unitName: "ekor", toBaseFactor: 8 }];
    expect(convertToBaseUnit(10, "ekor", "pcs", ayamUnits)).toEqual({
      baseQty: 80,
      conversionFactor: 8,
      matchedUnit: "ekor",
    });
  });

  it("mengenali pola kemasan terukur seperti karung25kg dan pouch2l", () => {
    expect(convertToBaseUnit(1, "karung25kg", "g")?.baseQty).toBe(25000);
    expect(convertToBaseUnit(3, "pouch2l", "ml")?.baseQty).toBe(6000);
  });

  it("menolak konversi lintas dimensi tanpa custom unit (misal liter ke pcs)", () => {
    expect(convertToBaseUnit(2, "liter", "pcs")).toBeNull();
  });

  it("memvalidasi kewajaran satuan nota F&B", () => {
    expect(isReasonableFnbUnit("kg")).toBe(true);
    expect(isReasonableFnbUnit("ikat")).toBe(true);
    expect(isReasonableFnbUnit("pouch2l")).toBe(true);
    expect(isReasonableFnbUnit("@@@")).toBe(false);
    expect(isReasonableFnbUnit("12345")).toBe(false);
  });

  it("menghitung harga per base_unit dalam mili-Rupiah dengan presisi", () => {
    // Rp75.000 untuk 1.000 g -> 75.000 mili-Rp/g (Rp75/g)
    expect(calculateCostPerBaseMilli(75000, 1000)).toBe(75_000n);
    // Rp17.500 untuk 1.000 ml -> 17.500 mili-Rp/ml (Rp17,5/ml tanpa hilang pecahan!)
    expect(calculateCostPerBaseMilli(17500, 1000)).toBe(17_500n);
  });
});
