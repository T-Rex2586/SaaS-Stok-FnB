import { Prisma } from "@prisma/client";
import { calculateMenuHpp, MenuHppResult } from "@/domain/hpp/calculator";
import { calculateOjolChannelPricing } from "@/domain/pricing/ojol-calculator";
import { calculatePriceRecommendation } from "@/domain/pricing/recommender";
import { buildFallbackPricingExplanation } from "@/services/pricing/pricing-advisor.service";

export interface MenuHppChangeSummary {
  menuId: string;
  menuName: string;
  previousHpp: number;
  newHpp: number;
  hppDelta: number;
  sellingPrice: number;
  currentMarginPct: number;
  targetMarginPct: number;
  isMarginAlert: boolean;
  breakdown: MenuHppResult;
}

function getTodayDateOnlyWib(): Date {
  const iso = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return new Date(`${iso}T00:00:00.000Z`);
}

/**
 * Menghitung ulang HPP satu menu di dalam transaksi aktif, memperbarui kolom cache menu,
 * serta menyimpan snapshot harian untuk grafik tren HPP 30/90 hari.
 */
export async function recalculateMenuHppInTx(
  tx: Prisma.TransactionClient,
  tenantId: string,
  menuId: string
): Promise<MenuHppChangeSummary | null> {
  const [tenant, menu, globalOverheads] = await Promise.all([
    tx.tenant.findUnique({ where: { id: tenantId } }),
    tx.menu.findUnique({
      where: { id: menuId },
      include: {
        recipe: {
          include: {
            items: {
              include: { ingredient: true },
            },
          },
        },
        overheadCosts: {
          where: { isActive: true },
        },
        channelPrices: {
          where: { isActive: true },
        },
      },
    }),
    tx.overheadCost.findMany({
      where: { tenantId, menuId: null, isActive: true },
    }),
  ]);

  if (!tenant || !menu) return null;

  const costingMethod =
    menu.recipe?.costingMethodOverride ?? tenant.defaultCostingMethod;

  const allOverheads = [...globalOverheads, ...menu.overheadCosts];

  const calc = calculateMenuHpp({
    portionYield: menu.recipe?.portionYield ?? 1,
    costingMethod,
    sellingPrice: menu.currentSellingPrice,
    targetMarginPct: Number(menu.targetMarginPct),
    items: (menu.recipe?.items ?? []).map((ri) => ({
      ingredientId: ri.ingredientId,
      ingredientName: ri.ingredient.name,
      baseUnit: ri.ingredient.baseUnit,
      qtyNeeded: Number(ri.qtyNeeded),
      yieldPct: Number(ri.yieldPct),
      avgCostMilli: ri.ingredient.avgCostMilli,
      lastCostMilli: ri.ingredient.lastCostMilli,
    })),
    overheads: allOverheads.map((ov) => ({
      id: ov.id,
      name: ov.name,
      amountPerPortion: ov.amountPerPortion,
    })),
  });

  await tx.menu.update({
    where: { id: menu.id },
    data: {
      cachedHpp: calc.totalHppPerPortion,
      currentMarginPct: calc.currentMarginPct,
      isMarginAlert: calc.isMarginAlert,
    },
  });

  const todayDate = getTodayDateOnlyWib();
  await tx.menuHppSnapshot.upsert({
    where: {
      menuId_recordedDate: {
        menuId: menu.id,
        recordedDate: todayDate,
      },
    },
    update: {
      hppAmount: calc.totalHppPerPortion,
    },
    create: {
      tenantId,
      menuId: menu.id,
      hppAmount: calc.totalHppPerPortion,
      recordedDate: todayDate,
    },
  });

  // Perbarui rekomendasi harga otomatis bila HPP berubah dari nilai sebelumnya
  if (calc.totalHppPerPortion !== menu.cachedHpp) {
    const latestRec = await tx.priceRecommendation.findFirst({
      where: { menuId: menu.id },
      orderBy: { generatedAt: "desc" },
    });

    const autoRec = calculatePriceRecommendation({
      hppPerPortion: calc.totalHppPerPortion,
      currentSellingPrice: menu.currentSellingPrice,
      targetMarginPct: Number(menu.targetMarginPct),
      competitorPrice: latestRec?.competitorPrice ?? null,
      fixedMonthlyCost: latestRec?.fixedMonthlyCost ?? null,
    });

    await tx.priceRecommendation.create({
      data: {
        tenantId,
        menuId: menu.id,
        hppSnapshot: calc.totalHppPerPortion,
        targetMarginPct: autoRec.targetMarginPct,
        competitorPrice: autoRec.competitorPrice,
        rawRecommendedPrice: autoRec.rawRecommendedPrice,
        psychologicalPrice: autoRec.psychologicalPrice,
        actualMarginPct: autoRec.actualMarginPct,
        breakEvenPrice: autoRec.breakEvenPrice,
        fixedMonthlyCost: autoRec.fixedMonthlyCost,
        breakEvenMonthlyPortions: autoRec.breakEvenMonthlyPortions,
        explanation: buildFallbackPricingExplanation(menu.name, autoRec),
      },
    });
  }

  for (const ch of menu.channelPrices) {
    const evalCh = calculateOjolChannelPricing({
      channel: ch.channel,
      baseHppRp: calc.totalHppPerPortion,
      dineInPriceRp: menu.currentSellingPrice,
      targetNetMarginPct: Number(menu.targetMarginPct),
      goalMode: ch.goalMode,
      commissionPct: Number(ch.commissionPct),
      taxOnCommissionPct: Number(ch.taxOnCommissionPct),
      fixedPlatformFeeRp: ch.fixedPlatformFeeRp,
      extraPackagingRp: ch.extraPackagingRp,
      merchantPromoPct: Number(ch.merchantPromoPct),
      merchantPromoFixedRp: ch.merchantPromoFixedRp,
      activeListedPriceRp: ch.activeListedPriceRp,
    });

    const basisBreakdown = evalCh.activeBreakdown ?? evalCh.recommendedBreakdown;
    await tx.menuChannelPrice.update({
      where: { id: ch.id },
      data: {
        recommendedPriceRp: evalCh.psychologicalListedPriceRp,
        netPayoutRp: basisBreakdown.netPayoutToMerchantRp,
        netProfitRp: basisBreakdown.netProfitRp,
        isChannelMarginAlert: evalCh.isChannelMarginAlert,
      },
    });
  }

  return {
    menuId: menu.id,
    menuName: menu.name,
    previousHpp: menu.cachedHpp,
    newHpp: calc.totalHppPerPortion,
    hppDelta: calc.totalHppPerPortion - menu.cachedHpp,
    sellingPrice: menu.currentSellingPrice,
    currentMarginPct: calc.currentMarginPct,
    targetMarginPct: Number(menu.targetMarginPct),
    isMarginAlert: calc.isMarginAlert,
    breakdown: calc,
  };
}

/**
 * Mencari dan menghitung ulang seluruh menu yang resepnya memakai salah satu dari `ingredientIds`.
 */
export async function recalculateAffectedMenusInTx(
  tx: Prisma.TransactionClient,
  tenantId: string,
  ingredientIds: string[]
): Promise<MenuHppChangeSummary[]> {
  const uniqueIds = Array.from(new Set(ingredientIds.filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  const affectedRecipes = await tx.recipe.findMany({
    where: {
      tenantId,
      items: {
        some: {
          ingredientId: { in: uniqueIds },
        },
      },
    },
    select: { menuId: true },
  });

  const results: MenuHppChangeSummary[] = [];
  for (const rec of affectedRecipes) {
    const summary = await recalculateMenuHppInTx(tx, tenantId, rec.menuId);
    if (summary) results.push(summary);
  }
  return results;
}
