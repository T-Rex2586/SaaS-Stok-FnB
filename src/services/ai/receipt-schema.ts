import { Type, type Schema } from "@google/genai";
import { z } from "zod";

/**
 * Skema JSON terstruktur untuk responseSchema Gemini Flash Vision API.
 */
export const GEMINI_RECEIPT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  description: "Hasil ekstraksi terstruktur struk atau nota belanja suplier UMKM F&B Indonesia",
  properties: {
    supplierName: {
      type: Type.STRING,
      nullable: true,
      description: "Nama toko, pasar, agen, atau suplier di kop struk/nota. Null jika tidak tertulis.",
    },
    receiptNumber: {
      type: Type.STRING,
      nullable: true,
      description: "Nomor nota/struk/invoice jika ada.",
    },
    receiptDate: {
      type: Type.STRING,
      nullable: true,
      description: "Tanggal transaksi dalam format YYYY-MM-DD. Null jika tidak terbaca.",
    },
    items: {
      type: Type.ARRAY,
      description: "Daftar barang belanja bahan baku yang tertulis di struk.",
      items: {
        type: Type.OBJECT,
        properties: {
          rawName: {
            type: Type.STRING,
            description: "Nama item persis seperti tertulis di nota (termasuk ukuran kemasan bila menyatu).",
          },
          qty: {
            type: Type.NUMBER,
            description: "Jumlah beli (mendukung desimal, misal 1.5 atau 0.5 untuk 1/2).",
          },
          rawUnit: {
            type: Type.STRING,
            description: "Satuan barang dalam huruf kecil (misal kg, g, ons, liter, ml, pcs, pak, ikat, papan, ekor, dus, karung).",
          },
          unitPrice: {
            type: Type.INTEGER,
            description: "Harga satuan dalam Rupiah integer bulat tanpa titik/desimal.",
          },
          totalPrice: {
            type: Type.INTEGER,
            description: "Subtotal baris (qty * unitPrice) dalam Rupiah integer bulat.",
          },
          confidenceScore: {
            type: Type.NUMBER,
            description: "Tingkat keyakinan pembacaan baris ini antara 0.00 sampai 1.00.",
          },
        },
        required: [
          "rawName",
          "qty",
          "rawUnit",
          "unitPrice",
          "totalPrice",
          "confidenceScore",
        ],
      },
    },
    discountAmount: {
      type: Type.INTEGER,
      description: "Total potongan/diskon nota dalam Rupiah integer (0 jika tidak ada).",
    },
    otherFeeAmount: {
      type: Type.INTEGER,
      description: "Biaya tambahan seperti ongkir/PPN/admin dalam Rupiah integer (0 jika tidak ada).",
    },
    totalAmount: {
      type: Type.INTEGER,
      description: "Total bayar keseluruhan nota dalam Rupiah integer (bukan uang tunai atau kembalian).",
    },
    overallConfidence: {
      type: Type.NUMBER,
      description: "Skor keyakinan rata-rata keseluruhan pembacaan nota (0.00 - 1.00).",
    },
  },
  required: ["items", "totalAmount", "overallConfidence"],
};

/**
 * Validasi runtime Zod atas JSON output dari LLM / fallback OCR.
 */
export const ExtractedReceiptZodSchema = z.object({
  supplierName: z.string().nullable().optional().default(null),
  receiptNumber: z.string().nullable().optional().default(null),
  receiptDate: z.string().nullable().optional().default(null),
  items: z.array(
    z.object({
      rawName: z.string(),
      qty: z.number(),
      rawUnit: z.string().default("pcs"),
      unitPrice: z.number(),
      totalPrice: z.number(),
      confidenceScore: z.number().min(0).max(1).default(0.75),
    })
  ),
  discountAmount: z.number().optional().default(0),
  otherFeeAmount: z.number().optional().default(0),
  totalAmount: z.number(),
  overallConfidence: z.number().min(0).max(1).optional().default(0.8),
});

export type ExtractedReceiptPayload = z.infer<typeof ExtractedReceiptZodSchema>;

export const RECEIPT_EXTRACTION_SYSTEM_PROMPT = `Kamu adalah mesin OCR & ekstraksi dokumen akuntansi F&B Indonesia tingkat tinggi.
Tugasmu mengekstrak foto struk kasir atau nota tulis tangan belanja bahan baku UMKM kuliner menjadi JSON terstruktur yang presisi.

ATURAN WAJIB KONVENSI INDONESIA:
1. Semua nominal uang dalam RUPIAH INTEGER BULAT (tanpa desimal).
   - Pada struk Indonesia, tanda titik (.) pada harga adalah pemisah ribuan: "45.000" -> 45000, "1.250.000" -> 1250000.
   - Singkatan tulisan tangan: "75rb" atau "75k" -> 75000, "17,5rb" -> 17500.
2. Pada kuantitas (qty), tanda koma (,) adalah desimal dan pecahan harus diubah ke desimal:
   - "1,5 kg" -> qty: 1.5, rawUnit: "kg"
   - "1/2 kg" -> qty: 0.5, rawUnit: "kg"
   - "1/4 kg" -> qty: 0.25, rawUnit: "kg"
3. Jika di nota hanya tertulis nama barang, qty, dan subtotal (tanpa harga satuan), hitung unitPrice = Math.round(totalPrice / qty).
4. JANGAN masukkan baris pembayaran seperti TUNAI, CASH, KEMBALI, KEMBALIAN, DEBIT, QRIS, atau SUBTOTAL ke dalam array items.
5. Berikan confidenceScore jujur (0.00 - 1.00) per item:
   - >= 0.90 jika cetakan/tulisan jelas dan qty * unitPrice == totalPrice cocok.
   - 0.60 - 0.74 jika tulisan tangan agak buram, coretan, atau satuan hasil inferensi.
   - < 0.60 jika sangat sulit dibaca dan butuh koreksi manual pemilik usaha.`;

export const RECEIPT_EXTRACTION_USER_PROMPT =
  "Ekstrak seluruh informasi suplier, tanggal (YYYY-MM-DD), daftar item belanja bahan baku beserta qty, satuan, harga satuan, subtotal, dan total akhir dari foto struk/nota ini sesuai JSON Schema.";
