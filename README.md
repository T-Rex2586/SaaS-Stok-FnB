# HPPin: Buku Kas HPP & Stok Bahan Baku UMKM Kuliner Indonesia

HPPin adalah platform SaaS operasional untuk pemilik warung, kafe, katering, dan kedai makan di Indonesia agar dapat menghitung **Harga Pokok Penjualan (HPP) per porsi secara otomatis** dari foto nota belanja suplier, memantau stok bahan baku, dan mengelola tim dapur.

## Arsitektur SaaS & Fitur Utama

1. **Pendaftaran Mandiri (`/daftar`) & Verifikasi Email via Resend**
   - Pemilik usaha dapat mendaftarkan usaha sendiri, memilih template bahan awal (*Warung Ayam*, *Kedai Kopi*, *Warung Makan*, atau *Kosong*), dan otomatis mendapat masa uji coba 14 hari.
   - Pengiriman email verifikasi pendaftaran, undangan staf operasional, atur ulang kata sandi (`/lupa-sandi`), bukti pembayaran paket, dan ringkasan peringatan margin menggunakan **Resend** (dengan cadangan lokal `./storage/dev-emails.jsonl` bila `RESEND_API_KEY` belum diisi).
2. **Penyimpanan Foto Nota di Cloudflare R2 (`S3-Compatible`)**
   - Foto nota belanja dikompres ke WebP di browser lalu disimpan ke bucket **Cloudflare R2** di bawah prefix terisolasi `receipts/{tenant_id}/{yyyy-mm}/{uuid}.webp` (otomatis kembali ke folder `./storage` lokal bila variabel `R2_*` dikosongkan).
3. **Ekstraksi Nota Multimodal & Normalisasi Bahan**
   - Membaca foto nota suplier menggunakan **Google Gemini 2.5 Flash** (dengan cadangan lokal **Tesseract.js**), memvalidasi perkalian `qty * harga = subtotal`, dan mencocokkan nama singkatan pasar ke master bahan.
4. **Manajemen Tim, Multi-Cabang, Paket Langganan, & Metering Kuota (`/pengaturan`)**
   - Pembatasan kuota scan nota per bulan (`FREE_TRIAL` 15 nota, `STARTER` 120 nota, `PRO` 500 nota), batas cabang (`outlets`), batas akun staf (`staff_invitations`), *sliding-window rate limiter*, penerbitan tagihan, webhook aktivasi paket, serta `audit_logs`.
5. **Backoffice Super-Admin Lintas-Tenant (`/superadmin`)**
   - Pemantauan MRR aktif, konsumsi kuota scan dan panggilan Gemini seluruh usaha terdaftar, perubahan paket, serta penangguhan/pemulihan akses tenant.
6. **Isolasi Multi-Tenant PostgreSQL Row-Level Security (RLS)**
   - Seluruh tabel bertenant dilindungi kebijakan RLS PostgreSQL pada role non-superuser `hppin_app` menggunakan variabel transaksi `app.current_tenant_id`.

## Setup Lokal dengan Docker

```bash
# 1. Salin file konfigurasi environment
cp .env.example .env

# 2. Jalankan PostgreSQL 16 di Docker
npm run db:up

# 3. Instal dependensi
npm install

# 4. Terapkan seluruh migrasi skema + RLS & isi data contoh
npx prisma migrate deploy
npm run db:seed

# 5. Jalankan server pengembangan
npm run dev
```

Buka `http://localhost:3000` di browser.

## Konfigurasi Environment Variable (`.env`)

| Variabel | Fungsi |
|---|---|
| `DATABASE_URL` | Koneksi runtime aplikasi memakai role `hppin_app` (wajib patuh RLS). |
| `DIRECT_URL` | Koneksi admin skema untuk migrasi Prisma, seed, dan otentikasi awal. |
| `JWT_SECRET` | Kunci penandatanganan sesi HttpOnly Cookie (`HS256`). |
| `NEXT_PUBLIC_APP_URL` | URL dasar aplikasi untuk tautan di dalam email Resend (misal `http://localhost:3000`). |
| `RESEND_API_KEY` | API key dari `resend.com` (`re_...`). Bila kosong, email dicatat ke `./storage/dev-emails.jsonl`. |
| `RESEND_FROM_EMAIL` | Alamat pengirim terverifikasi di Resend (contoh `HPPin <notifikasi@domainanda.id>`). |
| `R2_ACCOUNT_ID` | Account ID 32 karakter dari dashboard Cloudflare R2. |
| `R2_ACCESS_KEY_ID` | Access Key ID dari Account API Token R2 (*Object Read & Write*). |
| `R2_SECRET_ACCESS_KEY` | Secret Access Key dari Account API Token R2. |
| `R2_BUCKET_NAME` | Nama bucket R2 tempat foto nota disimpan (contoh `hppin-receipts`). |
| `GEMINI_API_KEY` | Kunci API Gemini untuk ekstraksi foto nota & saran harga (fallback otomatis ke Tesseract bila kosong). |
| `BILLING_WEBHOOK_SECRET` | Rahasia header `x-webhook-secret` untuk endpoint `/api/billing/webhook` di produksi. |

## Akun Contoh Hasil Seed (`npm run db:seed`)

- **Owner + Super-Admin Platform** (`Warung Ayam Geprek Bu Sari`): `owner@geprekbusari.id` / `password123`
- **Staf Operasional Dapur**: `staff@geprekbusari.id` / `password123`
- **Owner Tenant Kedua (Uji RLS)** (`Kedai Kopi Senja Nusantara`): `owner@kopisenja.id` / `password123`

## Pengujian & Verifikasi

```bash
npm test
npm run db:verify-rls
npx tsc --noEmit
npm run build
```
