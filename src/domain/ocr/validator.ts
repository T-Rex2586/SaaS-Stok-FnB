import { isReasonableFnbUnit } from "../units/converter";

export type ItemValidationFlag =
  | "LOW_CONFIDENCE"
  | "SUBTOTAL_MISMATCH"
  | "UNUSUAL_UNIT"
  | "INVALID_QUANTITY"
  | "INVALID_PRICE"
  | "EMPTY_ITEM_NAME";

export type ReceiptValidationFlag =
  | "RECEIPT_TOTAL_MISMATCH"
  | "NO_ITEMS_EXTRACTED"
  | "MISSING_SUPPLIER_NAME"
  | "INVALID_DATE";

export interface RawExtractedItem {
  rawName: string;
  qty: number;
  rawUnit: string;
  unitPrice: number;
  totalPrice: number;
  confidenceScore: number;
}

export interface RawExtractedReceipt {
  supplierName: string | null;
  receiptNumber?: string | null;
  receiptDate: string | null; // YYYY-MM-DD
  items: RawExtractedItem[];
  discountAmount?: number;
  otherFeeAmount?: number;
  totalAmount: number;
  overallConfidence?: number;
}

export interface ValidatedReceiptItem {
  rawName: string;
  qty: number;
  rawUnit: string;
  unitPrice: number;
  totalPrice: number;
  expectedSubtotal: number;
  confidenceScore: number;
  isLowConfidence: boolean;
  validationFlags: ItemValidationFlag[];
}

export interface ValidatedReceiptResult {
  supplierName: string | null;
  receiptNumber: string | null;
  receiptDate: string; // Dijamin format YYYY-MM-DD valid (fallback hari ini WIB)
  items: ValidatedReceiptItem[];
  calculatedItemsSum: number;
  expectedTotalAmount: number;
  reportedTotalAmount: number;
  totalDifference: number;
  receiptFlags: ReceiptValidationFlag[];
  hasBlockingIssues: boolean;
  lowConfidenceThreshold: number;
}

export interface OcrValidationOptions {
  lowConfidenceThreshold?: number;
  subtotalRoundingToleranceRp?: number;
  totalRoundingToleranceRp?: number;
  fallbackDateWib?: string;
}

function getTodayWibIso(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return parts;
}

function isValidIsoDate(dateStr: string | null | undefined): dateStr is string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00+07:00`);
  return !Number.isNaN(parsed.getTime());
}

/**
 * Memvalidasi dan menormalkan hasil ekstraksi OCR/LLM nota suplier:
 * 1. Memastikan seluruh harga berupa integer Rupiah bulat.
 * 2. Mengecek kecocokan matematis `qty * unitPrice == totalPrice` per baris.
 * 3. Mengecek kecocokan `sum(items) - diskon + biaya_lain == totalAmount`.
 * 4. Mengecek kewajaran satuan F&B.
 * 5. Menandai item low-confidence untuk direview manusia sebelum masuk stok.
 */
export function validateExtractedReceipt(
  raw: RawExtractedReceipt,
  options: OcrValidationOptions = {}
): ValidatedReceiptResult {
  const lowConfThreshold = options.lowConfidenceThreshold ?? 0.75;
  const lineTolerance = options.subtotalRoundingToleranceRp ?? 100;
  const totalTolerance = options.totalRoundingToleranceRp ?? 200;

  const receiptFlags: ReceiptValidationFlag[] = [];

  if (!raw.supplierName || raw.supplierName.trim().length < 2) {
    receiptFlags.push("MISSING_SUPPLIER_NAME");
  }

  let receiptDate = raw.receiptDate?.trim() ?? "";
  if (!isValidIsoDate(receiptDate)) {
    receiptFlags.push("INVALID_DATE");
    receiptDate = options.fallbackDateWib ?? getTodayWibIso();
  }

  if (!raw.items || raw.items.length === 0) {
    receiptFlags.push("NO_ITEMS_EXTRACTED");
  }

  const validatedItems: ValidatedReceiptItem[] = (raw.items ?? []).map((item) => {
    const flags: ItemValidationFlag[] = [];
    const rawName = (item.rawName ?? "").trim();
    const qty = Number.isFinite(item.qty) ? Number(item.qty) : 0;
    const rawUnit = (item.rawUnit ?? "").trim() || "pcs";
    let unitPrice = Number.isFinite(item.unitPrice) ? Math.round(item.unitPrice) : 0;
    let totalPrice = Number.isFinite(item.totalPrice) ? Math.round(item.totalPrice) : 0;

    // Jika salah satu dari unitPrice atau totalPrice = 0 tetapi satunya terisi & qty > 0, bantu inferensi
    if (unitPrice === 0 && totalPrice > 0 && qty > 0) {
      unitPrice = Math.round(totalPrice / qty);
    } else if (totalPrice === 0 && unitPrice > 0 && qty > 0) {
      totalPrice = Math.round(qty * unitPrice);
    }

    const confidenceScore = Math.max(
      0,
      Math.min(1, Number.isFinite(item.confidenceScore) ? item.confidenceScore : 0.5)
    );

    if (!rawName) {
      flags.push("EMPTY_ITEM_NAME");
    }
    if (qty <= 0) {
      flags.push("INVALID_QUANTITY");
    }
    if (unitPrice <= 0 || totalPrice <= 0) {
      flags.push("INVALID_PRICE");
    }
    if (!isReasonableFnbUnit(rawUnit)) {
      flags.push("UNUSUAL_UNIT");
    }

    const expectedSubtotal = Math.round(qty * unitPrice);
    if (qty > 0 && unitPrice > 0 && Math.abs(expectedSubtotal - totalPrice) > lineTolerance) {
      flags.push("SUBTOTAL_MISMATCH");
    }

    if (confidenceScore < lowConfThreshold) {
      flags.push("LOW_CONFIDENCE");
    }

    const isLowConfidence =
      confidenceScore < lowConfThreshold ||
      flags.includes("SUBTOTAL_MISMATCH") ||
      flags.includes("UNUSUAL_UNIT") ||
      flags.includes("INVALID_QUANTITY") ||
      flags.includes("INVALID_PRICE") ||
      flags.includes("EMPTY_ITEM_NAME");

    return {
      rawName: rawName || "(Item Tanpa Nama)",
      qty,
      rawUnit,
      unitPrice,
      totalPrice,
      expectedSubtotal,
      confidenceScore: Number(confidenceScore.toFixed(3)),
      isLowConfidence,
      validationFlags: flags,
    };
  });

  const calculatedItemsSum = validatedItems.reduce((acc, it) => acc + it.totalPrice, 0);
  const discount = Number.isFinite(raw.discountAmount) ? Math.round(raw.discountAmount!) : 0;
  const otherFee = Number.isFinite(raw.otherFeeAmount) ? Math.round(raw.otherFeeAmount!) : 0;
  const expectedTotalAmount = calculatedItemsSum - discount + otherFee;

  const reportedTotalAmount =
    Number.isFinite(raw.totalAmount) && raw.totalAmount > 0
      ? Math.round(raw.totalAmount)
      : expectedTotalAmount;

  const totalDifference = Math.abs(expectedTotalAmount - reportedTotalAmount);
  if (validatedItems.length > 0 && totalDifference > totalTolerance) {
    receiptFlags.push("RECEIPT_TOTAL_MISMATCH");
  }

  const hasBlockingIssues =
    validatedItems.length === 0 ||
    validatedItems.some(
      (it) =>
        it.validationFlags.includes("INVALID_QUANTITY") ||
        it.validationFlags.includes("INVALID_PRICE")
    );

  return {
    supplierName: raw.supplierName?.trim() || null,
    receiptNumber: raw.receiptNumber?.trim() || null,
    receiptDate,
    items: validatedItems,
    calculatedItemsSum,
    expectedTotalAmount,
    reportedTotalAmount,
    totalDifference,
    receiptFlags,
    hasBlockingIssues,
    lowConfidenceThreshold: lowConfThreshold,
  };
}
