-- ============================================================================
-- HPPin Multi-Tenant Row-Level Security (RLS) Policies for PostgreSQL 16
-- ============================================================================

-- Pastikan ekstensi tersedia
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Pastikan role aplikasi non-superuser tersedia
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'hppin_app') THEN
    CREATE ROLE hppin_app WITH LOGIN PASSWORD 'hppin_app_password' NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO hppin_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hppin_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hppin_app;

-- Fungsi helper aman untuk membaca UUID tenant aktif dari session transaksi
CREATE OR REPLACE FUNCTION app_current_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '')::uuid;
$$;

GRANT EXECUTE ON FUNCTION app_current_tenant_id() TO hppin_app;

-- 1. Tabel induk: tenants (filter menggunakan kolom `id`)
ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "tenants";
CREATE POLICY tenant_isolation_policy ON "tenants"
  FOR ALL
  TO hppin_app
  USING (id = app_current_tenant_id())
  WITH CHECK (id = app_current_tenant_id());

-- 2. Seluruh tabel entitas usaha (filter menggunakan kolom `tenant_id`)
DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'outlets',
    'users',
    'suppliers',
    'ingredients',
    'ingredient_units',
    'ingredient_aliases',
    'receipts',
    'receipt_items',
    'price_history',
    'stock_movements',
    'menus',
    'recipes',
    'recipe_items',
    'overhead_costs',
    'price_recommendations',
    'menu_hpp_snapshots',
    'sales',
    'sale_items'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I;', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I FOR ALL TO hppin_app USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());',
      tbl
    );
  END LOOP;
END
$$;

-- Index trigram untuk fuzzy matching nama bahan & alias struk suplier
CREATE INDEX IF NOT EXISTS idx_ingredients_name_trgm
  ON "ingredients" USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_ingredient_aliases_raw_trgm
  ON "ingredient_aliases" USING gin (raw_name gin_trgm_ops);
