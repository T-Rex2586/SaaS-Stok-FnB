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
#   Container Apps Env (Express)  : n8n — image publik, TLS otomatis, auto-scale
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
ENV_NAME="cae-hppin"
APP_N8N="n8n"
PLAN_NAME="asp-hppin"
PLAN_SKU="${PLAN_SKU:-B1}"        # B1 = selalu-hangat (~$13/bln); F1 = gratis
                                  # (kuota F1 langganan ini 0 — dipakai app lain)
APP_LOCATION="${APP_LOCATION:-eastasia}"  # kuota App Service SE Asia = 0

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
TELEGRAM_BOT_TOKEN="${TELEGRAM_BOT_TOKEN:-}"
TELEGRAM_CHAT_ID="${TELEGRAM_CHAT_ID:-}"
PG_SERVER_NAME="${PG_SERVER_NAME:-}"

# Persist secret scheduler agar stabil antar deploy (dipakai workflow n8n)
if ! grep -q '^CRON_SECRET=' "$ENV_FILE"; then
  echo "CRON_SECRET=\"$CRON_SECRET\"" >> "$ENV_FILE"
fi
if ! grep -q '^TELEGRAM_BOT_TOKEN=' "$ENV_FILE"; then
  echo 'TELEGRAM_BOT_TOKEN=""' >> "$ENV_FILE"
  echo 'TELEGRAM_CHAT_ID=""' >> "$ENV_FILE"
fi

[ -n "$RESEND_API_KEY" ] || warn "RESEND_API_KEY kosong: email verifikasi pendaftaran TIDAK akan terkirim"
[ -n "$GEMINI_API_KEY" ] || warn "GEMINI_API_KEY kosong: OCR memakai fallback Tesseract.js"

# ---- Nama resource -----------------------------------------------------------
UNIQ="$(echo "$SUBSCRIPTION_ID" | tr -d '-' | cut -c1-10 | tr 'A-Z' 'a-z')"
STG_NAME="sthppin${UNIQ:0:10}"
WEBAPP_NAME="hppin-${UNIQ:0:8}"                  # harus unik global (.azurewebsites.net)
WEBAPP_URL="https://${WEBAPP_NAME}.azurewebsites.net"
PG_FQDN="${PG_SERVER_NAME:+${PG_SERVER_NAME}.postgres.database.azure.com}"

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

ensure_env() {
  az containerapp env show -g "$RG" -n "$ENV_NAME" -o none 2>/dev/null \
    || az containerapp env create -g "$RG" -n "$ENV_NAME" -l "$LOCATION" \
         --logs-destination none -o none
}

persist_pg_name() { # $1 = nama server
  if grep -q '^PG_SERVER_NAME=' "$ENV_FILE"; then
    sed -i "s|^PG_SERVER_NAME=.*|PG_SERVER_NAME=\"$1\"|" "$ENV_FILE"
  else
    echo "PG_SERVER_NAME=\"$1\"" >> "$ENV_FILE"
  fi
}

ensure_pg() {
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
  az appservice plan show -g "$RG" -n "$PLAN_NAME" -o none 2>/dev/null \
    || az appservice plan create -g "$RG" -n "$PLAN_NAME" -l "$APP_LOCATION" \
         --sku "$PLAN_SKU" --is-linux -o none
  webapp_exists \
    || az webapp create -g "$RG" -p "$PLAN_NAME" -n "$WEBAPP_NAME" \
         --runtime "NODE:22-lts" -o none
}

fqdn_of()  { az containerapp show -g "$RG" -n "$1" --query "properties.configuration.ingress.fqdn" -o tsv; }

create_placeholder() { # $1 = nama app container
  if az containerapp show -g "$RG" -n "$1" -o none 2>/dev/null; then return 0; fi
  log "Membuat app placeholder utk reservasi FQDN ($1)..."
  az containerapp create -g "$RG" -n "$1" \
    --environment "$ENV_ID" \
    --image "mcr.microsoft.com/azuredocs/containerapps-helloworld:latest" \
    --ingress external --target-port 80 \
    --cpu 0.25 --memory 0.5Gi -o none
}

recreate_app() { # $1 = nama app, sisanya diteruskan ke `az containerapp create`
  local name="$1"; shift
  if az containerapp show -g "$RG" -n "$name" -o none 2>/dev/null; then
    az containerapp delete -g "$RG" -n "$name" --yes -o none
  fi
  az containerapp create -g "$RG" -n "$name" "$@" -o none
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
  "R2_ACCOUNT_ID=$STG_NAME" "R2_ACCESS_KEY_ID=$STG_NAME"
  "R2_SECRET_ACCESS_KEY=$(az storage account keys list -n "$STG_NAME" -g "$RG" --query "[0].value" -o tsv)"
  "R2_ENDPOINT=https://$STG_NAME.blob.core.windows.net" "R2_BUCKET_NAME=receipts"
  "STORAGE_DIR=/home/storage" "TZ=Asia/Jakarta"
  "SCM_DO_BUILD_DURING_DEPLOYMENT=true"
  "CRON_SECRET=$CRON_SECRET"
)
if [ -n "$RESEND_API_KEY" ]; then SETTINGS+=("RESEND_API_KEY=$RESEND_API_KEY"); fi
if [ -n "$GEMINI_API_KEY" ]; then SETTINGS+=("GEMINI_API_KEY=$GEMINI_API_KEY"); fi
if [ -n "$TELEGRAM_BOT_TOKEN" ]; then SETTINGS+=("TELEGRAM_BOT_TOKEN=$TELEGRAM_BOT_TOKEN"); fi
if [ -n "$TELEGRAM_CHAT_ID" ]; then SETTINGS+=("TELEGRAM_CHAT_ID=$TELEGRAM_CHAT_ID"); fi

az webapp config appsettings set -g "$RG" -n "$WEBAPP_NAME" --settings "${SETTINGS[@]}" -o none
az webapp config set -g "$RG" -n "$WEBAPP_NAME" --startup-file "npm run start:azure" -o none

log "Mengemas & deploy source (Oryx build di server)..."
rm -f /tmp/hppin-app.zip
zip -qr /tmp/hppin-app.zip . \
  -x "node_modules/*" ".next/*" ".git/*" "storage/*" ".env*" "coverage/*" "*.log"
az webapp deploy -g "$RG" -n "$WEBAPP_NAME" --src-path /tmp/hppin-app.zip --type zip -o none

log "== 5/6 n8n (Container App) =="
ensure_env
ENV_ID="$(az containerapp env show -g "$RG" -n "$ENV_NAME" --query id -o tsv)"
create_placeholder "$APP_N8N"
N8N_FQDN="$(fqdn_of "$APP_N8N")"
log "n8n FQDN: https://$N8N_FQDN"

recreate_app "$APP_N8N" \
  --environment "$ENV_ID" \
  --image "n8nio/n8n:latest" \
  --ingress external --target-port 5678 --allow-insecure false \
  --cpu 0.5 --memory 1Gi \
  --secrets "n8n-encryption-key=$N8N_ENCRYPTION_KEY" "n8n-db-password=$DB_ADMIN_PASSWORD" \
  --env-vars \
    "WEBHOOK_URL=https://$N8N_FQDN/" "N8N_HOST=$N8N_FQDN" "N8N_PROTOCOL=https" \
    "N8N_ENCRYPTION_KEY=secretref:n8n-encryption-key" \
    "GENERIC_TIMEZONE=Asia/Jakarta" "TZ=Asia/Jakarta" \
    "DB_TYPE=postgresdb" "DB_POSTGRESDB_HOST=$PG_FQDN" "DB_POSTGRESDB_PORT=5432" \
    "DB_POSTGRESDB_DATABASE=hppin_db" "DB_POSTGRESDB_USER=hppin_admin" \
    "DB_POSTGRESDB_PASSWORD=secretref:n8n-db-password" \
    "DB_POSTGRESDB_SCHEMA=n8n" "DB_POSTGRESDB_SSL=true"

log "== 6/6 Health checks =="
wait_http "$WEBAPP_URL" "/masuk"
wait_http "https://$N8N_FQDN" "/healthz"

if [ "$SEED" = 1 ]; then
  log "Menjalankan prisma db seed lewat Kudu (App Service command API)..."
  CREDS="$(az webapp deployment list-publishing-credentials -g "$RG" -n "$WEBAPP_NAME" --query "{u:publishingUserName,p:publishingPassword}" -o tsv)"
  USER_="$(echo "$CREDS" | cut -f1)"; PASS_="$(echo "$CREDS" | cut -f2)"
  curl -fsS -u "$USER_:$PASS_" -H "Content-Type: application/json" \
    -X POST "https://${WEBAPP_NAME}.scm.azurewebsites.net/api/command" \
    -d '{"command":"npm run db:seed","dir":"site/wwwroot"}' >/dev/null \
    && log "seed dijalankan (lihat log Kudu)" || warn "seed gagal — jalankan manual via Kudu"
fi

cat <<RINGKASAN

============================================================
  DEPLOY SELESAI
============================================================
  P1  (HPPin) : $WEBAPP_URL
  n8n         : https://$N8N_FQDN
  Postgres    : $PG_FQDN (flexible server, SSL wajib)
  Foto struk  : $STG_NAME.blob.core.windows.net/receipts (S3 Gateway)

  Langkah manual berikutnya:
  1. Buka n8n -> buat akun owner (setup pertama kali)
  2. Buat 2 bot Telegram di BotFather (test & prod) -> simpan token
     sbg credential Telegram di n8n (1 bot = 1 webhook, jangan dicampur)
  3. Isi RESEND_API_KEY di deploy/.env.production lalu re-run ./deploy/deploy.sh
  4. Workflow n8n: cron harian -> HTTP Request ke
     $WEBAPP_URL/api/dashboard/summary -> alert Telegram
============================================================
RINGKASAN
