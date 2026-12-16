import { createWorker } from "tesseract.js";
import {
  ExtractedReceiptPayload,
  ExtractedReceiptZodSchema,
} from "./receipt-schema";

const IGNORE_LINE_KEYWORDS =
  /\b(tunai|cash|kembali|kembalian|change|subtotal|sub total|terima kasih|kasir|qris|debit|transfer|ppn)\b/i;

const TOTAL_LINE_REGEX =
  /\b(total|grand\s*total|jumlah\s*bayar|jml\s*bayar|tagihan)\b[^\d]*([\d.,]+(?:\s*rb|\s*k)?)/i;

const DATE_LINE_REGEX =
  /\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2}|\d{2})\b/;

/**
 * Mengubah notasi Rupiah Indonesia ("45.000", "75rb", "17,5rb") menjadi integer Rupiah.
 */
export function parseIndonesianRupiah(raw: string): number {
  const cleaned = raw.trim().toLowerCase();
  const rbMatch = cleaned.match(/^([\d.,]+)\s*(rb|k)$/);
  if (rbMatch) {
    const num = Number(rbMatch[1].replace(/\./g, "").replace(",", "."));
    return Number.isFinite(num) ? Math.round(num * 1000) : 0;
  }
  const digitsOnly = cleaned.replace(/[^\d]/g, "");
  return digitsOnly ? Number(digitsOnly) : 0;
}

/**
 * Parser heuristik untuk teks mentah hasil OCR (Tesseract) pada format umum struk/nota Indonesia.
 * Mendukung pola:
 * - "Cabe Rawit 2 kg x 75.000 = 150.000"
 * - "2 kg Cabe Rawit @75.000 150.000"
 * - "Minyakita 2L   2 pcs   36.000   72.000"
 * - "Gula Pasir 1kg 17.500"
 */
export function parseReceiptTextHeuristically(
  ocrText: string,
  baseConfidence = 0.65
): ExtractedReceiptPayload {
  const lines = ocrText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1);

  let supplierName: string | null = null;
  let receiptDate: string | null = null;
  let explicitTotal = 0;

  // Baris pertama yang bukan tanggal/nomor telepon biasanya nama toko
  if (lines.length > 0 && !/^\d+$/.test(lines[0])) {
    supplierName = lines[0].slice(0, 80);
  }

  const items: ExtractedReceiptPayload["items"] = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];

    // Cek tanggal DD/MM/YYYY atau DD-MM-YY
    if (!receiptDate) {
      const dm = line.match(DATE_LINE_REGEX);
      if (dm) {
        const day = dm[1].padStart(2, "0");
        const month = dm[2].padStart(2, "0");
        const year = dm[3].length === 2 ? `20${dm[3]}` : dm[3];
        receiptDate = `${year}-${month}-${day}`;
      }
    }

    // Cek baris Total Akhir
    const totalMatch = line.match(TOTAL_LINE_REGEX);
    if (totalMatch) {
      const parsedTot = parseIndonesianRupiah(totalMatch[2]);
      if (parsedTot > 0) explicitTotal = parsedTot;
      continue;
    }

    if (idx === 0 && supplierName === line) continue;
    if (IGNORE_LINE_KEYWORDS.test(line)) continue;

    // Pola 1: Nama Barang + Qty + Unit + [@/x] + HargaSatuan + [=]? + Subtotal
    const fullPattern = line.match(
      /^(.+?)\s+(\d+(?:[.,]\d+)?)\s*([a-zA-Z0-9]+)?\s*(?:x|@|\*|\s)\s*(?:rp\.?\s*)?([\d.]+(?:rb|k)?)\s*(?:=|\s)\s*(?:rp\.?\s*)?([\d.]+(?:rb|k)?)$/i
    );
    if (fullPattern) {
      const rawName = fullPattern[1].replace(/[-:]+$/, "").trim();
      const qty = Number(fullPattern[2].replace(",", "."));
      const rawUnit = (fullPattern[3] || "pcs").toLowerCase();
      const unitPrice = parseIndonesianRupiah(fullPattern[4]);
      const totalPrice = parseIndonesianRupiah(fullPattern[5]);

      if (rawName && qty > 0 && totalPrice > 0) {
        items.push({
          rawName,
          qty,
          rawUnit,
          unitPrice: unitPrice > 0 ? unitPrice : Math.round(totalPrice / qty),
          totalPrice,
          confidenceScore: Number(Math.min(0.85, baseConfidence).toFixed(2)),
        });
        continue;
      }
    }

    // Pola 2: Nama Barang + Qty + Unit + Subtotal (tanpa harga satuan tertulis)
    const simplePattern = line.match(
      /^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(kg|g|gr|ons|liter|lt|l|ml|pcs|pak|pack|ikat|papan|ekor|potong|dus|sak|karung|bungkus|bks)\s+(?:rp\.?\s*)?([\d.]+(?:rb|k)?)$/i
    );
    if (simplePattern) {
      const rawName = simplePattern[1].trim();
      const qty = Number(simplePattern[2].replace(",", "."));
      const rawUnit = simplePattern[3].toLowerCase();
      const totalPrice = parseIndonesianRupiah(simplePattern[4]);
      if (rawName && qty > 0 && totalPrice >= 500) {
        items.push({
          rawName,
          qty,
          rawUnit,
          unitPrice: Math.round(totalPrice / qty),
          totalPrice,
          confidenceScore: Number(Math.min(0.72, baseConfidence).toFixed(2)),
        });
      }
    }
  }

  const sumItems = items.reduce((acc, i) => acc + i.totalPrice, 0);
  const totalAmount = explicitTotal > 0 ? explicitTotal : sumItems;

  return ExtractedReceiptZodSchema.parse({
    supplierName,
    receiptNumber: null,
    receiptDate,
    items,
    discountAmount: 0,
    otherFeeAmount: 0,
    totalAmount,
    overallConfidence: Number(Math.min(0.74, baseConfidence).toFixed(2)),
  });
}

/**
 * Fallback OCR lokal menggunakan Tesseract.js ketika Gemini API tidak dikonfigurasi atau gagal.
 */
/** Batas waktu OCR (ms). Tesseract di plan kecil bisa jauh lebih lambat dari
 * anggaran request gateway — lebih baik gagal cepat dengan pesan jelas. */
const OCR_TIMEOUT_MS = Number(process.env.OCR_TIMEOUT_MS ?? 170_000);

/** Worker Tesseract di-cache: memuat wasm + data bahasa itu mahal (~puluhan
 * detik di plan 1 vCPU); membuat ulang per request menghabiskan anggaran. */
type TesseractWorker = Awaited<ReturnType<typeof createWorker>>;
let cachedWorker: TesseractWorker | null = null;
let cachedLang: string | null = null;

async function getWorker(lang: string): Promise<TesseractWorker> {
  if (cachedWorker && cachedLang === lang) return cachedWorker;
  if (cachedWorker) {
    await cachedWorker.terminate().catch(() => undefined);
    cachedWorker = null;
  }
  cachedWorker = await createWorker(lang);
  cachedLang = lang;
  return cachedWorker;
}

export async function extractReceiptWithTesseract(
  imageBuffer: Buffer
): Promise<ExtractedReceiptPayload> {
  const worker = await getWorker("ind+eng");
  const { data } = await Promise.race([
    worker.recognize(imageBuffer),
    new Promise<never>((_, reject) =>
      setTimeout(
        () =>
          reject(
            new Error(
              "OCR Tesseract melebihi batas waktu — isi GEMINI_API_KEY (region yang didukung) untuk OCR cepat"
            )
          ),
        OCR_TIMEOUT_MS
      )
    ),
  ]);
  const avgConf = Number.isFinite(data.confidence)
    ? Math.max(0.4, Math.min(0.74, data.confidence / 100))
    : 0.6;
  return parseReceiptTextHeuristically(data.text, avgConf);
}
