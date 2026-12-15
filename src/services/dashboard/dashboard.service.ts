import { calculatePriceRecommendation } from "@/domain/pricing/recommender";
import {
  buildReorderMessage,
  buildWaMeLink,
  suggestReorderQty,
} from "@/domain/alerts/reorder";
import { withTenantRLS } from "@/lib/db/rls";

export async function getDashboardAnalytics(tenantId: string, days: 30 | 90 = 30) {
  const sinceDate = new Date();
  sinceDate.setDate(sinceDate.getDate() - days);

  return withTenantRLS(tenantId, async (tx) => {
    const [
      menus,
      ingredients,
      priceHistories,
      hppSnapshots,
      draftReceiptsCount,
      ojolAlertsRaw,
    ] = await Promise.all([
      tx.menu.findMany({
        where: { isActive: true },
        include: {
          recommendations: {
            orderBy: { generatedAt: "desc" },
            take: 1,
          },
        },
        orderBy: { currentMarginPct: "desc" },
      }),
      tx.ingredient.findMany({
        orderBy: { name: "asc" },
      }),
      tx.priceHistory.findMany({
        where: { recordedAt: { gte: sinceDate } },
        include: { ingredient: true, supplier: true },
        orderBy: { recordedAt: "asc" },
      }),
      tx.menuHppSnapshot.findMany({
        where: { recordedDate: { gte: sinceDate } },
        include: { menu: { select: { id: true, name: true } } },
        orderBy: { recordedDate: "asc" },
      }),
      tx.receipt.count({ where: { status: "DRAFT_REVIEW" } }),
      tx.menuChannelPrice.findMany({
        where: { isActive: true, isChannelMarginAlert: true },
        include: {
          menu: {
            select: {
              id: true,
              name: true,
              currentSellingPrice: true,
              cachedHpp: true,
            },
          },
        },
        orderBy: { netProfitRp: "asc" },
      }),
    ]);

    const serializedMenus = menus.map((m) => {
      const latestRec = m.recommendations[0];
      const fallbackRec = calculatePriceRecommendation({
        hppPerPortion: m.cachedHpp,
        currentSellingPrice: m.currentSellingPrice,
        targetMarginPct: Number(m.targetMarginPct),
        competitorPrice: latestRec?.competitorPrice ?? null,
      });

      return {
        id: m.id,
        name: m.name,
        category: m.category,
        currentSellingPrice: m.currentSellingPrice,
        cachedHpp: m.cachedHpp,
        currentMarginPct: Number(m.currentMarginPct),
        targetMarginPct: Number(m.targetMarginPct),
        isMarginAlert: m.isMarginAlert,
        recommendedPrice:
          latestRec?.psychologicalPrice ?? fallbackRec.psychologicalPrice,
        explanation: latestRec?.explanation ?? null,
      };
    });

    const highestMarginMenu = serializedMenus[0] ?? null;
    const lowestMarginMenu =
      serializedMenus.length > 0
        ? serializedMenus[serializedMenus.length - 1]
        : null;

    const marginAlertMenus = serializedMenus.filter((m) => m.isMarginAlert);

    // Pembelian terakhir per bahan (untuk draft reorder ke suplier)
    const latestPurchaseByIngredient = new Map<
      string,
      (typeof priceHistories)[number]
    >();
    for (const ph of priceHistories) {
      const prev = latestPurchaseByIngredient.get(ph.ingredientId);
      if (!prev || ph.recordedAt > prev.recordedAt) {
        latestPurchaseByIngredient.set(ph.ingredientId, ph);
      }
    }

    const lowStockIngredients = ingredients
      .filter((i) => Number(i.currentStock) <= Number(i.minStock))
      .map((i) => {
        const latest = latestPurchaseByIngredient.get(i.id) ?? null;
        const currentStock = Number(i.currentStock);
        const minStock = Number(i.minStock);
        const suggestedQty = suggestReorderQty(currentStock, minStock);
        const reorderMessage = buildReorderMessage({
          ingredientName: i.name,
          suggestedQty,
          baseUnit: i.baseUnit,
          supplierName: latest?.supplier?.name ?? null,
          lastPurchaseUnitPrice: latest?.purchaseUnitPrice ?? null,
          lastPurchaseUnit: latest?.purchaseUnit ?? null,
        });
        return {
          id: i.id,
          name: i.name,
          baseUnit: i.baseUnit,
          currentStock,
          minStock,
          suggestedQty,
          supplierName: latest?.supplier?.name ?? null,
          supplierPhone: latest?.supplier?.phone ?? null,
          lastPurchaseUnitPrice: latest?.purchaseUnitPrice ?? null,
          lastPurchaseUnit: latest?.purchaseUnit ?? null,
          reorderMessage,
          waMeLink: buildWaMeLink(latest?.supplier?.phone, reorderMessage),
        };
      });

    // Hitung bahan dengan persentase kenaikan harga terbesar selama periode 30/90 hari
    const groupedHistory = new Map<
      string,
      {
        ingredientId: string;
        ingredientName: string;
        baseUnit: string;
        firstMilli: number;
        lastMilli: number;
        firstDate: Date;
        lastDate: Date;
      }
    >();

    for (const ph of priceHistories) {
      const milli = Number(ph.costPerBaseMilli);
      const existing = groupedHistory.get(ph.ingredientId);
      if (!existing) {
        groupedHistory.set(ph.ingredientId, {
          ingredientId: ph.ingredientId,
          ingredientName: ph.ingredient.name,
          baseUnit: ph.ingredient.baseUnit,
          firstMilli: milli,
          lastMilli: milli,
          firstDate: ph.recordedAt,
          lastDate: ph.recordedAt,
        });
      } else {
        existing.lastMilli = milli;
        existing.lastDate = ph.recordedAt;
      }
    }

    const topPriceIncreases = Array.from(groupedHistory.values())
      .map((entry) => {
        const changePct =
          entry.firstMilli > 0
            ? Number(
                (
                  ((entry.lastMilli - entry.firstMilli) / entry.firstMilli) *
                  100
                ).toFixed(1)
              )
            : 0;
        const multiplier = entry.baseUnit === "pcs" ? 1 : 1000;
        const displayUnit =
          entry.baseUnit === "g"
            ? "kg"
            : entry.baseUnit === "ml"
              ? "liter"
              : "pcs";

        return {
          ingredientId: entry.ingredientId,
          ingredientName: entry.ingredientName,
          displayUnit,
          oldPricePerDisplayUnit: Math.round((entry.firstMilli * multiplier) / 1000),
          newPricePerDisplayUnit: Math.round((entry.lastMilli * multiplier) / 1000),
          changePct,
        };
      })
      .filter((x) => x.changePct !== 0)
      .sort((a, b) => b.changePct - a.changePct)
      .slice(0, 5);

    // Format tren HPP per tanggal untuk grafik garis
    const hppTrendSeries = hppSnapshots.map((snap) => ({
      date: snap.recordedDate.toISOString().slice(0, 10),
      menuId: snap.menuId,
      menuName: snap.menu.name,
      hppAmount: snap.hppAmount,
    }));

    const avgMarginPct =
      serializedMenus.length > 0
        ? Number(
            (
              serializedMenus.reduce((s, m) => s + m.currentMarginPct, 0) /
              serializedMenus.length
            ).toFixed(1)
          )
        : 0;

    const ojolChannelAlerts = ojolAlertsRaw.map((row) => ({
      id: row.id,
      menuId: row.menuId,
      menuName: row.menu.name,
      channel: row.channel,
      activeListedPriceRp: row.activeListedPriceRp,
      recommendedPriceRp: row.recommendedPriceRp,
      netPayoutRp: row.netPayoutRp,
      netProfitRp: row.netProfitRp,
      dineInProfitRp: Math.max(0, row.menu.currentSellingPrice - row.menu.cachedHpp),
    }));

    return {
      periodDays: days,
      kpis: {
        totalActiveMenus: serializedMenus.length,
        avgMarginPct,
        marginAlertCount: marginAlertMenus.length,
        ojolAlertCount: ojolChannelAlerts.length,
        lowStockCount: lowStockIngredients.length,
        draftReceiptsCount,
      },
      highestMarginMenu,
      lowestMarginMenu,
      marginAlertMenus,
      ojolChannelAlerts,
      lowStockIngredients,
      topPriceIncreases,
      allMenusRanking: serializedMenus,
      hppTrendSeries,
    };
  });
}
