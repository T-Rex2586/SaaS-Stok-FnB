import { validateExtractedReceipt } from "@/domain/ocr/validator";
import { checkSlidingWindowRateLimit } from "@/domain/saas/plans";
import { convertToBaseUnit } from "@/domain/units/converter";
import { AuthError } from "@/lib/auth/session";
import { withDeadline } from "@/lib/async-deadline";
import { withTenantRLS } from "@/lib/db/rls";
import {
  StorageDriverType,
  storeReceiptImage,
} from "@/lib/storage/receipt-storage";
import {
  extractReceiptWithGemini,
  isGeminiConfigured,
} from "@/services/ai/gemini-extractor";
import { ExtractedReceiptPayload } from "@/services/ai/receipt-schema";
import {
  extractReceiptWithTesseract,
  parseReceiptTextHeuristically,
} from "@/services/ai/tesseract-fallback";
import { matchReceiptItemsForTenant } from "@/services/normalization/matcher";
import {
  assertTenantCanScanReceipt,
  logTenantAuditInTx,
  recordReceiptUsageInTx,
} from "@/services/saas/metering.service";

export interface ProcessReceiptUploadParams {
  tenantId: string;
  outletId: string;
  uploadedById: string;
  imageBuffer?: Buffer;
  mimeType?: string;
  ocrText?: string;
}

export async function processAndCreateDraftReceipt(params: ProcessReceiptUploadParams) {
  // Guard against burst OCR uploads (max 10 scans per minute per tenant).
  const rate = checkSlidingWindowRateLimit(`ocr:${params.tenantId}`, 10, 60_000);
  if (!rate.allowed) {
    throw new AuthError(
      `Terlalu banyak permintaan scan struk dalam waktu singkat. Coba lagi dalam ${rate.retryAfterSec} detik.`,
      429
    );
  }

  await assertTenantCanScanReceipt(params.tenantId);

  let imagePath: string | null = null;
  let storageDriver: StorageDriverType = "LOCAL";
  let uploadedBytes = 0;
  let usedGemini = false;
  let ocrProvider = "HEURISTIC_TEXT";
  let extracted: ExtractedReceiptPayload;
  let fallbackReason: string | null = null;

  if (params.imageBuffer && params.mimeType) {
    const savedFile = await storeReceiptImage(
      params.tenantId,
      params.imageBuffer,
      params.mimeType
    );
    imagePath = savedFile.relativePath;
    storageDriver = savedFile.storageDriver;
    uploadedBytes = savedFile.byteLength;

    if (isGeminiConfigured()) {
      try {
        extracted = await withDeadline(
          extractReceiptWithGemini({
            imageBuffer: params.imageBuffer,
            mimeType: params.mimeType,
          }),
          30_000,
          "Gemini Vision melebihi 30 detik"
        );
        ocrProvider = "GEMINI";
        usedGemini = true;
      } catch (err) {
        fallbackReason =
          err instanceof Error ? err.message : "Gagal memanggil Gemini Vision API";
        try {
          extracted = await withDeadline(
            extractReceiptWithTesseract(params.imageBuffer),
            175_000,
            "OCR Tesseract melebihi 175 detik"
          );
          ocrProvider = "TESSERACT_FALLBACK";
        } catch (ocrErr) {
          // Tampilkan alasan Gemini agar akar masalah terlihat di balasan bot
          const ocrMsg = ocrErr instanceof Error ? ocrErr.message : "OCR gagal";
          throw new Error(`${ocrMsg} — alasan Gemini: ${fallbackReason}`);
        }
      }
    } else {
      fallbackReason = "GEMINI_API_KEY belum diisi, menggunakan Tesseract.js lokal";
      extracted = await extractReceiptWithTesseract(params.imageBuffer);
      ocrProvider = "TESSERACT_LOCAL";
    }
  } else if (params.ocrText && params.ocrText.trim().length > 0) {
    extracted = parseReceiptTextHeuristically(params.ocrText, 0.78);
    ocrProvider = "TEXT_PARSER";
  } else {
    throw new Error("Harap unggah foto struk atau masukkan teks nota.");
  }

  const validation = validateExtractedReceipt(extracted);

  return withTenantRLS(params.tenantId, async (tx) => {
    let matchedSupplierId: string | null = null;
    if (validation.supplierName) {
      const suppliers = await tx.supplier.findMany();
      const lowerSup = validation.supplierName.toLowerCase();
      const found = suppliers.find(
        (s) =>
          s.name.toLowerCase() === lowerSup ||
          s.name.toLowerCase().includes(lowerSup) ||
          lowerSup.includes(s.name.toLowerCase())
      );
      if (found) matchedSupplierId = found.id;
    }

    const itemSuggestions = await matchReceiptItemsForTenant(
      tx,
      validation.items.map((it) => it.rawName),
      matchedSupplierId
    );

    const ingredientsWithUnits = await tx.ingredient.findMany({
      include: { units: true },
      orderBy: { name: "asc" },
    });
    const ingMap = new Map(ingredientsWithUnits.map((i) => [i.id, i]));

    const itemsToCreate = validation.items.map((item, idx) => {
      const suggestion = itemSuggestions[idx];
      let conversionFactor: number | null = null;
      let baseQty: number | null = null;

      if (suggestion?.ingredientId) {
        const ing = ingMap.get(suggestion.ingredientId);
        if (ing) {
          const conv = convertToBaseUnit(
            item.qty,
            item.rawUnit,
            ing.baseUnit,
            ing.units.map((u) => ({
              unitName: u.unitName,
              toBaseFactor: Number(u.toBaseFactor),
            }))
          );
          if (conv) {
            conversionFactor = conv.conversionFactor;
            baseQty = conv.baseQty;
          }
        }
      }

      return {
        tenantId: params.tenantId,
        ingredientId: suggestion?.ingredientId ?? null,
        rawName: item.rawName,
        qty: item.qty,
        rawUnit: item.rawUnit,
        conversionFactor,
        baseQty,
        unitPrice: item.unitPrice,
        totalPrice: item.totalPrice,
        confidenceScore: item.confidenceScore,
        isLowConfidence: item.isLowConfidence || !suggestion?.ingredientId,
        validationFlags: item.validationFlags,
      };
    });

    const createdReceipt = await tx.receipt.create({
      data: {
        tenantId: params.tenantId,
        outletId: params.outletId,
        supplierId: matchedSupplierId,
        uploadedById: params.uploadedById,
        supplierNameRaw: validation.supplierName,
        receiptNumber: validation.receiptNumber,
        imagePath,
        storageDriver,
        receiptDate: new Date(`${validation.receiptDate}T00:00:00+07:00`),
        totalAmount: validation.reportedTotalAmount,
        status: "DRAFT_REVIEW",
        ocrProvider,
        rawOcrPayload: {
          extracted,
          validationSummary: {
            calculatedItemsSum: validation.calculatedItemsSum,
            expectedTotalAmount: validation.expectedTotalAmount,
            reportedTotalAmount: validation.reportedTotalAmount,
            totalDifference: validation.totalDifference,
            receiptFlags: validation.receiptFlags,
            fallbackReason,
          },
          itemSuggestions,
        } as object,
        items: {
          create: itemsToCreate,
        },
      },
      include: {
        supplier: true,
        items: {
          include: { ingredient: { include: { units: true } } },
        },
      },
    });

    await recordReceiptUsageInTx(tx, {
      tenantId: params.tenantId,
      usedGemini,
      uploadedBytes,
    });

    await logTenantAuditInTx(tx, {
      tenantId: params.tenantId,
      actorUserId: params.uploadedById,
      action: "RECEIPT_EXTRACTED",
      entityType: "RECEIPT",
      entityId: createdReceipt.id,
      metadata: {
        ocrProvider,
        storageDriver,
        itemsCount: itemsToCreate.length,
      },
    });

    return {
      receipt: createdReceipt,
      validation: {
        calculatedItemsSum: validation.calculatedItemsSum,
        expectedTotalAmount: validation.expectedTotalAmount,
        reportedTotalAmount: validation.reportedTotalAmount,
        totalDifference: validation.totalDifference,
        receiptFlags: validation.receiptFlags,
        hasBlockingIssues: validation.hasBlockingIssues,
      },
      itemSuggestions,
      fallbackReason,
    };
  });
}

export interface ReviewReceiptUpdateInput {
  supplierId?: string | null;
  supplierNameRaw?: string | null;
  receiptNumber?: string | null;
  receiptDate?: string;
  totalAmount: number;
  notes?: string | null;
  items: Array<{
    id?: string;
    ingredientId: string | null;
    rawName: string;
    qty: number;
    rawUnit: string;
    conversionFactor?: number | null;
    unitPrice: number;
    totalPrice: number;
  }>;
}

export async function updateDraftReceiptReview(
  tenantId: string,
  receiptId: string,
  payload: ReviewReceiptUpdateInput
) {
  return withTenantRLS(tenantId, async (tx) => {
    const existing = await tx.receipt.findUnique({
      where: { id: receiptId },
    });

    if (!existing) {
      throw new Error("Nota tidak ditemukan");
    }
    if (existing.status !== "DRAFT_REVIEW") {
      throw new Error("Hanya nota berstatus DRAFT_REVIEW yang dapat diubah");
    }

    const ingredients = await tx.ingredient.findMany({
      include: { units: true },
    });
    const ingMap = new Map(ingredients.map((i) => [i.id, i]));

    const revalidated = validateExtractedReceipt({
      supplierName: payload.supplierNameRaw ?? existing.supplierNameRaw,
      receiptNumber: payload.receiptNumber ?? existing.receiptNumber,
      receiptDate:
        payload.receiptDate ?? existing.receiptDate.toISOString().slice(0, 10),
      items: payload.items.map((it) => ({
        rawName: it.rawName,
        qty: it.qty,
        rawUnit: it.rawUnit,
        unitPrice: Math.round(it.unitPrice),
        totalPrice: Math.round(it.totalPrice),
        confidenceScore: 1.0,
      })),
      totalAmount: Math.round(payload.totalAmount),
    });

    await tx.receiptItem.deleteMany({ where: { receiptId } });

    const newItemsData = payload.items.map((it, idx) => {
      const valItem = revalidated.items[idx];
      let conversionFactor = it.conversionFactor ?? null;
      let baseQty: number | null = null;

      if (it.ingredientId && ingMap.has(it.ingredientId)) {
        const ing = ingMap.get(it.ingredientId)!;
        if (conversionFactor && conversionFactor > 0) {
          baseQty = Number((it.qty * conversionFactor).toFixed(3));
        } else {
          const conv = convertToBaseUnit(
            it.qty,
            it.rawUnit,
            ing.baseUnit,
            ing.units.map((u) => ({
              unitName: u.unitName,
              toBaseFactor: Number(u.toBaseFactor),
            }))
          );
          if (conv) {
            conversionFactor = conv.conversionFactor;
            baseQty = conv.baseQty;
          }
        }
      }

      return {
        tenantId,
        receiptId,
        ingredientId: it.ingredientId,
        rawName: valItem.rawName,
        qty: valItem.qty,
        rawUnit: valItem.rawUnit,
        conversionFactor,
        baseQty,
        unitPrice: valItem.unitPrice,
        totalPrice: valItem.totalPrice,
        confidenceScore: 1.0,
        isLowConfidence: valItem.isLowConfidence,
        validationFlags: valItem.validationFlags,
      };
    });

    await tx.receiptItem.createMany({ data: newItemsData });

    const updated = await tx.receipt.update({
      where: { id: receiptId },
      data: {
        supplierId: payload.supplierId ?? existing.supplierId,
        supplierNameRaw: payload.supplierNameRaw ?? existing.supplierNameRaw,
        receiptNumber: payload.receiptNumber ?? existing.receiptNumber,
        receiptDate: new Date(`${revalidated.receiptDate}T00:00:00+07:00`),
        totalAmount: Math.round(payload.totalAmount),
        notes: payload.notes ?? existing.notes,
      },
      include: {
        supplier: true,
        items: { include: { ingredient: { include: { units: true } } } },
      },
    });

    return {
      receipt: updated,
      validation: revalidated,
    };
  });
}
