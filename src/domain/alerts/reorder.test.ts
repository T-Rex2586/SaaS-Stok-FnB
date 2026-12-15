import { describe, expect, it } from "vitest";
import {
  buildDigestText,
  buildReorderMessage,
  buildWaMeLink,
  normalizePhoneToWaMe,
  suggestReorderQty,
} from "@/domain/alerts/reorder";

describe("normalizePhoneToWaMe", () => {
  it("mengonversi format Indonesia umum ke 62", () => {
    expect(normalizePhoneToWaMe("0812-3456-7890")).toBe("6281234567890");
    expect(normalizePhoneToWaMe("+62 812 3456 7890")).toBe("6281234567890");
    expect(normalizePhoneToWaMe("81234567890")).toBe("6281234567890");
  });

  it("null untuk kosong / tidak valid", () => {
    expect(normalizePhoneToWaMe(null)).toBeNull();
    expect(normalizePhoneToWaMe("")).toBeNull();
    expect(normalizePhoneToWaMe("12345")).toBeNull();
    expect(normalizePhoneToWaMe("021-555123")).toBe("6221555123");
  });
});

describe("suggestReorderQty", () => {
  it("mengisi ulang hingga 2x minimum", () => {
    expect(suggestReorderQty(200, 1000)).toBe(1800);
    expect(suggestReorderQty(0, 100)).toBe(200);
  });

  it("minimal 1 unit walau stok masih di atas target", () => {
    expect(suggestReorderQty(2000, 100)).toBe(1);
  });
});

describe("buildReorderMessage + buildWaMeLink", () => {
  it("menyusun pesan dengan qty & harga terakhir", () => {
    const msg = buildReorderMessage({
      ingredientName: "Bawang Putih",
      suggestedQty: 1800,
      baseUnit: "g",
      supplierName: "Toko Segar",
      lastPurchaseUnitPrice: 46000,
      lastPurchaseUnit: "kg",
    });
    expect(msg).toContain("Toko Segar");
    expect(msg).toContain("Bawang Putih");
    expect(msg).toContain("1.800 g");
    expect(msg).toContain("Rp 46.000/kg");
  });

  it("membuat tautan wa.me ter-encode", () => {
    const msg = buildReorderMessage({
      ingredientName: "Gula",
      suggestedQty: 5000,
      baseUnit: "g",
    });
    const link = buildWaMeLink("0812 3456 7890", msg);
    expect(link).toBe(
      `https://wa.me/6281234567890?text=${encodeURIComponent(msg)}`
    );
    expect(buildWaMeLink(null, msg)).toBeNull();
  });
});

describe("buildDigestText", () => {
  it("merangkum ketiga jenis alert", () => {
    const text = buildDigestText({
      lowStock: [{ name: "Bawang Putih", currentStock: 30, minStock: 1000, baseUnit: "g" }],
      priceRises: [
        {
          ingredientName: "Gula",
          changePct: 12,
          oldPricePerDisplayUnit: 15000,
          newPricePerDisplayUnit: 16800,
          displayUnit: "kg",
        },
      ],
      marginBreaches: [{ name: "Es Kopi Susu", currentMarginPct: 35, targetMarginPct: 45 }],
    });
    expect(text).toContain("Stok menipis (1)");
    expect(text).toContain("+12%");
    expect(text).toContain("Es Kopi Susu: 35% (target 45%)");
  });

  it("menyatakan aman bila tidak ada alert", () => {
    const text = buildDigestText({ lowStock: [], priceRises: [], marginBreaches: [] });
    expect(text).toContain("Tidak ada alert");
  });
});