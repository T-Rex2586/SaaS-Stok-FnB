# Deploy HPPin (P1) + n8n ke Azure

Script idempoten — aman dijalankan berulang; resource hanya dibuat bila belum ada.

## Arsitektur

```
rg-hppin/  (southeastasia, kecuali Postgres di eastasia)
├── hppin-<id>.azurewebsites.net   App Service Linux (Node 22, plan F1 gratis)
│                                  P1 dibangun server-side oleh Oryx (tanpa
│                                  Docker/ACR), TLS otomatis
├── sthppin<id>                    Storage Blob — container 'receipts'
│                                  (foto struk via S3 Gateway, kompatibel
│                                  @aws-sdk/client-s3 melalui env R2_*)
├── cae-hppin                      Container Apps Environment EXPRESS
│   └── n8n                        n8nio/n8n (image publik, TLS otomatis,
│                                  auto scale-from-zero)
└── pg-hppin<rand>                 PostgreSQL Flexible Server (Burstable B1ms,
                                   DB hppin_db + schema n8n)
```

- **Migrasi otomatis**: startup App Service menjalankan script `start:azure`
  (`prisma db execute` init SQL → `prisma migrate deploy` → `next start`).
  Init SQL membuat role RLS `hppin_app`, extension pgcrypto/pg_trgm, schema n8n.
- **TLS otomatis** di kedua host → syarat webhook Telegram terpenuhi.
- Rahasia sebagai App Settings (P1) / Container Secrets (n8n), sumbernya
  `deploy/.env.production` (gitignored, auto-generate saat pertama run).

## Kenapa bukan semua di Container Apps?

azure-cli 2.94/RP kini membuat environment baru sebagai **Express**, yang tidak
mendukung volume Azure Files — dan ACR Tasks (build image di cloud) **diblokir
pada langganan Azure for Students**. Karena itu P1 memakai App Service (Oryx
build tanpa Docker) dan n8n memakai image publik. Tidak ada build image lokal.

## Prasyarat

1. `pip3 install azure-cli` + `az login` (langganan aktif). `zip` & `openssl`.
2. `RESEND_API_KEY` di `.env.production` — **wajib** agar email verifikasi
   pendaftaran terkirim.
3. Opsional: `GEMINI_API_KEY` (kosong = OCR fallback Tesseract.js).
4. Token 2 bot Telegram dari BotFather — setelah n8n online.

## Pemakaian

```bash
./deploy/deploy.sh          # deploy penuh (App Service + n8n)
./deploy/deploy.sh --seed   # + prisma db seed (data dummy demo)
PLAN_SKU=B1 ./deploy/deploy.sh   # App Service selalu-hangat (~$13/bln)
```

**Setup pertama di n8n**: buat akun owner → credential Telegram per bot →
workflow: cron harian → HTTP Request ke
`https://<hppin>.azurewebsites.net/api/cron/alerts` → filter alert →
kirim Telegram; Telegram Trigger untuk konfirmasi "Pesan/Tidak"
(1 bot = 1 webhook — pisahkan bot test & prod).

### Endpoint digest alert (untuk n8n / cron)

```bash
curl -X POST "https://<hppin>.azurewebsites.net/api/cron/alerts" \
  -H "x-cron-secret: $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"tenantId":"<uuid-tenant>"}'
```

Respons JSON berisi `lowStock` (dengan `waMeLink` + `reorderMessage` siap-kirim),
`priceRises`, `marginBreaches`, dan `summaryText` (siap dikirim ke Telegram).
Bila `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` diisi di `.env.production`,
digest otomatis dikirim ke Telegram (`telegramSent: true`); jika tidak,
workflow n8n yang mengirim. Tombol "Pesan via WA" juga tampil di dashboard.

**Workflow n8n versioned**: import `deploy/n8n/daily-alert-digest.json`
(Schedule 07:00 → HTTP POST digest → Telegram). Ganti placeholder URL, secret,
tenant id, dan chat id sesuai catatan di file.

## Biaya (perkiraan, dari kredit Azure for Students $100)

| Komponen | Per bulan |
|---|---|
| PostgreSQL Flexible B1ms + storage 32 GB | ~$16 |
| App Service F1 (gratis) | $0 |
| n8n Container App (auto scale-from-zero) | ~$0–5 |
| Blob (foto struk) | ~$0.02 |

Total ± **$16–21/bln** (dengan `PLAN_SKU=B1`: ±$30).

## Teardown

```bash
az group delete -g rg-hppin -y    # hapus SEMUA resource yang dibuat script
```

## Catatan & keterbatasan

- `shortcut:` **firewall Flexible Server terbuka (All IPs)** + SSL wajib —
  cukup untuk demo; password 32-hex random.
- `shortcut:` **Plan F1** tidak selalu-hangat → request pertama bisa lambat
  (cold start puluhan detik). Untuk demo pitching: `PLAN_SKU=B1`.
- `shortcut:` **Azure Blob S3 Gateway** diakses via klien AWS S3 (`R2_ENDPOINT`).
  Jika bermasalah: isi kredensial Cloudflare R2 di `.env.production` — modul
  storage (`src/lib/storage/receipt-storage.ts`) sama.
- `shortcut:` **Postgres dieksekusi di region eastasia** karena kapasitas
  Burstable southeastasia penuh (SkuNotAvailable).
- Nama server Postgres dipersist di `.env.production` (`PG_SERVER_NAME`) agar
  re-run mengadopsi server yang sama.
