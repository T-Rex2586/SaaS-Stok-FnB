import { randomInt, timingSafeEqual } from "node:crypto";

/**
 * Penghubung akun Telegram & pembentuk balasan bot — dipakai endpoint ingest
 * (foto nota dari Telegram) dan alur taut akun (/start <KODE>).
 */

export const LINK_CODE_LENGTH = 8;
// Tanpa huruf/angka ambigu (O/0/I/1) agar mudah diketik ulang dari bot.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateLinkCode(): string {
  let out = "";
  for (let i = 0; i < LINK_CODE_LENGTH; i += 1) {
    out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return out;
}

export function normalizeLinkCode(input: string | null | undefined): string {
  return (input ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export type TelegramCommand =
  | { kind: "start"; code: string | null }
  | { kind: "unlink" }
  | { kind: "help" }
  | { kind: "none" };

export function parseTelegramCommand(text: string | null | undefined): TelegramCommand {
  const raw = (text ?? "").trim();
  if (!raw.startsWith("/")) return { kind: "none" };

  const [command, ...rest] = raw.split(/\s+/);
  // buang prefix "/" dan sufiks "@namabot" (bentuk comand di grup)
  const cmd = command.replace(/^\//, "").toLowerCase().split("@")[0];
  if (cmd === "start") {
    return { kind: "start", code: normalizeLinkCode(rest.join("")) || null };
  }
  if (cmd === "unlink" || cmd === "putus") return { kind: "unlink" };
  return { kind: "help" };
}

/** Bandingkan header rahasia secara konstan-waktu (gagal-tertutup bila kosong). */
export function guardTelegramSecret(
  headerValue: string | null | undefined,
  expected: string | null | undefined
): boolean {
  if (!expected || !headerValue) return false;
  const a = Buffer.from(headerValue);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function buildReceiptReply(input: {
  reviewUrl: string;
  itemCount: number;
  lowConfidenceCount: number;
  supplierName: string | null;
}): string {
  const lines = [`✅ Nota diterima — ${input.itemCount} item terbaca.`];
  if (input.supplierName) lines.push(`Suplier: ${input.supplierName}`);
  if (input.lowConfidenceCount > 0) {
    lines.push(`⚠️ ${input.lowConfidenceCount} item perlu dicek (keyakinan rendah).`);
  }
  lines.push(`Tinjau & konfirmasi di: ${input.reviewUrl}`);
  return lines.join("\n");
}

export function buildLinkOkReply(businessName: string): string {
  return [
    `✅ Akun Telegram terhubung ke "${businessName}".`,
    "Kirim foto nota suplier ke chat ini — nota otomatis jadi draf untuk dikonfirmasi di web.",
    "Kirim /unlink untuk memutuskan.",
  ].join("\n");
}

export function buildLinkFailReply(reason: "invalid" | "expired" | "chat_taken"): string {
  if (reason === "expired") {
    return "⚠️ Kode kedaluwarsa. Buat kode baru di Pengaturan → Nota via Telegram.";
  }
  if (reason === "chat_taken") {
    return "⚠️ Chat ini sudah terhubung ke akun lain. Kirim /unlink dulu, lalu coba lagi.";
  }
  return "⚠️ Kode tidak dikenali. Pastikan formatnya /start KODE (lihat Pengaturan → Nota via Telegram).";
}

export function buildUnlinkReply(ok: boolean): string {
  return ok
    ? "🔌 Akun Telegram diputuskan. Kirim /start <KODE> untuk menghubungkan lagi."
    : "ℹ️ Chat ini memang belum terhubung ke akun mana pun.";
}

export function buildNotLinkedReply(): string {
  return [
    "ℹ️ Chat ini belum terhubung ke akun HPPin.",
    "Buka aplikasi web → Pengaturan → Nota via Telegram → Buat kode,",
    "lalu kirim /start <KODE> ke chat ini.",
  ].join("\n");
}

export function buildHelpReply(): string {
  return [
    "🤖 Bot nota HPPin",
    "• Kirim FOTO nota suplier → nota jadi draf untuk dikonfirmasi di web",
    "• /start <KODE> → hubungkan chat ini dengan akun usaha",
    "• /unlink → putuskan hubungan",
  ].join("\n");
}

export function buildIngestErrorReply(message: string): string {
  return `⚠️ Nota gagal diproses: ${message}`;
}
