-- Penghubung akun Telegram: kode tautan (/start <KODE>) & chat id per user
ALTER TYPE "AuthTokenPurpose" ADD VALUE 'TELEGRAM_LINK';

ALTER TABLE "users" ADD COLUMN "telegram_chat_id" TEXT;
CREATE UNIQUE INDEX "users_telegram_chat_id_key" ON "users"("telegram_chat_id");
