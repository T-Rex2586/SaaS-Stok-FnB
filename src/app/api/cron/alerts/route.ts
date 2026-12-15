import { NextRequest, NextResponse } from "next/server";
import { AuthError, handleApiError } from "@/lib/auth/session";
import { toJsonSafe } from "@/lib/formatters";
import { getAlertDigest } from "@/services/alerts/digest.service";
import {
  isTelegramConfigured,
  sendTelegramMessage,
} from "@/services/alerts/telegram.service";

/**
 * Endpoint digest alert untuk scheduler eksternal (cron / n8n).
 * Gagal-tertutup: wajib header `x-cron-secret` == env CRON_SECRET.
 * Body: { tenantId: string }.
 * Jika TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID di-set, digest langsung dikirim
 * ke Telegram; label "Pesan/Tidak" di workflow n8n memakai reorderDrafts.
 */
export async function POST(req: NextRequest) {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.get("x-cron-secret") !== secret) {
      throw new AuthError("Tidak diizinkan", 401);
    }

    const body = (await req.json().catch(() => ({}))) as { tenantId?: unknown };
    const tenantId = typeof body.tenantId === "string" ? body.tenantId : "";
    if (!tenantId) throw new AuthError("tenantId wajib diisi", 400);

    const digest = await getAlertDigest(tenantId);
    const telegramSent = isTelegramConfigured()
      ? await sendTelegramMessage(digest.summaryText)
      : false;

    return NextResponse.json(toJsonSafe({ ...digest, telegramSent }));
  } catch (err) {
    return handleApiError(err);
  }
}