import { calculateMenuHpp, MenuHppInput } from "../hpp/calculator";

export type CompetitorPosition =
  | "BELOW_COMPETITOR"
  | "MATCH_COMPETITOR"
  | "ABOVE_COMPETITOR"
  | null;

export interface PriceTierOption {
  label: string;
  price: number;
  marginPct: number;
  profitPerPortion: number;
}

export interface PriceRecommendationInput {
  hppPerPortion: number; // Rupiah integer
  currentSellingPrice: number; // Rupiah integer
  targetMarginPct: number; // Misal 40 untuk 40%
  competitorPrice?: number | null; // Rupiah integer opsional
  fixedMonthlyCost?: number | null; // Biaya tetap bulanan opsional (sewa, listrik tetap, gaji tetap)
}

export interface PriceRecommendationResult {
  hppPerPortion: number;
  currentSellingPrice: number;
  currentMarginPct: number;
  targetMarginPct: number;
  rawRecommendedPrice: number;
  psychologicalPrice: number;
  actualMarginPct: number;
  profitPerPortion: number;
  breakEvenPrice: number;
  fixedMonthlyCost: number | null;
  breakEvenMonthlyPortions: number | null;
  breakEvenDailyPortions: number | null;
  competitorPrice: number | null;
  competitorDiffRp: number | null;
  competitorPosition: CompetitorPosition;
  tierOptions: PriceTierOption[];
}

/**
 * Membulatkan harga mentah ke titik harga psikologis yang lazim bagi UMKM F&B Indonesia
 * agar mudah kembalian tunai dan menarik di mata konsumen (misal Rp5.000, Rp15.000, Rp17.500, Rp18.000).
 *
 * Aturan tangga psikologis:
 * - <= Rp10.000: kelipatan Rp500 ke atas (Rp4.500, Rp5.000, Rp5.500)
 * - Rp10.001 - Rp50.000: titik psikologis populer dalam tiap blok Rp10.000:
 *   [0, 1.000, 2.000, 2.500, 3.000, 4.000, 5.000, 6.000, 7.000, 7.500, 8.000, 9.000, 10.000]
 *   Jika harga mentah hanya lewat tipis (<= Rp150) di atas titik bulat (misal Rp18.040),
 *   gunakan titik bulat tersebut (Rp18.000) selama masih menguntungkan di atas HPP.
 * - > Rp50.000: kelipatan Rp2.500 ke atas (Rp52.500, Rp55.000, Rp57.500)
 */
export function roundToPsychologicalRupiah(
  rawPrice: number,
  minFloorPrice = 0
): number {
  const cleanRaw = Math.max(Math.round(rawPrice), Math.round(minFloorPrice));
  if (cleanRaw <= 0) return 0;

  if (cleanRaw <= 10_000) {
    const remainder = cleanRaw % 500;
    if (remainder === 0) return cleanRaw;
    if (remainder <= 75 && cleanRaw - remainder > minFloorPrice) {
      return cleanRaw - remainder;
    }
    return cleanRaw + (500 - remainder);
  }

  if (cleanRaw <= 50_000) {
    const baseTenK = Math.floor(cleanRaw / 10_000) * 10_000;
    const offset = cleanRaw - baseTenK;
    const steps = [
      0, 1000, 2000, 2500, 3000, 4000, 5000, 6000, 7000, 7500, 8000, 9000, 10000,
    ];

    for (const step of steps) {
      const candidate = baseTenK + step;
      // Jika hanya lewat tipis <= Rp150 dari angka psikologis (contoh Rp18.040 -> Rp18.000)
      if (cleanRaw >= candidate && cleanRaw - candidate <= 150 && candidate > minFloorPrice) {
        return candidate;
      }
      if (candidate >= cleanRaw) {
        return candidate;
      }
    }
  }

  // Di atas Rp50.000 -> kelipatan Rp2.500
  const step = 2500;
  const rem = cleanRaw % step;
  if (rem === 0) return cleanRaw;
  if (rem <= 200 && cleanRaw - rem > minFloorPrice) {
    return cleanRaw - rem;
  }
  return cleanRaw + (step - rem);
}

function calcMarginPct(sellingPrice: number, hpp: number): number {
  if (sellingPrice <= 0) return 0;
  return Number((((sellingPrice - hpp) / sellingPrice) * 100).toFixed(2));
}

/**
 * Menghitung rekomendasi harga jual, pembulatan psikologis, titik impas (break-even),
 * dan posisi terhadap harga kompetitor.
 */
export function calculatePriceRecommendation(
  input: PriceRecommendationInput
): PriceRecommendationResult {
  const hpp = Math.max(0, Math.round(input.hppPerPortion));
  const currentPrice = Math.max(0, Math.round(input.currentSellingPrice));
  const safeTargetMargin = Math.max(0, Math.min(92, input.targetMarginPct));

  const currentMarginPct = calcMarginPct(currentPrice, hpp);

  const marginDivisor = 1 - safeTargetMargin / 100;
  const rawRecommendedPrice =
    hpp > 0 ? Math.ceil(hpp / marginDivisor) : currentPrice;

  const psychologicalPrice = roundToPsychologicalRupiah(rawRecommendedPrice, hpp);
  const actualMarginPct = calcMarginPct(psychologicalPrice, hpp);
  const profitPerPortion = psychologicalPrice - hpp;
  const breakEvenPrice = hpp;

  const fixedMonthlyCost =
    input.fixedMonthlyCost && input.fixedMonthlyCost > 0
      ? Math.round(input.fixedMonthlyCost)
      : null;

  const breakEvenMonthlyPortions =
    fixedMonthlyCost && profitPerPortion > 0
      ? Math.ceil(fixedMonthlyCost / profitPerPortion)
      : null;

  const breakEvenDailyPortions =
    breakEvenMonthlyPortions !== null
      ? Math.ceil(breakEvenMonthlyPortions / 30)
      : null;

  const competitorPrice =
    input.competitorPrice && input.competitorPrice > 0
      ? Math.round(input.competitorPrice)
      : null;

  let competitorDiffRp: number | null = null;
  let competitorPosition: CompetitorPosition = null;

  if (competitorPrice !== null) {
    competitorDiffRp = psychologicalPrice - competitorPrice;
    if (Math.abs(competitorDiffRp) <= 500) {
      competitorPosition = "MATCH_COMPETITOR";
    } else if (competitorDiffRp < 0) {
      competitorPosition = "BELOW_COMPETITOR";
    } else {
      competitorPosition = "ABOVE_COMPETITOR";
    }
  }

  // Susun 3 opsi harga (Kompetitif, Target Utama, Buffer Aman Fluktuasi)
  const lowerStep = roundToPsychologicalRupiah(
    Math.max(hpp + 500, rawRecommendedPrice - 1000),
    hpp
  );
  const upperStep = roundToPsychologicalRupiah(psychologicalPrice + 1000, hpp);

  const uniquePrices = Array.from(
    new Set([lowerStep, psychologicalPrice, upperStep])
  ).sort((a, b) => a - b);

  const tierLabels = ["Kompetitif / Hemat", "Rekomendasi Ideal", "Aman Fluktuasi Bahan"];
  const tierOptions: PriceTierOption[] = uniquePrices.map((p, idx) => ({
    label: tierLabels[idx] ?? `Opsi Rp${p}`,
    price: p,
    marginPct: calcMarginPct(p, hpp),
    profitPerPortion: p - hpp,
  }));

  return {
    hppPerPortion: hpp,
    currentSellingPrice: currentPrice,
    currentMarginPct,
    targetMarginPct: safeTargetMargin,
    rawRecommendedPrice,
    psychologicalPrice,
    actualMarginPct,
    profitPerPortion,
    breakEvenPrice,
    fixedMonthlyCost,
    breakEvenMonthlyPortions,
    breakEvenDailyPortions,
    competitorPrice,
    competitorDiffRp,
    competitorPosition,
    tierOptions,
  };
}

export interface IngredientPriceShock {
  ingredientId: string;
  changePct: number; // Misal +25 berarti naik 25%, -10 berarti turun 10%
}

export interface PriceSimulationInput {
  menuHppInput: MenuHppInput;
  shocks: IngredientPriceShock[];
  competitorPrice?: number | null;
  fixedMonthlyCost?: number | null;
}

export interface PriceSimulationResult {
  baselineHpp: number;
  simulatedHpp: number;
  hppDeltaRp: number;
  hppDeltaPct: number;
  currentSellingPrice: number;
  baselineMarginPct: number;
  simulatedMarginPctAtCurrentPrice: number;
  marginDropPct: number;
  willTriggerMarginAlert: boolean;
  simulatedRecommendation: PriceRecommendationResult;
}

/**
 * Mensimulasikan skenario "Bagaimana jika harga bahan X naik Y%?" terhadap HPP,
 * margin aktual pada harga jual sekarang, dan rekomendasi harga jual baru.
 */
export function simulateIngredientPriceChange(
  input: PriceSimulationInput
): PriceSimulationResult {
  const baseline = calculateMenuHpp(input.menuHppInput);
  const shockMap = new Map(input.shocks.map((s) => [s.ingredientId, s.changePct]));

  const shockedItems = input.menuHppInput.items.map((item) => {
    const pct = shockMap.get(item.ingredientId) ?? 0;
    if (pct === 0) return item;

    const factor = Math.max(0, 1 + pct / 100);
    return {
      ...item,
      avgCostMilli: BigInt(Math.round(Number(item.avgCostMilli) * factor)),
      lastCostMilli: BigInt(Math.round(Number(item.lastCostMilli) * factor)),
    };
  });

  const simulatedCalc = calculateMenuHpp({
    ...input.menuHppInput,
    items: shockedItems,
  });

  const hppDeltaRp =
    simulatedCalc.totalHppPerPortion - baseline.totalHppPerPortion;
  const hppDeltaPct =
    baseline.totalHppPerPortion > 0
      ? Number(((hppDeltaRp / baseline.totalHppPerPortion) * 100).toFixed(2))
      : 0;

  const marginDropPct = Number(
    (simulatedCalc.currentMarginPct - baseline.currentMarginPct).toFixed(2)
  );

  const simulatedRecommendation = calculatePriceRecommendation({
    hppPerPortion: simulatedCalc.totalHppPerPortion,
    currentSellingPrice: input.menuHppInput.sellingPrice,
    targetMarginPct: input.menuHppInput.targetMarginPct,
    competitorPrice: input.competitorPrice,
    fixedMonthlyCost: input.fixedMonthlyCost,
  });

  return {
    baselineHpp: baseline.totalHppPerPortion,
    simulatedHpp: simulatedCalc.totalHppPerPortion,
    hppDeltaRp,
    hppDeltaPct,
    currentSellingPrice: input.menuHppInput.sellingPrice,
    baselineMarginPct: baseline.currentMarginPct,
    simulatedMarginPctAtCurrentPrice: simulatedCalc.currentMarginPct,
    marginDropPct,
    willTriggerMarginAlert: simulatedCalc.isMarginAlert,
    simulatedRecommendation,
  };
}
