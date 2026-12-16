import {
  buildHelpReply,
  buildLinkFailReply,
  buildLinkOkReply,
  buildNotLinkedReply,
  buildUnlinkReply,
  generateLinkCode,
  normalizeLinkCode,
  type TelegramCommand,
} from "@/domain/telegram/link";
import { adminPrisma } from "@/lib/db/prisma";
import { hashOpaqueToken } from "@/services/saas/token.util";

/**
 * Penghubung akun Telegram (chat id <-> user usaha).
 *
 * Memakai `adminPrisma` karena alur ini terjadi TANPA konteks tenant:
 * kode diterbitkan untuk user yang sudah terautentikasi, sedangkan konsumsi
 * kode datang dari Telegram (chat mana pun). Terbatas pada tabel `users` &
 * `auth_tokens` — bukan modul fitur bisnis (lihat catatan lib/db/prisma.ts).
 */

const LINK_TTL_MINUTES = 15;

export interface TelegramLinkStatus {
  connected: boolean;
  chatIdMasked: string | null;
}

function maskChatId(chatId: string): string {
  if (chatId.length <= 6) return "***";
  return `${chatId.slice(0, 4)}***${chatId.slice(-2)}`;
}

export async function createTelegramLinkCode(userId: string): Promise<{
  code: string;
  expiresInMinutes: number;
}> {
  // satu kode aktif per user
  await adminPrisma.authToken.deleteMany({
    where: { userId, purpose: "TELEGRAM_LINK", consumedAt: null },
  });
  const code = generateLinkCode();
  await adminPrisma.authToken.create({
    data: {
      userId,
      tokenHash: hashOpaqueToken(code),
      purpose: "TELEGRAM_LINK",
      expiresAt: new Date(Date.now() + LINK_TTL_MINUTES * 60 * 1000),
    },
  });
  return { code, expiresInMinutes: LINK_TTL_MINUTES };
}

export type LinkChatResult =
  | { ok: true; businessName: string }
  | { ok: false; reason: "invalid" | "expired" | "chat_taken" };

export async function linkChatByCode(chatId: string, rawCode: string): Promise<LinkChatResult> {
  const code = normalizeLinkCode(rawCode);
  if (!code) return { ok: false, reason: "invalid" };

  const token = await adminPrisma.authToken.findUnique({
    where: { tokenHash: hashOpaqueToken(code) },
    include: { user: { include: { tenant: true } } },
  });
  if (!token || token.purpose !== "TELEGRAM_LINK" || token.consumedAt) {
    return { ok: false, reason: "invalid" };
  }
  if (token.expiresAt.getTime() < Date.now()) return { ok: false, reason: "expired" };

  const owner = await adminPrisma.user.findUnique({ where: { telegramChatId: chatId } });
  if (owner && owner.id !== token.userId) return { ok: false, reason: "chat_taken" };

  await adminPrisma.$transaction([
    adminPrisma.authToken.update({
      where: { id: token.id },
      data: { consumedAt: new Date() },
    }),
    adminPrisma.user.update({
      where: { id: token.userId },
      data: { telegramChatId: chatId },
    }),
  ]);

  return { ok: true, businessName: token.user.tenant.name };
}

export async function unlinkTelegramByChatId(chatId: string): Promise<boolean> {
  const res = await adminPrisma.user.updateMany({
    where: { telegramChatId: chatId },
    data: { telegramChatId: null },
  });
  return res.count > 0;
}

export async function unlinkTelegramByUserId(userId: string): Promise<void> {
  await adminPrisma.user.update({
    where: { id: userId },
    data: { telegramChatId: null },
  });
}

export interface TelegramIngestUser {
  id: string;
  tenantId: string;
  role: "OWNER" | "STAFF";
  isActive: boolean;
  defaultOutletId: string | null;
}

export async function resolveTelegramUser(chatId: string): Promise<TelegramIngestUser | null> {
  const user = await adminPrisma.user.findUnique({
    where: { telegramChatId: chatId },
    select: {
      id: true,
      tenantId: true,
      role: true,
      isActive: true,
      defaultOutletId: true,
    },
  });
  return user;
}

export async function getTelegramLinkStatus(userId: string): Promise<TelegramLinkStatus> {
  const user = await adminPrisma.user.findUnique({
    where: { id: userId },
    select: { telegramChatId: true },
  });
  const chatId = user?.telegramChatId ?? null;
  return {
    connected: Boolean(chatId),
    chatIdMasked: chatId ? maskChatId(chatId) : null,
  };
}

/** Dipakai endpoint ingest: pesan teks dari Telegram (perintah taut akun). */
export async function handleTelegramCommand(
  chatId: string,
  command: TelegramCommand
): Promise<string> {
  switch (command.kind) {
    case "start": {
      if (!command.code) return buildNotLinkedReply();
      const res = await linkChatByCode(chatId, command.code);
      return res.ok ? buildLinkOkReply(res.businessName) : buildLinkFailReply(res.reason);
    }
    case "unlink":
      return buildUnlinkReply(await unlinkTelegramByChatId(chatId));
    case "help":
    case "none":
    default:
      return buildHelpReply();
  }
}
