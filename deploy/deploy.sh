#!/usr/bin/env bash
# ============================================================================
# deploy.sh — Deploy HPPin (P1) + n8n ke Azure
# ----------------------------------------------------------------------------
# Idempoten: aman dijalankan berulang; resource hanya dibuat bila belum ada.
#
# Arsitektur (rg-hppin):
#   App Service (Linux, Node 22)  : P1 — build oleh Oryx server-side (tanpa
#                                   Docker/ACR), URL deterministik, TLS otomatis
#   Storage Blob                  : container 'receipts' (foto struk, S3 Gateway)
#   App Service (Linux, Node 22)  : P1 — build standalone lokal (tanpa Docker/
#                                   Oryx), URL deterministik, TLS otomatis
#   App Service (container n8n)   : n8n — image publik n8nio/n8n di plan yang
#                                   sama, TLS otomatis
#   Storage Blob                  : container 'receipts' (foto struk, S3 Gateway)
#   PostgreSQL Flexible Server    : Burstable B1ms, DB hppin_db + schema n8n
#
# Migrasi DB otomatis: startup App Service menjalankan
# `prisma db execute` (init SQL: role RLS + extension + schema n8n) lalu
# `prisma migrate deploy` (lihat script "start:azure" di package.json).
#
# Usage:
#   ./deploy.sh           # deploy penuh
#   ./deploy.sh --seed    # + `prisma db seed` setelah deploy
#
# Rahasia dibaca dari deploy/.env.production (tidak masuk git).
# Teardown lengkap: az group delete -g rg-hppin -y
# ============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/.."

# ---- Konfigurasi target ------------------------------------------------------
LOCATION="southeastasia"
RG="rg-hppin"
PLAN_NAME="asp-hppin"
PLAN_SKU="${PLAN_SKU:-B1}"        # B1 = selalu-hangat (~$13/bln); F1 = gratis
                                  # (kuota F1 langganan ini 0 — dipakai app lain)
APP_LOCATION="${APP_LOCATION:-koreacentral}"  # eastasia diblokir geo utk Gemini API
                                              # (kuota App Service SE Asia = 0, policy)
                                              # koreacentral: diizinkan + Gemini didukung

SEED=0
while [ $# -gt 0 ]; do
  case "$1" in
    --seed) SEED=1 ;;
    *) die "Flag tak dikenal: $1 (pakai --seed)" ;;
  esac
  shift
done

log()  { printf '\033[1;36m[deploy]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[deploy]\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m[deploy] ERROR:\033[0m %s\n' "$*" >&2; exit 1; }

command -v az >/dev/null || die "azure-cli belum terpasang (pip3 install azure-cli)"
command -v openssl >/dev/null || die "openssl tidak ditemukan"
command -v zip >/dev/null || die "zip tidak ditemukan (apt-get install zip)"

# ---- Rahasia dari .env.production --------------------------------------------
ENV_FILE="$SCRIPT_DIR/.env.production"
if [ ! -f "$ENV_FILE" ]; then
  log "Membuat $ENV_FILE dari template (rahasia auto-generated)"
  sed \
    -e "s|__JWT_SECRET__|$(openssl rand -hex 32)|" \
    -e "s|__BILLING_WEBHOOK_SECRET__|$(openssl rand -hex 24)|" \
    -e "s|__CRON_SECRET__|$(openssl rand -hex 24)|" \
    -e "s|__TELEGRAM_INGEST_SECRET__|$(openssl rand -hex 24)|" \
    -e "s|__DB_ADMIN_PASSWORD__|$(openssl rand -hex 16)|" \
    -e "s|__DB_APP_PASSWORD__|$(openssl rand -hex 16)|" \
    -e "s|__N8N_ENCRYPTION_KEY__|$(openssl rand -hex 24)|" \
    "$SCRIPT_DIR/.env.production.example" > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
fi
# shellcheck disable=SC1090
source "$ENV_FILE"

: "${SUBSCRIPTION_ID:?SUBSCRIPTION_ID kosong di .env.production}"
: "${JWT_SECRET:?JWT_SECRET kosong di .env.production}"
: "${DB_ADMIN_PASSWORD:?DB_ADMIN_PASSWORD kosong di .env.production}"
: "${DB_APP_PASSWORD:?DB_APP_PASSWORD kosong di .env.production}"
: "${N8N_ENCRYPTION_KEY:?N8N_ENCRYPTION_KEY kosong di .env.production}"
RESEND_API_KEY="${RESEND_API_KEY:-}"
RESEND_FROM_EMAIL="${RESEND_FROM_EMAIL:-HPPin <onboarding@resend.dev>}"
GEMINI_API_KEY="${GEMINI_API_KEY:-}"
GEMINI_MODEL="${GEMINI_MODEL:-gemini-2.5-flash}"
BILLING_WEBHOOK_SECRET="${BILLING_WEBHOOK_SECRET:-$(openssl rand -hex 24)}"
CRON_SECRET="${CRON_SECRET:-$(openssl rand -hex 24)}"
TELEGRAM_INGEST_SECRET="${TELEGRAM_INGEST_SECRET:-$(openssl rand -hex 24)}"
TELEGRAM_BOT_USERNAME="${TELEGRAM_BOT_USERNAME:-}"
TELEGRAM_BOT_TOKEN="${TELEGRAM_BOT_TOKEN:-}"
TELEGRAM_CHAT_ID="${TELEGRAM_CHAT_ID:-}"
PG_SERVER_NAME="${PG_SERVER_NAME:-}"

# Kredensial opsional boleh diambil dari .env (dev lokal yang sudah diisi) bila
# .env.production belum memuatnya; nilai di .env.production selalu menang.
env_or_file() { # $1 = nama variabel
  local cur="${!1:-}"
  if [ -n "$cur" ]; then printf '%s' "$cur"; return; fi
  [ -f .env ] && sed -n "s/^$1=\"\{0,1\}\([^\"\n]*\)\"\{0,1\}$/\1/p" .env | tail -1
}
RESEND_API_KEY="$(env_or_file RESEND_API_KEY)"
GEMINI_API_KEY="$(env_or_file GEMINI_API_KEY)"
R2_ACCOUNT_ID="$(env_or_file R2_ACCOUNT_ID)"
R2_ACCESS_KEY_ID="$(env_or_file R2_ACCESS_KEY_ID)"
R2_SECRET_ACCESS_KEY="$(env_or_file R2_SECRET_ACCESS_KEY)"
R2_BUCKET_NAME="$(env_or_file R2_BUCKET_NAME)"

# Persist secret scheduler agar stabil antar deploy (dipakai workflow n8n)
if ! grep -q '^CRON_SECRET=' "$ENV_FILE"; then
  echo "CRON_SECRET=\"$CRON_SECRET\"" >> "$ENV_FILE"
fi
if ! grep -q '^TELEGRAM_BOT_TOKEN=' "$ENV_FILE"; then
  echo 'TELEGRAM_BOT_TOKEN=""' >> "$ENV_FILE"
  echo 'TELEGRAM_CHAT_ID=""' >> "$ENV_FILE"
fi
if ! grep -q '^TELEGRAM_INGEST_SECRET=' "$ENV_FILE"; then
  echo "TELEGRAM_INGEST_SECRET=\"$TELEGRAM_INGEST_SECRET\"" >> "$ENV_FILE"
fi
if ! grep -q '^TELEGRAM_BOT_USERNAME=' "$ENV_FILE"; then
  echo 'TELEGRAM_BOT_USERNAME=""' >> "$ENV_FILE"
fi

[ -n "$RESEND_API_KEY" ] || warn "RESEND_API_KEY kosong: email verifikasi pendaftaran TIDAK akan terkirim"
[ -n "$GEMINI_API_KEY" ] || warn "GEMINI_API_KEY kosong: OCR memakai fallback Tesseract.js"

# ---- Nama resource -----------------------------------------------------------
UNIQ="$(echo "$SUBSCRIPTION_ID" | tr -d '-' | cut -c1-10 | tr 'A-Z' 'a-z')"
STG_NAME="sthppin${UNIQ:0:10}"
WEBAPP_NAME="hppin-${UNIQ:0:8}"                  # harus unik global (.azurewebsites.net)
WEBAPP_URL="https://${WEBAPP_NAME}.azurewebsites.net"
PG_FQDN="${PG_SERVER_NAME:+${PG_SERVER_NAME}.postgres.database.azure.com}"
WEBAPP_N8N="n8n-${UNIQ:0:8}"
N8N_URL="https://${WEBAPP_N8N}.azurewebsites.net"

# ---- Helper -------------------------------------------------------------------
ensure_group() {
  az group show -n "$RG" -o none 2>/dev/null || az group create -n "$RG" -l "$LOCATION" -o none
}

ensure_storage() {
  az storage account show -n "$STG_NAME" -g "$RG" -o none 2>/dev/null \
    || az storage account create -n "$STG_NAME" -g "$RG" -l "$LOCATION" \
         --sku Standard_LRS --kind StorageV2 --https-only true -o none
  local conn
  conn="$(az storage account show-connection-string -n "$STG_NAME" -g "$RG" --query connectionString -o tsv)"
  az storage container show -n receipts --connection-string "$conn" -o none 2>/dev/null \
    || az storage container create -n receipts --connection-string "$conn" -o none
}

persist_pg_name() { # $1 = nama server
  if grep -q '^PG_SERVER_NAME=' "$ENV_FILE"; then
    sed -i "s|^PG_SERVER_NAME=.*|PG_SERVER_NAME=\"$1\"|" "$ENV_FILE"
  else
    echo "PG_SERVER_NAME=\"$1\"" >> "$ENV_FILE"
  fi
}

ensure_pg() {
  PG_NAME="${PG_SERVER_NAME:-}"
  local st
  st="$(az provider show -n Microsoft.DBforPostgreSQL --query registrationState -o tsv 2>/dev/null || echo NotFound)"
  if [ "$st" != "Registered" ]; then
    log "Registrasi provider Microsoft.DBforPostgreSQL..."
    az provider register -n Microsoft.DBforPostgreSQL -o none
    for i in $(seq 1 30); do
      st="$(az provider show -n Microsoft.DBforPostgreSQL --query registrationState -o tsv 2>/dev/null || echo NotFound)"
      [ "$st" = "Registered" ] && break
      sleep 10
    done
    [ "$st" = "Registered" ] || die "Registrasi Microsoft.DBforPostgreSQL timeout"
  fi

  if [ -n "$PG_SERVER_NAME" ] && az postgres flexible-server show -g "$RG" -n "$PG_SERVER_NAME" -o none 2>/dev/null; then
    if [ "$(az postgres flexible-server show -g "$RG" -n "$PG_SERVER_NAME" --query "provisioningState" -o tsv 2>/dev/null || echo "")" = "Failed" ]; then
      warn "Server $PG_SERVER_NAME berstatus Failed — hapus & buat ulang"
      az postgres flexible-server delete -g "$RG" -n "$PG_SERVER_NAME" --yes -o none 2>/dev/null || true
    else
      log "Postgres sudah ada — diadopsi ($PG_SERVER_NAME)"
      return 0
    fi
  fi

  # Nama acak per percobaan (percobaan gagal meninggalkan phantom nama+region);
  # eastasia lebih dulu karena southeastasia kehabisan kapasitas Burstable.
  local loc candidate
  for loc in eastasia "$LOCATION"; do
    candidate="pg-hppin$(openssl rand -hex 3)"
    if az postgres flexible-server create -g "$RG" -n "$candidate" -l "$loc" \
         --tier Burstable --sku-name Standard_B1ms --version 16 \
         --admin-user hppin_admin --admin-password "$DB_ADMIN_PASSWORD" \
         --public-access All -o none 2>/tmp/pg-create.log; then
      PG_SERVER_NAME="$candidate"
      PG_FQDN="${candidate}.postgres.database.azure.com"
      persist_pg_name "$candidate"
      log "Postgres dibuat: $candidate ($loc, Standard_B1ms)"
      return 0
    fi
    log "  gagal di $loc — bersihkan sisa & coba region berikutnya"
    az postgres flexible-server delete -g "$RG" -n "$candidate" --yes -o none 2>/dev/null || true
  done
  die "Gagal membuat Flexible Server di semua region — lihat /tmp/pg-create.log"
}

webapp_exists() { az webapp show -g "$RG" -n "$WEBAPP_NAME" -o none 2>/dev/null; }

ensure_webapp() {
  # Region harus pindah (mis. dari eastasia yang diblokir geo Gemini API):
  # hapus app + plan lama lalu buat plan baru; NAMA app dipertahankan sehingga
  # URL publiknya tidak berubah.
  local cur_loc=""
  if az appservice plan show -g "$RG" -n "$PLAN_NAME" -o none 2>/dev/null; then
    cur_loc="$(az appservice plan show -g "$RG" -n "$PLAN_NAME" --query location -o tsv)"
  fi
  if [ -n "$cur_loc" ] && [ "$cur_loc" != "$APP_LOCATION" ]; then
    warn "Plan $PLAN_NAME ada di $cur_loc, diminta $APP_LOCATION — rekreasi (URL tetap)"
    local app
    for app in "$WEBAPP_NAME" "$WEBAPP_N8N"; do
      if az webapp show -g "$RG" -n "$app" -o none 2>/dev/null; then
        az webapp delete -g "$RG" -n "$app" -o none
      fi
    done
    az appservice plan delete -g "$RG" -n "$PLAN_NAME" --yes -o none
    sleep 20
  fi
  az appservice plan show -g "$RG" -n "$PLAN_NAME" -o none 2>/dev/null \
    || az appservice plan create -g "$RG" -n "$PLAN_NAME" -l "$APP_LOCATION" \
         --sku "$PLAN_SKU" --is-linux -o none
  webapp_exists \
    || az webapp create -g "$RG" -p "$PLAN_NAME" -n "$WEBAPP_NAME" \
         --runtime "NODE:22-lts" -o none
}

ensure_n8n() {
  az webapp show -g "$RG" -n "$WEBAPP_N8N" -o none 2>/dev/null \
    || az webapp create -g "$RG" -p "$PLAN_NAME" -n "$WEBAPP_N8N" \
         --deployment-container-image-name "n8nio/n8n:latest" -o none
  # N8N_USER_FOLDER=/tmp: volume /home App Service menimpa /home/node/.n8n
  az webapp config appsettings set -g "$RG" -n "$WEBAPP_N8N" --settings \
    "WEBSITES_PORT=5678" "N8N_USER_FOLDER=/tmp/.n8n" "WEBHOOK_URL=$N8N_URL/" \
    "N8N_HOST=$WEBAPP_N8N.azurewebsites.net" "N8N_PROTOCOL=https" \
    "N8N_ENCRYPTION_KEY=$N8N_ENCRYPTION_KEY" "GENERIC_TIMEZONE=Asia/Jakarta" \
    "TZ=Asia/Jakarta" "DB_TYPE=postgresdb" "DB_POSTGRESDB_HOST=$PG_FQDN" \
    "DB_POSTGRESDB_PORT=5432" "DB_POSTGRESDB_DATABASE=hppin_db" \
    "DB_POSTGRESDB_USER=hppin_admin" "DB_POSTGRESDB_PASSWORD=$DB_ADMIN_PASSWORD" \
    "DB_POSTGRESDB_SCHEMA=n8n" "DB_POSTGRESDB_SSL_ENABLED=true" -o none
}

wait_http() { # $1 = base url, $2 = path
  local code="" i
  for i in $(seq 1 72); do
    code="$(curl -s -o /dev/null -w "%{http_code}" --max-time 15 "$1$2" || true)"
    case "$code" in 200|301|302|307) log "OK $1$2 -> $code"; return 0 ;; esac
    sleep 5
  done
  die "Health check gagal setelah 6 menit: $1$2 (terakhir: $code)"
}

# ============================================================================
log "== 1/6 Langganan & resource group =="
az account set --subscription "$SUBSCRIPTION_ID"
ensure_group

log "== 2/6 Blob Storage utk foto struk ($STG_NAME) =="
ensure_storage

log "== 3/6 PostgreSQL Flexible Server =="
ensure_pg
az postgres flexible-server db show -g "$RG" -s "$PG_NAME" -n hppin_db -o none 2>/dev/null \
  || az postgres flexible-server db create -g "$RG" -s "$PG_NAME" -n hppin_db -o none
# Extension wajib di-allow-list di server (init SQL memakai pgcrypto & pg_trgm)
az postgres flexible-server parameter set -g "$RG" -s "$PG_NAME" \
  --name azure.extensions --value "PGCRYPTO,PG_TRGM" -o none
log "Postgres FQDN: $PG_FQDN"

DATABASE_URL="postgresql://hppin_app:${DB_APP_PASSWORD}@${PG_FQDN}:5432/hppin_db?schema=public&sslmode=require"
DIRECT_URL="postgresql://hppin_admin:${DB_ADMIN_PASSWORD}@${PG_FQDN}:5432/hppin_db?schema=public&sslmode=require"

log "== 4/6 App Service HPPin (P1) — $WEBAPP_URL =="
ensure_webapp

# Build di Oryx memakai app settings -> NEXT_PUBLIC_* ter-inline dengan URL final
SETTINGS=(
  "DATABASE_URL=$DATABASE_URL" "DIRECT_URL=$DIRECT_URL" "JWT_SECRET=$JWT_SECRET"
  "NEXT_PUBLIC_APP_URL=$WEBAPP_URL" "NEXT_PUBLIC_APP_NAME=HPPin"
  "RESEND_FROM_EMAIL=$RESEND_FROM_EMAIL" "GEMINI_MODEL=$GEMINI_MODEL"
  "BILLING_WEBHOOK_SECRET=$BILLING_WEBHOOK_SECRET"
  "STORAGE_DIR=/home/storage" "TZ=Asia/Jakarta"
  "SCM_DO_BUILD_DURING_DEPLOYMENT=false" "HOSTNAME=0.0.0.0"
  "CRON_SECRET=$CRON_SECRET"
  "TELEGRAM_INGEST_SECRET=$TELEGRAM_INGEST_SECRET"
)
if [ -n "$RESEND_API_KEY" ]; then SETTINGS+=("RESEND_API_KEY=$RESEND_API_KEY"); fi
if [ -n "$GEMINI_API_KEY" ]; then SETTINGS+=("GEMINI_API_KEY=$GEMINI_API_KEY"); fi
if [ -n "$TELEGRAM_BOT_TOKEN" ]; then SETTINGS+=("TELEGRAM_BOT_TOKEN=$TELEGRAM_BOT_TOKEN"); fi
if [ -n "$TELEGRAM_CHAT_ID" ]; then SETTINGS+=("TELEGRAM_CHAT_ID=$TELEGRAM_CHAT_ID"); fi
if [ -n "$TELEGRAM_BOT_USERNAME" ]; then SETTINGS+=("TELEGRAM_BOT_USERNAME=$TELEGRAM_BOT_USERNAME"); fi

# Foto struk: R2 (Cloudflare) bila kredensial tersedia, jika tidak Azure Blob
if [ -n "$R2_ACCOUNT_ID" ] && [ -n "$R2_ACCESS_KEY_ID" ] && [ -n "$R2_SECRET_ACCESS_KEY" ]; then
  SETTINGS+=("R2_ACCOUNT_ID=$R2_ACCOUNT_ID" "R2_ACCESS_KEY_ID=$R2_ACCESS_KEY_ID" \
             "R2_SECRET_ACCESS_KEY=$R2_SECRET_ACCESS_KEY" \
             "R2_BUCKET_NAME=${R2_BUCKET_NAME:-hppin-receipts}")
  log "Penyimpanan foto struk: Cloudflare R2 (${R2_BUCKET_NAME:-hppin-receipts})"
else
  SETTINGS+=("AZURE_STORAGE_CONNECTION_STRING=$(az storage account show-connection-string -n "$STG_NAME" -g "$RG" --query connectionString -o tsv)" \
             "AZURE_STORAGE_CONTAINER=receipts")
  log "Penyimpanan foto struk: Azure Blob (receipts)"
fi

az webapp config appsettings set -g "$RG" -n "$WEBAPP_NAME" --settings "${SETTINGS[@]}" -o none
az webapp config set -g "$RG" -n "$WEBAPP_NAME" --startup-file "node server.js" -o none
# App settings/startup di atas memicu restart SCM; beri jeda sebelum deploy
# (Kalau tidak: "Deployment has been stopped due to SCM container restart")
sleep 30

# Dev deps hilang bila node_modules pernah di-prune -> install penuh
[ -d node_modules/typescript ] || npm ci

log "Init SQL + migrasi Prisma (dijalankan dari mesin ini terhadap Azure PG)..."
DATABASE_URL="$DATABASE_URL" DIRECT_URL="$DIRECT_URL" \
  npx prisma db execute --file docker/init-db.sql --url "$DIRECT_URL" \
  || die "init SQL gagal (cek firewall/SSL Postgres)"
# init-db.sql memakai password dev untuk role RLS; samakan dengan DATABASE_URL cloud
echo "ALTER ROLE hppin_app WITH PASSWORD '$DB_APP_PASSWORD';" \
  | DATABASE_URL="$DATABASE_URL" DIRECT_URL="$DIRECT_URL" \
    npx prisma db execute --stdin --url "$DIRECT_URL" \
  || die "sinkronisasi password role hppin_app gagal"
DATABASE_URL="$DATABASE_URL" DIRECT_URL="$DIRECT_URL" npx prisma migrate deploy \
  || die "prisma migrate deploy gagal"

if [ "$SEED" = 1 ]; then
  log "Seed data demo..."
  DATABASE_URL="$DATABASE_URL" DIRECT_URL="$DIRECT_URL" npx prisma db seed \
    || warn "seed gagal (lanjut tanpa data demo)"
fi

log "Build standalone + staging (prebuilt, tanpa build di server)..."
DATABASE_URL="$DATABASE_URL" NEXT_PUBLIC_APP_URL="$WEBAPP_URL" NEXT_PUBLIC_APP_NAME="HPPin" \
  npm run build > /tmp/p1-build.log 2>&1 || die "build lokal gagal — lihat /tmp/p1-build.log"
rm -rf /tmp/hppin-dist
cp -r .next/standalone /tmp/hppin-dist
mkdir -p /tmp/hppin-dist/.next
cp -r .next/static /tmp/hppin-dist/.next/static
cp -r public /tmp/hppin-dist/public
rm -f /tmp/hppin-app.zip
(cd /tmp/hppin-dist && zip -qr /tmp/hppin-app.zip .)
log "Ukuran paket: $(du -h /tmp/hppin-app.zip | cut -f1)"

az webapp deployment source config-zip -g "$RG" -n "$WEBAPP_NAME" --src /tmp/hppin-app.zip -o none \
  || warn "config-zip mengembalikan error (cek log deployment)"
for i in $(seq 1 60); do
  st="$(az webapp log deployment list -n "$WEBAPP_NAME" -g "$RG" \
    --query "[0].Complete" -o tsv 2>/dev/null || echo "")"
  [ "$st" = "True" ] && { log "Deployment selesai"; break; }
  sleep 10
done
[ "$st" = "True" ] || warn "Deployment belum melaporkan selesai — health check tetap dilakukan"

log "== 5/6 n8n (Web App for Containers di plan $PLAN_NAME) =="
ensure_n8n
log "n8n URL: $N8N_URL"

log "== 6/6 Health checks =="
wait_http "$WEBAPP_URL" "/masuk"
wait_http "$N8N_URL" "/healthz"

cat <<RINGKASAN

============================================================
  DEPLOY SELESAI
============================================================
  P1  (HPPin) : $WEBAPP_URL
  n8n         : $N8N_URL
  Postgres    : $PG_FQDN (flexible server, SSL wajib)
  Foto struk  : $STG_NAME.blob.core.windows.net/receipts (S3 Gateway)

  Langkah manual berikutnya:
  1. Buka n8n -> buat akun owner (setup pertama kali)
  2. Buat 2 bot Telegram di BotFather (test & prod) -> simpan token
     sbg credential Telegram di n8n (1 bot = 1 webhook, jangan dicampur)
  3. Isi RESEND_API_KEY di deploy/.env.production lalu re-run ./deploy/deploy.sh
  4. Workflow n8n: import deploy/n8n/daily-alert-digest.json -> HTTP Request ke
     $WEBAPP_URL/api/cron/alerts (lihat README)
============================================================
RINGKASAN
