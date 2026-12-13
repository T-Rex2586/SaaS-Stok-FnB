CREATE TYPE "DeliveryChannel" AS ENUM ('GOFOOD', 'GRABFOOD', 'SHOPEEFOOD');
CREATE TYPE "OjolGoalMode" AS ENUM ('MATCH_DINE_IN_PROFIT', 'TARGET_NET_MARGIN');

CREATE TABLE "menu_channel_prices" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "menu_id" UUID NOT NULL,
  "channel" "DeliveryChannel" NOT NULL,
  "goal_mode" "OjolGoalMode" NOT NULL DEFAULT 'MATCH_DINE_IN_PROFIT',
  "commission_pct" DECIMAL(5,2) NOT NULL DEFAULT 20,
  "tax_on_commission_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "fixed_platform_fee_rp" INTEGER NOT NULL DEFAULT 0,
  "extra_packaging_rp" INTEGER NOT NULL DEFAULT 0,
  "merchant_promo_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "merchant_promo_fixed_rp" INTEGER NOT NULL DEFAULT 0,
  "active_listed_price_rp" INTEGER,
  "recommended_price_rp" INTEGER NOT NULL DEFAULT 0,
  "net_payout_rp" INTEGER NOT NULL DEFAULT 0,
  "net_profit_rp" INTEGER NOT NULL DEFAULT 0,
  "is_channel_margin_alert" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "menu_channel_prices_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "menu_channel_prices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "menu_channel_prices_menu_id_fkey" FOREIGN KEY ("menu_id") REFERENCES "menus"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "menu_channel_prices_menu_id_channel_key" ON "menu_channel_prices"("menu_id", "channel");
CREATE INDEX "menu_channel_prices_tenant_id_is_channel_margin_alert_idx" ON "menu_channel_prices"("tenant_id", "is_channel_margin_alert");

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "menu_channel_prices" TO hppin_app;

ALTER TABLE "menu_channel_prices" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "menu_channel_prices";
CREATE POLICY tenant_isolation_policy ON "menu_channel_prices"
  FOR ALL
  TO hppin_app
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());
