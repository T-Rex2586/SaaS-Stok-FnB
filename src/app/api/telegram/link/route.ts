import { NextResponse } from "next/server";
import { handleApiError, requireSession } from "@/lib/auth/session";
import {
  createTelegramLinkCode,
  getTelegramLinkStatus,
  unlinkTelegramByUserId,
} from "@/services/telegram/link.service";

/** Status penghubung Telegram akun yang sedang login (untuk kartu Pengaturan). */
export async function GET() {
  try {
    const session = await requireSession();
    const status = await getTelegramLinkStatus(session.userId);
    return NextResponse.json({
      ...status,
      botUsername: process.env.TELEGRAM_BOT_USERNAME ?? null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Terbitkan kode taut akun (berlaku 15 menit, sekali pakai). */
export async function POST() {
  try {
    const session = await requireSession(["OWNER", "STAFF"]);
    const { code, expiresInMinutes } = await createTelegramLinkCode(session.userId);
    return NextResponse.json({
      code,
      expiresInMinutes,
      botUsername: process.env.TELEGRAM_BOT_USERNAME ?? null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Putuskan hubungan Telegram akun yang sedang login. */
export async function DELETE() {
  try {
    const session = await requireSession(["OWNER", "STAFF"]);
    await unlinkTelegramByUserId(session.userId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}