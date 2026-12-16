# Deploy HPPin (P1) + n8n ke Azure

Script idempoten — aman dijalankan berulang; resource hanya dibuat bila belum ada.

## Arsitektur

```
rg-hppin/
├── hppin-<id>.azurewebsites.net    App Service Linux (Node 22, plan B1, East Asia)
│                                   P1 di-build standalone LOKAL lalu di-upload
│                                   (tanpa Docker/ACR/Oryx), TLS otomatis
├── n8n-<id>.azurewebsites.net      App Service Web App for Containers, image
│                                   publik n8nio/n8n di plan yang sama, TLS otomatis
├── sthppin<id>                     Storage Blob — container 'receipts'
│                                   (foto struk via SDK @azure/storage-blob)
└── pg-hppin<rand>                  PostgreSQL Flexible Server (Burstable B1ms,
                                    East Asia), DB hppin_db + schema n8n
```

- **Build & migrasi terjadi lokal** di mesin yang menjalankan `deploy.sh`:
  `prisma db execute` (init SQL: role RLS `hppin_app`, extension, schema n8n) →
  `prisma migrate deploy` → `next build` (output standalone) → upload
  `.next/standalone` + static + public. Server hanya menjalankan `node server.js`.
- **TLS otomatis** di kedua host → syarat webhook Telegram terpenuhi.
- **Region App Service = koreacentral**: Gemini API memblokir geo East Asia
  ("User location is not supported"), sedangkan japaneast/centralindia dilarang
  policy langganan dan Southeast Asia kuotanya 0. `deploy.sh` memindahkan
  plan/app otomatis bila `APP_LOCATION` berbeda (nama app dipertahankan →
  URL tidak berubah).
- **OCR**: `GEMINI_API_KEY` wajib untuk pemakaian nyata (Vision, ~2–10 detik).
  Fallback Tesseract.js dipakai bila kunci kosong — di plan B1 praktis terlalu
  lambat (timeout 175 dtk). Semua panggilan OCR dibatasi waktu (Gemini 30 dtk,
  Tesseract 175 dtk, route 200 dtk) supaya bot selalu membalas.
- Rahasia sebagai App Settings, sumbernya `deploy/.env.production` (gitignored,
  auto-generate saat pertama run; `CRON_SECRET` & `PG_SERVER_NAME` dipersist
  agar stabil antar deploy).

## Kenapa bukan Container Apps / ACR / Oryx?

Ditemukan lewat uji langsung pada langganan Azure for Students:
azure-cli 2.94+ membuat environment **Express** yang **tidak mendukung volume
Azure Files**; **ACR Tasks diblokir** (jadi `az acr build` & `containerapp up
--source` gagal); image `n8nio/n8n` ditolak Express ("unsupported device
nodes"); build Oryx di plan B1 menggantung >45 menit. Karena itu: prebuilt
standalone + App Service untuk keduanya.

## Prasyarat

1. `pip3 install azure-cli` + `az login` (langganan aktif). Butuh `zip`, `openssl`.
2. `RESEND_API_KEY` di `.env.production` — **wajib** agar email verifikasi
   pendaftaran terkirim.
3. Opsional: `GEMINI_API_KEY` (kosong = OCR fallback Tesseract.js),
   `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` (kirim digest otomatis).
4. Token 2 bot Telegram dari BotFather — setelah n8n online.

## Pemakaian

```bash
./deploy/deploy.sh          # deploy penuh (P1 + n8n)
./deploy/deploy.sh --seed   # + prisma db seed (data dummy demo)
PLAN_SKU=B1 ./deploy/deploy.sh   # ganti SKU plan App Service (default B1)
```

> `deploy.sh` menjalankan `next build` lokal — perlu Node 22 & `npm ci` sekali di
> repo ini. Migrasi dijalankan dari mesin ini ke Azure Postgres (firewall `All`).

**Setup pertama di n8n**: buat akun owner → credential Telegram per bot →
import `deploy/n8n/daily-alert-digest.json` (Schedule → HTTP POST digest →
Telegram). Bot test & prod harus dipisah (1 bot = 1 webhook).

### Endpoint digest alert (untuk n8n / cron)

```bash
curl -X POST "https://<hppin>.azurewebsites.net/api/cron/alerts" \
  -H "x-cron-secret: $CRON_SECRET" -H "Content-Type: application/json" \
  -d '{"tenantId":"<uuid-tenant>"}'
```

Respons: `lowStock` (dengan `waMeLink` + `reorderMessage` siap-kirim),
`priceRises`, `marginBreaches`, `summaryText` (siap Telegram). Bila
`TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` diisi, digest dikirim otomatis
(`telegramSent: true`). Tombol "Pesan via WA" juga tampil di dashboard.

## Biaya (perkiraan, dari kredit Azure for Students $100)

| Komponen | Per bulan |
|---|---|
| App Service plan B1 (P1 + n8n berbagi) | ~$13 |
| PostgreSQL Flexible B1ms + storage 32 GB | ~$16 |
| Blob (foto struk) | ~$0.02 |

Total ± **$29/bln**. F1 gratis tidak tersedia (kuota 0 di langganan ini).

## Kirim nota dari Telegram

1. Buat bot di BotFather → simpan token sebagai credential Telegram di n8n.
2. Import `deploy/n8n/telegram-receipt.json` di n8n, ganti placeholder
   (URL app, `TELEGRAM_INGEST_SECRET` dari `deploy/.env.production`, token bot di
   node "Unduh Berkas"), lalu **aktifkan workflow** agar Telegram mendaftarkan
   webhook ke n8n.
3. Di aplikasi web: **Pengaturan → Nota via Telegram → Buat Kode Taut**, lalu
   kirim `/start <KODE>` ke bot dari akun Telegram pemilik usaha.
4. Kirim foto nota ke bot → nota jadi **DRAFT_REVIEW** dan bot membalas tautan
   review. Konfirmasi tetap dilakukan manusia di web.

Endpoint yang dipakai n8n (gagal-tertutup, wajib header `x-telegram-secret`):

```bash
curl -X POST "https://<hppin>.azurewebsites.net/api/telegram/ingest" \
  -H "x-telegram-secret: $TELEGRAM_INGEST_SECRET" \
  -F "chatId=<id-chat>" -F "image=@nota.jpg"
```

Uji cepat tanpa Telegram: pakai perintah di atas dengan `chatId` yang sudah
ditautkan → respons berisi `receiptId`, `reviewUrl`, `itemCount`, `reply`.

## Teardown

```bash
az group delete -g rg-hppin -y    # hapus SEMUA resource yang dibuat script
```

## Catatan & keterbatasan

- `shortcut:` **migrasi & build dijalankan lokal** — butuh Node 22 + akses
  jaringan ke Postgres dari mesin deploy. Untuk CI nanti: jalankan langkah yang
  sama di runner.
- `shortcut:` **firewall Flexible Server terbuka (All IPs)** + SSL wajib —
  cukup untuk demo; password 32-hex random.
- `shortcut:` **Foto struk disimpan di Azure Blob Storage** via SDK resmi
  `@azure/storage-blob` (Azure S3 Gateway menolak SigV4 SDK aws → 403).
  Alternatif: isi kredensial Cloudflare R2 di `.env.production` — driver
  `receipt-storage.ts` mendukung R2, Azure, dan lokal.
- `shortcut:` **`N8N_USER_FOLDER=/tmp/.n8n`** — volume `/home` App Service
  menimpa `/home/node/.n8n` milik image n8n; data workflow ada di Postgres.
- `shortcut:` **Postgres di region East Asia** (SE Asia kehabisan kapasitas
  Burstable) dan **plan App Service di East Asia** (kuota SE Asia 0).
- `shortcut:` **Azure Blob S3 Gateway** (`R2_ENDPOINT`). Alternatif: isi
  kredensial Cloudflare R2 di `.env.production` — modul storage sama.
