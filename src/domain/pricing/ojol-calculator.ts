import { roundToPsychologicalRupiah } from "./recommender";

export type DeliveryChannelCode = "GOFOOD" | "GRABFOOD" | "SHOPEEFOOD";

export type OjolPricingGoalMode =
  | "MATCH_DINE_IN_PROFIT"
  | "TARGET_NET_MARGIN";

export interface ChannelDefaultPreset {
  channel: DeliveryChannelCode;
  label: string;
  defaultCommissionPct: number;
  defaultTaxOnCommissionPct: number;
  defaultFixedFeeRp: number;
  defaultExtraPackagingRp: number;
  notes: string;
}

export const INDONESIAN_OJOL_PRESETS: Record<
  DeliveryChannelCode,
  ChannelDefaultPreset
> = {
  GOFOOD: {
    channel: "GOFOOD",
    label: "GoFood",
    defaultCommissionPct: 20,
    defaultTaxOnCommissionPct: 0,
    defaultFixedFeeRp: 1000,
    defaultExtraPackagingRp: 500,
    notes: "Skema umum komisi 20% + biaya jasa transaksi Rp1.000 per pesanan.",
  },
  GRABFOOD: {
    channel: "GRABFOOD",
    label: "GrabFood",
    defaultCommissionPct: 20,
    defaultTaxOnCommissionPct: 11,
    defaultFixedFeeRp: 0,
    defaultExtraPackagingRp: 500,
    notes: "Komisi standar 20% dengan opsi PPN jasa platform 11% atas komisi.",
  },
  SHOPEEFOOD: {
    channel: "SHOPEEFOOD",
    label: "ShopeeFood",
    defaultCommissionPct: 20,
    defaultTaxOnCommissionPct: 11,
    defaultFixedFeeRp: 0,
    defaultExtraPackagingRp: 500,
    notes: "Komisi standar 20% + PPN atas komisi serta ruang subsidi voucher toko.",
  },
};

export interface OjolChannelInput {
  channel: DeliveryChannelCode;
  baseHppRp: number;
  dineInPriceRp: number;
  targetNetMarginPct: number;
  goalMode: OjolPricingGoalMode;
  commissionPct: number; // mis. 20 untuk 20%
  taxOnCommissionPct?: number; // mis. 11 untuk PPN 11% dihitung dari nilai komisi
  fixedPlatformFeeRp?: number; // mis. Rp1.000 per porsi/pesanan
  extraPackagingRp?: number; // kemasan ekstra khusus pesan-antar
  merchantPromoPct?: number; // diskon % ditanggung warung
  merchantPromoFixedRp?: number; // potongan voucher Rp ditanggung warung
  activeListedPriceRp?: number | null; // harga tayang aktual di aplikasi ojol saat ini
}

export interface ListedPricePayoutBreakdown {
  listedPriceRp: number;
  merchantPromoDiscountRp: number;
  platformCommissionRp: number;
  fixedPlatformFeeRp: number;
  totalPlatformDeductionRp: number;
  netPayoutToMerchantRp: number;
  effectiveChannelHppRp: number;
  netProfitRp: number;
  netMarginOnPayoutPct: number;
  netMarginOnListedPct: number;
}

export interface OjolChannelResult {
  channel: DeliveryChannelCode;
  goalMode: OjolPricingGoalMode;
  effectiveCommissionRatePct: number;
  effectiveChannelHppRp: number;
  dineInProfitRp: number;
  targetNetPayoutRp: number;
  breakEvenListedPriceRp: number;
  rawRecommendedListedPriceRp: number;
  psychologicalListedPriceRp: number;
  markupVsDineInRp: number;
  markupVsDineInPct: number;
  recommendedBreakdown: ListedPricePayoutBreakdown;
  activeBreakdown: ListedPricePayoutBreakdown | null;
  isChannelMarginAlert: boolean;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function evaluateOjolListedPrice(params: {
  listedPriceRp: number;
  effectiveChannelHppRp: number;
  effectiveCommissionFraction: number;
  promoFraction: number;
  merchantPromoFixedRp: number;
  fixedPlatformFeeRp: number;
}): ListedPricePayoutBreakdown {
  const listed = Math.max(0, Math.round(params.listedPriceRp));
  const promoDiscount =
    Math.round(listed * params.promoFraction) + params.merchantPromoFixedRp;
  const discountedBase = Math.max(0, listed - promoDiscount);

  // Komisi dihitung konservatif dari harga tayang bruto agar margin warung aman.
  void discountedBase;
  const commissionRp = Math.round(listed * params.effectiveCommissionFraction);
  const totalDeduction =
    promoDiscount + commissionRp + params.fixedPlatformFeeRp;
  const netPayout = listed - totalDeduction;
  const netProfit = netPayout - params.effectiveChannelHppRp;

  const netMarginOnPayoutPct =
    netPayout > 0 ? Number(((netProfit / netPayout) * 100).toFixed(2)) : 0;
  const netMarginOnListedPct =
    listed > 0 ? Number(((netProfit / listed) * 100).toFixed(2)) : 0;

  return {
    listedPriceRp: listed,
    merchantPromoDiscountRp: promoDiscount,
    platformCommissionRp: commissionRp,
    fixedPlatformFeeRp: params.fixedPlatformFeeRp,
    totalPlatformDeductionRp: totalDeduction,
    netPayoutToMerchantRp: netPayout,
    effectiveChannelHppRp: params.effectiveChannelHppRp,
    netProfitRp: netProfit,
    netMarginOnPayoutPct,
    netMarginOnListedPct,
  };
}

export function calculateOjolChannelPricing(
  input: OjolChannelInput
): OjolChannelResult {
  const baseHpp = Math.max(0, Math.round(input.baseHppRp));
  const dineInPrice = Math.max(0, Math.round(input.dineInPriceRp));
  const extraPack = Math.max(0, Math.round(input.extraPackagingRp ?? 0));
  const fixedFee = Math.max(0, Math.round(input.fixedPlatformFeeRp ?? 0));
  const promoFixed = Math.max(0, Math.round(input.merchantPromoFixedRp ?? 0));

  const commissionPct = clamp(input.commissionPct, 0, 60);
  const taxOnCommPct = clamp(input.taxOnCommissionPct ?? 0, 0, 30);
  const promoPct = clamp(input.merchantPromoPct ?? 0, 0, 60);
  const targetMarginPct = clamp(input.targetNetMarginPct, 1, 90);

  const effectiveCommissionRatePct = Number(
    (commissionPct * (1 + taxOnCommPct / 100)).toFixed(2)
  );
  const effectiveCommissionFraction = effectiveCommissionRatePct / 100;
  const promoFraction = promoPct / 100;

  // Maksimum total potongan proporsional dibatasi 85% agar pembagi tetap positif.
  const keepFraction = Math.max(
    0.15,
    1 - effectiveCommissionFraction - promoFraction
  );

  const effectiveChannelHppRp = baseHpp + extraPack;
  const dineInProfitRp = Math.max(0, dineInPrice - baseHpp);

  const targetNetPayoutRp =
    input.goalMode === "MATCH_DINE_IN_PROFIT"
      ? effectiveChannelHppRp + dineInProfitRp
      : Math.ceil(effectiveChannelHppRp / (1 - targetMarginPct / 100));

  const breakEvenListedPriceRp = Math.ceil(
    (effectiveChannelHppRp + fixedFee + promoFixed) / keepFraction
  );

  const rawRecommendedListedPriceRp = Math.ceil(
    (targetNetPayoutRp + fixedFee + promoFixed) / keepFraction
  );

  let psychologicalListedPriceRp = roundToPsychologicalRupiah(
    rawRecommendedListedPriceRp,
    breakEvenListedPriceRp
  );
  if (psychologicalListedPriceRp < breakEvenListedPriceRp) {
    psychologicalListedPriceRp = roundToPsychologicalRupiah(
      breakEvenListedPriceRp + 500,
      breakEvenListedPriceRp
    );
  }

  const recommendedBreakdown = evaluateOjolListedPrice({
    listedPriceRp: psychologicalListedPriceRp,
    effectiveChannelHppRp,
    effectiveCommissionFraction,
    promoFraction,
    merchantPromoFixedRp: promoFixed,
    fixedPlatformFeeRp: fixedFee,
  });

  const activeListed =
    input.activeListedPriceRp && input.activeListedPriceRp > 0
      ? Math.round(input.activeListedPriceRp)
      : null;

  const activeBreakdown =
    activeListed !== null
      ? evaluateOjolListedPrice({
          listedPriceRp: activeListed,
          effectiveChannelHppRp,
          effectiveCommissionFraction,
          promoFraction,
          merchantPromoFixedRp: promoFixed,
          fixedPlatformFeeRp: fixedFee,
        })
      : null;

  const isChannelMarginAlert =
    activeBreakdown !== null
      ? input.goalMode === "MATCH_DINE_IN_PROFIT"
        ? activeBreakdown.netProfitRp < dineInProfitRp - 250
        : activeBreakdown.netMarginOnPayoutPct < targetMarginPct
      : false;

  const markupVsDineInRp = psychologicalListedPriceRp - dineInPrice;
  const markupVsDineInPct =
    dineInPrice > 0
      ? Number(((markupVsDineInRp / dineInPrice) * 100).toFixed(1))
      : 0;

  return {
    channel: input.channel,
    goalMode: input.goalMode,
    effectiveCommissionRatePct,
    effectiveChannelHppRp,
    dineInProfitRp,
    targetNetPayoutRp,
    breakEvenListedPriceRp,
    rawRecommendedListedPriceRp,
    psychologicalListedPriceRp,
    markupVsDineInRp,
    markupVsDineInPct,
    recommendedBreakdown,
    activeBreakdown,
    isChannelMarginAlert,
  };
}
