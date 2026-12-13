export type CostingMethodType = "WEIGHTED_AVG" | "LAST_PRICE";

export interface RecipeItemCostInput {
  ingredientId: string;
  ingredientName: string;
  baseUnit: "g" | "ml" | "pcs";
  qtyNeeded: number; // Kuantitas bersih yang dibutuhkan dalam baseUnit untuk 1 batch resep
  yieldPct: number; // Persentase bagian bersih yang bisa dipakai (1..100), misal 90%
  avgCostMilli: bigint; // Harga rata-rata tertimbang per baseUnit dalam mili-Rp
  lastCostMilli: bigint; // Harga beli terakhir per baseUnit dalam mili-Rp
}

export interface OverheadItemInput {
  id?: string;
  name: string;
  amountPerPortion: number; // Rupiah integer per porsi
}

export interface MenuHppInput {
  portionYield: number; // Jumlah porsi yang dihasilkan 1 batch resep (minimal 1)
  costingMethod: CostingMethodType;
  items: RecipeItemCostInput[];
  overheads: OverheadItemInput[];
  sellingPrice: number; // Rupiah integer
  targetMarginPct: number; // Contoh: 40 berarti 40%
}

export interface RecipeItemCostBreakdown {
  ingredientId: string;
  ingredientName: string;
  baseUnit: "g" | "ml" | "pcs";
  netQtyBatch: number;
  yieldPct: number;
  grossQtyBatch: number;
  grossQtyPerPortion: number;
  unitCostMilliUsed: bigint;
  costBatchRupiah: number;
  costPerPortionRupiah: number;
}

export interface MenuHppResult {
  portionYield: number;
  costingMethod: CostingMethodType;
  itemBreakdowns: RecipeItemCostBreakdown[];
  ingredientCostPerPortion: number; // Rupiah integer
  overheadCostPerPortion: number; // Rupiah integer
  totalHppPerPortion: number; // Rupiah integer
  sellingPrice: number; // Rupiah integer
  grossProfitPerPortion: number; // Rupiah integer
  currentMarginPct: number; // misal 32.35
  targetMarginPct: number;
  isMarginAlert: boolean;
}

/**
 * Menghitung harga pokok rata-rata tertimbang (Weighted Average Cost) baru dalam mili-Rupiah.
 * Jika stok saat ini <= 0 (habis atau sempat minus karena penjualan mendahului input nota),
 * harga rata-rata di-reset ke harga pembelian baru agar tidak terjadi distorsi matematis.
 */
export function calculateWeightedAverageMilli(
  currentStockBaseQty: number,
  currentAvgCostMilli: bigint,
  incomingBaseQty: number,
  incomingCostPerBaseMilli: bigint
): bigint {
  if (incomingBaseQty <= 0) {
    return currentAvgCostMilli;
  }
  if (currentStockBaseQty <= 0 || currentAvgCostMilli <= 0n) {
    return incomingCostPerBaseMilli;
  }

  const existingValueMilli = currentStockBaseQty * Number(currentAvgCostMilli);
  const incomingValueMilli = incomingBaseQty * Number(incomingCostPerBaseMilli);
  const totalQty = currentStockBaseQty + incomingBaseQty;

  return BigInt(Math.round((existingValueMilli + incomingValueMilli) / totalQty));
}

/**
 * Menghitung HPP per porsi secara presisi:
 * - Memperhitungkan susut/yield bahan (`grossQty = qtyNeeded / (yieldPct / 100)`)
 * - Mendukung metode `WEIGHTED_AVG` maupun `LAST_PRICE`
 * - Menjumlahkan biaya overhead per porsi (gas, kemasan, tenaga kerja)
 * - Mengevaluasi margin aktual terhadap target margin usaha
 */
export function calculateMenuHpp(input: MenuHppInput): MenuHppResult {
  const portionYield = Math.max(1, Math.round(input.portionYield || 1));
  let totalBatchMilli = 0;

  const itemBreakdowns: RecipeItemCostBreakdown[] = input.items.map((item) => {
    const safeYield =
      Number.isFinite(item.yieldPct) && item.yieldPct > 0 && item.yieldPct <= 100
        ? item.yieldPct
        : 100;

    const grossQtyBatch = item.qtyNeeded / (safeYield / 100);
    const grossQtyPerPortion = grossQtyBatch / portionYield;

    let unitCostMilli =
      input.costingMethod === "LAST_PRICE"
        ? item.lastCostMilli
        : item.avgCostMilli;

    // Fallback jika salah satu belum terisi
    if (unitCostMilli <= 0n) {
      unitCostMilli =
        item.avgCostMilli > 0n ? item.avgCostMilli : item.lastCostMilli;
    }

    const itemBatchMilli = grossQtyBatch * Number(unitCostMilli);
    totalBatchMilli += itemBatchMilli;

    return {
      ingredientId: item.ingredientId,
      ingredientName: item.ingredientName,
      baseUnit: item.baseUnit,
      netQtyBatch: Number(item.qtyNeeded.toFixed(3)),
      yieldPct: safeYield,
      grossQtyBatch: Number(grossQtyBatch.toFixed(3)),
      grossQtyPerPortion: Number(grossQtyPerPortion.toFixed(3)),
      unitCostMilliUsed: unitCostMilli,
      costBatchRupiah: Math.round(itemBatchMilli / 1000),
      costPerPortionRupiah: Math.round(itemBatchMilli / (1000 * portionYield)),
    };
  });

  const ingredientCostPerPortion = Math.round(
    totalBatchMilli / (1000 * portionYield)
  );

  const overheadCostPerPortion = input.overheads.reduce(
    (sum, ov) => sum + Math.max(0, Math.round(ov.amountPerPortion)),
    0
  );

  const totalHppPerPortion = ingredientCostPerPortion + overheadCostPerPortion;
  const sellingPrice = Math.max(0, Math.round(input.sellingPrice));
  const grossProfitPerPortion = sellingPrice - totalHppPerPortion;

  const currentMarginPct =
    sellingPrice > 0
      ? Number(((grossProfitPerPortion / sellingPrice) * 100).toFixed(2))
      : 0;

  const isMarginAlert = currentMarginPct < input.targetMarginPct;

  return {
    portionYield,
    costingMethod: input.costingMethod,
    itemBreakdowns,
    ingredientCostPerPortion,
    overheadCostPerPortion,
    totalHppPerPortion,
    sellingPrice,
    grossProfitPerPortion,
    currentMarginPct,
    targetMarginPct: input.targetMarginPct,
    isMarginAlert,
  };
}

export interface SoldMenuRecipeInput {
  menuId: string;
  qtySold: number;
  portionYield: number;
  items: Array<{
    ingredientId: string;
    qtyNeeded: number;
    yieldPct: number;
  }>;
}

/**
 * Menghitung total pemotongan stok bahan baku (dalam baseUnit) dari daftar penjualan menu
 * dengan memperhitungkan yield/susut dan porsi per batch resep.
 */
export function calculateRecipeStockDeductions(
  soldMenus: SoldMenuRecipeInput[]
): Map<string, number> {
  const deductions = new Map<string, number>();

  for (const sold of soldMenus) {
    if (sold.qtySold <= 0) continue;
    const yieldPortions = Math.max(1, sold.portionYield);

    for (const item of sold.items) {
      const safeYield =
        item.yieldPct > 0 && item.yieldPct <= 100 ? item.yieldPct : 100;
      const grossBatchQty = item.qtyNeeded / (safeYield / 100);
      const consumedQty = (grossBatchQty / yieldPortions) * sold.qtySold;

      const prev = deductions.get(item.ingredientId) ?? 0;
      deductions.set(item.ingredientId, Number((prev + consumedQty).toFixed(3)));
    }
  }

  return deductions;
}
