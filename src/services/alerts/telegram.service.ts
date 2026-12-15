/**
 * Pengiriman digest alert ke Telegram via Bot API (tanpa dependency tambahan).
 * Aktif hanya bila TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID di-set; kalau tidak,
 * route cron tetap mengembalikan digest untuk dipakai workflow n8n.
 */
export function isTelegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

export async function sendTelegramMessage(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: text.slice(0, 3900),
      disable_web_page_preview: true,
    }),
  });
  return res.ok;
}