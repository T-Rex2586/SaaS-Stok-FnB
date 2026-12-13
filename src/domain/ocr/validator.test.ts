import { describe, expect, it } from "vitest";
import { validateExtractedReceipt } from "./validator";

describe("OCR Receipt Validator (Pure Domain)", () => {
  it("meloloskan struk yang valid secara matematis dan memiliki confidence tinggi", () => {
    const res = validateExtractedReceipt({
      supplierName: "Lapak Sayur Pak Slamet",
      receiptNumber: "INV-01",
      receiptDate: "2026-12-02",
      items: [
        {
          rawName: "Cabe Rawit Merah",
          qty: 2,
          rawUnit: "kg",
          unitPrice: 75000,
          totalPrice: 150000,
          confidenceScore: 0.94,
        },
        {
          rawName: "Bawang Putih",
          qty: 1.5,
          rawUnit: "kg",
          unitPrice: 44000,
          totalPrice: 66000,
          confidenceScore: 0.91,
        },
      ],
      totalAmount: 216000,
    });

    expect(res.receiptFlags).toEqual([]);
    expect(res.hasBlockingIssues).toBe(false);
    expect(res.totalDifference).toBe(0);
    expect(res.items.every((i) => !i.isLowConfidence)).toBe(true);
  });

  it("menandai SUBTOTAL_MISMATCH, UNUSUAL_UNIT, dan RECEIPT_TOTAL_MISMATCH dengan akurat", () => {
    const res = validateExtractedReceipt({
      supplierName: "Toko Grosir",
      receiptDate: "2026-12-02",
      items: [
        {
          rawName: "Minyakita 2L",
          qty: 3,
          rawUnit: "xyz_aneh", // Satuan salah baca OCR
          unitPrice: 36000,
          totalPrice: 90000, // Seharusnya 108.000!
          confidenceScore: 0.88,
        },
        {
          rawName: "Gula Pasir (tulisan pudar)",
          qty: 1,
          rawUnit: "kg",
          unitPrice: 17500,
          totalPrice: 17500,
          confidenceScore: 0.62, // Di bawah 0.75
        },
      ],
      totalAmount: 120000, // Sum item 107.500 != 120.000
    });

    expect(res.items[0].validationFlags).toContain("UNUSUAL_UNIT");
    expect(res.items[0].validationFlags).toContain("SUBTOTAL_MISMATCH");
    expect(res.items[0].isLowConfidence).toBe(true);

    expect(res.items[1].validationFlags).toContain("LOW_CONFIDENCE");
    expect(res.items[1].isLowConfidence).toBe(true);

    expect(res.receiptFlags).toContain("RECEIPT_TOTAL_MISMATCH");
    expect(res.totalDifference).toBe(12500);
  });

  it("mengisi tanggal fallback WIB jika tanggal nota tidak terbaca", () => {
    const res = validateExtractedReceipt(
      {
        supplierName: null,
        receiptDate: "tanggal-rusak",
        items: [
          {
            rawName: "Tahu Putih",
            qty: 2,
            rawUnit: "pak",
            unitPrice: 7000,
            totalPrice: 14000,
            confidenceScore: 0.9,
          },
        ],
        totalAmount: 14000,
      },
      { fallbackDateWib: "2026-12-03" }
    );

    expect(res.receiptFlags).toContain("MISSING_SUPPLIER_NAME");
    expect(res.receiptFlags).toContain("INVALID_DATE");
    expect(res.receiptDate).toBe("2026-12-03");
  });
});
