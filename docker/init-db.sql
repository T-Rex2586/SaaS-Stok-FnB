-- Ekstensi untuk UUID dan pencarian fuzzy nama bahan di struk
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Role aplikasi non-superuser agar Row-Level Security (RLS) dipatuhi penuh
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'hppin_app') THEN
    CREATE ROLE hppin_app WITH LOGIN PASSWORD 'hppin_app_password' NOBYPASSRLS;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE hppin_db TO hppin_app;
GRANT USAGE ON SCHEMA public TO hppin_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hppin_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO hppin_app;

-- Schema terpisah untuk instance n8n (workflow alert & reorder) di cloud;
-- n8n terhubung sebagai admin, tabel n8n tak terpengaruh RLS public.
CREATE SCHEMA IF NOT EXISTS n8n;
