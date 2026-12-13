import { describe, expect, it } from "vitest";
import {
  parseIndonesianRupiah,
  parseReceiptTextHeuristically,
} from "./tesseract-fallback";

describe("Heuristic Indonesian Receipt Parser (Tesseract Fallback)", () => {
  it("mengonversi format Rupiah khas nota Indonesia ke integer", () => {
    expect(parseIndonesianRupiah("45.000")).toBe(45000);
    expect(parseIndonesianRupiah("75rb")).toBe(75000);
    expect(parseIndonesianRupiah("17,5rb")).toBe(17500);
    expect(parseIndonesianRupiah("1.250.000")).toBe(1250000);
  });

  it("mengekstrak nama toko, tanggal, item belanja, dan mengabaikan baris TUNAI/KEMBALI", () => {
    const sampleOcr = `
LAPAK SAYUR PAK SLAMET
Tgl: 03/12/2026
Cabe Rwt Mrh 2 kg x 75.000 = 150.000
Bwg Pth Kating 1,5 kg x 44.000 = 66.000
Tahu Putih 3 pak 21.000
TOTAL BAYAR Rp 237.000
TUNAI Rp 250.000
KEMBALI Rp 13.000
    `;

    const parsed = parseReceiptTextHeuristically(sampleOcr);
    expect(parsed.supplierName).toBe("LAPAK SAYUR PAK SLAMET");
    expect(parsed.receiptDate).toBe("2026-12-03");
    expect(parsed.items).toHaveLength(3);
    expect(parsed.items[0]).toMatchObject({
      rawName: "Cabe Rwt Mrh",
      qty: 2,
      rawUnit: "kg",
      unitPrice: 75000,
      totalPrice: 150000,
    });
    expect(parsed.items[1]).toMatchObject({
      qty: 1.5,
      unitPrice: 44000,
      totalPrice: 66000,
    });
    expect(parsed.items[2]).toMatchObject({
      rawName: "Tahu Putih",
      qty: 3,
      rawUnit: "pak",
      unitPrice: 7000,
      totalPrice: 21000,
    });
    expect(parsed.totalAmount).toBe(237000);
  });
});
