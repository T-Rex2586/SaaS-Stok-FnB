import { calculateRecipeStockDeductions } from "@/domain/hpp/calculator";
import { withTenantRLS } from "@/lib/db/rls";

export interface SaleItemEntry {
  menuId: string;
  qtySold: number;
  unitSellingPriceOverride?: number;
}

export interface RecordSaleInput {
  tenantId: string;
  outletId: string;
  saleDate?: string; // YYYY-MM-DD
  source: "MANUAL" | "CSV_IMPORT";
  notes?: string;
  items: SaleItemEntry[];
}

export interface ParsedCsvSaleRow {
  saleDate: string | null;
  menuName: string;
  qtySold: number;
  unitPrice?: number;
}

/**
 * Mem-parsing teks CSV penjualan harian UMKM.
 * Mendukung header fleksibel: `menu,qty` atau `tanggal,nama_menu,qty,harga_satuan` (pemisah koma atau titik koma).
 */
export function parseSalesCsvText(csvContent: string): ParsedCsvSaleRow[] {
  const lines = csvContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const delimiter = lines[0].includes(";") ? ";" : ",";
  const firstCols = lines[0]
    .split(delimiter)
    .map((c) => c.trim().toLowerCase().replace(/^"|"$/g, ""));

  const hasHeader = firstCols.some((c) =>
    ["menu", "nama_menu", "produk", "item", "qty", "jumlah", "tanggal", "date"].includes(c)
  );

  const dateIdx = hasHeader
    ? firstCols.findIndex((c) => c.includes("tanggal") || c === "date")
    : -1;
  const menuIdx = hasHeader
    ? firstCols.findIndex((c) =>
        ["menu", "nama_menu", "produk", "item", "nama"].includes(c)
      )
    : 0;
  const qtyIdx = hasHeader
    ? firstCols.findIndex((c) => ["qty", "jumlah", "terjual", "porsi"].includes(c))
    : 1;
  const priceIdx = hasHeader
    ? firstCols.findIndex((c) => c.includes("harga") || c === "price")
    : 2;

  const startRow = hasHeader ? 1 : 0;
  const rows: ParsedCsvSaleRow[] = [];

  for (let i = startRow; i < lines.length; i++) {
    const cols = lines[i]
      .split(delimiter)
      .map((c) => c.trim().replace(/^"|"$/g, ""));

    const menuName = cols[menuIdx >= 0 ? menuIdx : 0] ?? "";
    const qtyRaw = cols[qtyIdx >= 0 ? qtyIdx : 1] ?? "0";
    const qtySold = Math.round(Number(qtyRaw.replace(/[^\d.-]/g, "")));

    if (!menuName || !Number.isFinite(qtySold) || qtySold <= 0) continue;

    const rawDate = dateIdx >= 0 ? cols[dateIdx] : null;
    const saleDate =
      rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;

    let unitPrice: number | undefined;
    if (priceIdx >= 0 && cols[priceIdx]) {
      const parsedPrice = Math.round(Number(cols[priceIdx].replace(/[^\d]/g, "")));
      if (parsedPrice > 0) unitPrice = parsedPrice;
    }

    rows.push({
      saleDate,
      menuName,
      qtySold,
      unitPrice,
    });
  }

  return rows;
}

/**
 * Mencatat transaksi penjualan (manual maupun hasil import CSV) dan otomatis mengurangi stok bahan baku
 * sesuai komposisi resep & faktor yield.
 */
export async function recordSaleAndDeductStock(input: RecordSaleInput) {
  if (input.items.length === 0) {
    throw new Error("Daftar item penjualan tidak boleh kosong");
  }

  return withTenantRLS(input.tenantId, async (tx) => {
    const menuIds = Array.from(new Set(input.items.map((i) => i.menuId)));
    const menus = await tx.menu.findMany({
      where: { id: { in: menuIds } },
      include: {
        recipe: {
          include: { items: true },
        },
      },
    });
    const menuMap = new Map(menus.map((m) => [m.id, m]));

    let totalRevenue = 0;
    let totalCogs = 0;

    const saleItemsData = input.items.map((entry) => {
      const menu = menuMap.get(entry.menuId);
      if (!menu) {
        throw new Error(`Menu dengan ID ${entry.menuId} tidak ditemukan`);
      }
      const qtySold = Math.max(1, Math.round(entry.qtySold));
      const unitSellingPrice =
        entry.unitSellingPriceOverride && entry.unitSellingPriceOverride > 0
          ? Math.round(entry.unitSellingPriceOverride)
          : menu.currentSellingPrice;
      const unitHppSnapshot = menu.cachedHpp;

      totalRevenue += unitSellingPrice * qtySold;
      totalCogs += unitHppSnapshot * qtySold;

      return {
        tenantId: input.tenantId,
        menuId: menu.id,
        qtySold,
        unitSellingPrice,
        unitHppSnapshot,
      };
    });

    const todayIso = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const dateStr = input.saleDate ?? todayIso;

    const sale = await tx.sale.create({
      data: {
        tenantId: input.tenantId,
        outletId: input.outletId,
        saleDate: new Date(`${dateStr}T00:00:00+07:00`),
        source: input.source,
        totalRevenue,
        totalCogs,
        notes: input.notes?.trim() || null,
        items: {
          create: saleItemsData,
        },
      },
      include: {
        items: { include: { menu: true } },
      },
    });

    // Hitung total pemakaian bahan baku dari resep semua menu terjual
    const deductions = calculateRecipeStockDeductions(
      input.items.map((entry) => {
        const menu = menuMap.get(entry.menuId)!;
        return {
          menuId: menu.id,
          qtySold: entry.qtySold,
          portionYield: menu.recipe?.portionYield ?? 1,
          items: (menu.recipe?.items ?? []).map((ri) => ({
            ingredientId: ri.ingredientId,
            qtyNeeded: Number(ri.qtyNeeded),
            yieldPct: Number(ri.yieldPct),
          })),
        };
      })
    );

    const lowStockAlerts: Array<{
      ingredientId: string;
      ingredientName: string;
      currentStock: number;
      minStock: number;
      baseUnit: string;
    }> = [];

    for (const [ingredientId, consumedQty] of deductions.entries()) {
      if (consumedQty <= 0) continue;
      const ing = await tx.ingredient.findUnique({ where: { id: ingredientId } });
      if (!ing) continue;

      const newBalance = Number((Number(ing.currentStock) - consumedQty).toFixed(3));
      const updatedIng = await tx.ingredient.update({
        where: { id: ing.id },
        data: { currentStock: newBalance },
      });

      await tx.stockMovement.create({
        data: {
          tenantId: input.tenantId,
          outletId: input.outletId,
          ingredientId: ing.id,
          movementType: "OUT_SALE",
          qtyChange: -consumedQty,
          balanceAfter: newBalance,
          unitCostMilli: ing.avgCostMilli,
          referenceType: "SALE",
          referenceId: sale.id,
          notes: `Pemakaian resep penjualan (${dateStr})`,
        },
      });

      if (Number(updatedIng.currentStock) <= Number(updatedIng.minStock)) {
        lowStockAlerts.push({
          ingredientId: updatedIng.id,
          ingredientName: updatedIng.name,
          currentStock: Number(updatedIng.currentStock),
          minStock: Number(updatedIng.minStock),
          baseUnit: updatedIng.baseUnit,
        });
      }
    }

    return {
      sale,
      deductedIngredientsCount: deductions.size,
      lowStockAlerts,
    };
  });
}
