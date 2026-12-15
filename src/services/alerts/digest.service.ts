import { buildDigestText } from "@/domain/alerts/reorder";
import { getDashboardAnalytics } from "@/services/dashboard/dashboard.service";

/**
 * Digest alert siap-kirim (dashboard / Telegram / n8n): stok menipis +
 * draft reorder (wa.me), kenaikan harga bahan, dan margin di bawah target.
 * Dihitung on-the-fly dari data yang sama dengan dashboard — tanpa tabel baru.
 */
export async function getAlertDigest(tenantId: string) {
  const d = await getDashboardAnalytics(tenantId, 30);

  return {
    generatedAt: new Date().toISOString(),
    counts: {
      lowStock: d.lowStockIngredients.length,
      priceRises: d.topPriceIncreases.filter((p) => p.changePct > 0).length,
      marginBreaches: d.marginAlertMenus.length,
    },
    lowStock: d.lowStockIngredients,
    priceRises: d.topPriceIncreases,
    marginBreaches: d.marginAlertMenus,
    summaryText: buildDigestText({
      lowStock: d.lowStockIngredients,
      priceRises: d.topPriceIncreases,
      marginBreaches: d.marginAlertMenus,
    }),
  };
}