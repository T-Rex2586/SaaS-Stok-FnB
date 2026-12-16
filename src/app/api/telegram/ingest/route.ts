import { NextRequest, NextResponse } from "next/server";
import {
  buildIngestErrorReply,
  buildReceiptReply,
  guardTelegramSecret,
  parseTelegramCommand,
} from "@/domain/telegram/link";
import { AuthError, handleApiError } from "@/lib/auth/session";
import { withDeadline } from "@/lib/async-deadline";
import { withTenantRLS } from "@/lib/db/rls";
import { toJsonSafe } from "@/lib/formatters";
import { processAndCreateDraftReceipt } from "@/services/receipts/receipt-pipeline.service";
import {
  handleTelegramCommand,
  resolveTelegramUser,
} from "@/services/telegram/link.service";

/**
 * Pintu masuk pesan Telegram (dipanggil n8n sebagai gerbang bot):
 *  - multipart `chatId` + `image` -> jalankan pipeline struk (DRAFT_REVIEW)
 *  - multipart `chatId` + `text`  -> perintah taut akun / bantuan
 * Gagal-tertutup: wajib header `x-telegram-secret` == TELEGRAM_INGEST_SECRET.
 * Balasan selalu berisi `reply` siap-kirim ke chat.
 */
export async function POST(req: NextRequest) {
  try {
    if (!guardTelegramSecret(req.headers.get("x-telegram-secret"), process.env.TELEGRAM_INGEST_SECRET)) {
      throw new AuthError("Tidak diizinkan", 401);
    }

    const form = await req.formData();
    const chatId = String(form.get("chatId") ?? "").trim();
    if (!chatId) throw new AuthError("chatId wajib diisi", 400);

    const textField = form.get("text");
    const file = form.get("image");
    const hasImage = file instanceof File && file.size > 0;

    // 1) Pesan teks: perintah taut akun / bantuan
    if (!hasImage) {
      if (typeof textField === "string" && textField.trim()) {
        const reply = await handleTelegramCommand(chatId, parseTelegramCommand(textField));
        return NextResponse.json({ reply });
      }
      return NextResponse.json(
        { reply: buildIngestErrorReply("lampiran foto tidak ditemukan") },
        { status: 400 }
      );
    }

    // 2) Foto nota: chat harus sudah tertaut ke akun usaha
    const user = await resolveTelegramUser(chatId);
    if (!user || !user.isActive) {
      const reply = await handleTelegramCommand(chatId, { kind: "start", code: null });
      return NextResponse.json({ reply }, { status: 403 });
    }

    const outletId =
      user.defaultOutletId ??
      (await withTenantRLS(user.tenantId, async (tx) => {
        const outlet = await tx.outlet.findFirst({
          orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
          select: { id: true },
        });
        return outlet?.id ?? null;
      }));
    if (!outletId) {
      return NextResponse.json(
        { reply: buildIngestErrorReply("outlet usaha belum dibuat") },
        { status: 400 }
      );
    }

    const imageBuffer = Buffer.from(await (file as File).arrayBuffer());
    let result;
    try {
      result = await withDeadline(
        processAndCreateDraftReceipt({
          tenantId: user.tenantId,
          outletId,
          uploadedById: user.id,
          imageBuffer,
          mimeType: (file as File).type || "image/jpeg",
        }),
        200_000,
        "Pemrosesan nota melebihi 3 menit (OCR lambat atau jaringan bermasalah)"
      );
    } catch (err) {
      // Kuota/rate-limit/validasi -> balas ramah ke chat, bukan 500 mentah
      const message = err instanceof Error ? err.message : "kesalahan tidak diketahui";
      const status = err instanceof AuthError ? err.status : 500;
      return NextResponse.json({ reply: buildIngestErrorReply(message) }, { status });
    }

    const items = result.receipt.items ?? [];
    const lowConfidenceCount = items.filter((item) => item.isLowConfidence).length;
    const reviewUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/struk/${result.receipt.id}/review`;

    return NextResponse.json(
      toJsonSafe({
        receiptId: result.receipt.id,
        reviewUrl,
        itemCount: items.length,
        lowConfidenceCount,
        reply: buildReceiptReply({
          reviewUrl,
          itemCount: items.length,
          lowConfidenceCount,
          supplierName: result.receipt.supplier?.name ?? result.receipt.supplierNameRaw ?? null,
        }),
      }),
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}