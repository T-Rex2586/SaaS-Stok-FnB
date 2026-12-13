import { calculateWeightedAverageMilli } from "@/domain/hpp/calculator";
import {
  calculateCostPerBaseMilli,
  convertToBaseUnit,
  normalizeUnitString,
} from "@/domain/units/converter";
import { withTenantRLS } from "@/lib/db/rls";
import { recalculateAffectedMenusInTx } from "@/services/costing/hpp-recalc.service";
import { sendMarginAlertDigestEmail } from "@/services/email/resend.service";
import { logTenantAuditInTx } from "@/services/saas/metering.service";

export interface ConfirmReceiptOptions {
  tenantId: string;
  receiptId: string;
  outletId?: string;
}

/**
 * Mengonfirmasi nota DRAFT_REVIEW menjadi stok masuk (IN_PURCHASE):
 * 1. Memastikan suplier terdaftar (auto-create bila nama suplier baru)
 * 2. Menyimpan alias item nota -> bahan & unit custom baru agar pembelian berikutnya otomatis dikenali
 * 3. Menghitung Weighted Average Cost & Last Cost baru per bahan
 * 4. Mencatat StockMovement & PriceHistory
 * 5. Menghitung ulang HPP seluruh menu terkait + memicu alert margin bila bocor
 */
export async function confirmReceiptToStock(options: ConfirmReceiptOptions) {
  return withTenantRLS(
    options.tenantId,
    async (tx) => {
      const receipt = await tx.receipt.findUnique({
        where: { id: options.receiptId },
        include: {
          items: {
            include: {
              ingredient: { include: { units: true } },
            },
          },
        },
      });

      if (!receipt) {
        throw new Error("Nota tidak ditemukan");
      }
      if (receipt.status !== "DRAFT_REVIEW") {
        throw new Error(`Nota sudah berstatus ${receipt.status}`);
      }
      if (receipt.items.length === 0) {
        throw new Error("Nota tidak memiliki item untuk dimasukkan ke stok");
      }

      // 1. Pastikan suplier tercatat apabila ada nama suplier baru
      let supplierId = receipt.supplierId;
      if (!supplierId && receipt.supplierNameRaw?.trim()) {
        const cleanSupName = receipt.supplierNameRaw.trim();
        const existingSup = await tx.supplier.findFirst({
          where: { name: { equals: cleanSupName, mode: "insensitive" } },
        });
        if (existingSup) {
          supplierId = existingSup.id;
        } else {
          const createdSup = await tx.supplier.create({
            data: {
              tenantId: options.tenantId,
              name: cleanSupName,
            },
          });
          supplierId = createdSup.id;
        }
      }

      const touchedIngredientIds: string[] = [];
      const stockUpdatesSummary: Array<{
        ingredientId: string;
        ingredientName: string;
        addedBaseQty: number;
        newStock: number;
        baseUnit: string;
        previousAvgCostMilli: string;
        newAvgCostMilli: string;
      }> = [];

      for (const item of receipt.items) {
        // Item tanpa mapping bahan (misal plastik kresek non-resep / barang pribadi) dilewati dari stok bahan
        if (!item.ingredientId || !item.ingredient) continue;

        const ing = await tx.ingredient.findUniqueOrThrow({
          where: { id: item.ingredientId },
          include: { units: true },
        });

        let baseQty = item.baseQty ? Number(item.baseQty) : null;
        let factor = item.conversionFactor ? Number(item.conversionFactor) : null;

        if (!baseQty || baseQty <= 0) {
          const conv = convertToBaseUnit(
            Number(item.qty),
            item.rawUnit,
            ing.baseUnit,
            ing.units.map((u) => ({
              unitName: u.unitName,
              toBaseFactor: Number(u.toBaseFactor),
            }))
          );
          if (!conv) {
            throw new Error(
              `Satuan "${item.rawUnit}" pada item "${item.rawName}" belum memiliki konversi ke satuan dasar (${ing.baseUnit}) untuk bahan "${ing.name}".`
            );
          }
          baseQty = conv.baseQty;
          factor = conv.conversionFactor;
        }

        // Simpan konversi satuan baru jika belum ada di ingredient_units
        const cleanedUnit = normalizeUnitString(item.rawUnit);
        if (
          factor &&
          factor > 0 &&
          cleanedUnit !== ing.baseUnit &&
          !ing.units.some((u) => normalizeUnitString(u.unitName) === cleanedUnit)
        ) {
          await tx.ingredientUnit.create({
            data: {
              tenantId: options.tenantId,
              ingredientId: ing.id,
              unitName: cleanedUnit,
              toBaseFactor: factor,
            },
          });
        }

        // Simpan alias nama item struk agar scan struk berikutnya langsung cocok otomatis
        const normalizedAlias = item.rawName
          .trim()
          .toLowerCase()
          .replace(/\s+/g, " ");
        if (normalizedAlias.length >= 2) {
          await tx.ingredientAlias.upsert({
            where: {
              tenantId_normalizedName: {
                tenantId: options.tenantId,
                normalizedName: normalizedAlias,
              },
            },
            update: {
              ingredientId: ing.id,
              supplierId: supplierId ?? undefined,
            },
            create: {
              tenantId: options.tenantId,
              ingredientId: ing.id,
              supplierId,
              rawName: item.rawName.trim(),
              normalizedName: normalizedAlias,
            },
          });
        }

        const incomingCostMilli = calculateCostPerBaseMilli(
          item.totalPrice,
          baseQty
        );
        const currentStockNum = Number(ing.currentStock);
        const newAvgCostMilli = calculateWeightedAverageMilli(
          currentStockNum,
          ing.avgCostMilli,
          baseQty,
          incomingCostMilli
        );
        const newBalance = Number((currentStockNum + baseQty).toFixed(3));

        await tx.ingredient.update({
          where: { id: ing.id },
          data: {
            currentStock: newBalance,
            avgCostMilli: newAvgCostMilli,
            lastCostMilli: incomingCostMilli,
          },
        });

        await tx.receiptItem.update({
          where: { id: item.id },
          data: {
            baseQty,
            conversionFactor: factor,
            isLowConfidence: false,
          },
        });

        await tx.stockMovement.create({
          data: {
            tenantId: options.tenantId,
            outletId: options.outletId ?? receipt.outletId,
            ingredientId: ing.id,
            movementType: "IN_PURCHASE",
            qtyChange: baseQty,
            balanceAfter: newBalance,
            unitCostMilli: incomingCostMilli,
            referenceType: "RECEIPT",
            referenceId: receipt.id,
            notes: `Belanja nota ${receipt.receiptNumber || receipt.supplierNameRaw || ""}`.trim(),
          },
        });

        await tx.priceHistory.create({
          data: {
            tenantId: options.tenantId,
            ingredientId: ing.id,
            supplierId,
            receiptItemId: item.id,
            costPerBaseMilli: incomingCostMilli,
            purchaseUnitPrice: item.unitPrice,
            purchaseQty: item.qty,
            purchaseUnit: item.rawUnit,
          },
        });

        touchedIngredientIds.push(ing.id);
        stockUpdatesSummary.push({
          ingredientId: ing.id,
          ingredientName: ing.name,
          addedBaseQty: baseQty,
          newStock: newBalance,
          baseUnit: ing.baseUnit,
          previousAvgCostMilli: ing.avgCostMilli.toString(),
          newAvgCostMilli: newAvgCostMilli.toString(),
        });
      }

      const confirmedReceipt = await tx.receipt.update({
        where: { id: receipt.id },
        data: {
          supplierId,
          status: "CONFIRMED",
          confirmedAt: new Date(),
        },
      });

      const affectedMenus = await recalculateAffectedMenusInTx(
        tx,
        options.tenantId,
        touchedIngredientIds
      );
      const marginAlertsTriggered = affectedMenus.filter((m) => m.isMarginAlert);

      await logTenantAuditInTx(tx, {
        tenantId: options.tenantId,
        action: "RECEIPT_CONFIRMED",
        entityType: "RECEIPT",
        entityId: receipt.id,
        metadata: {
          updatedIngredientsCount: stockUpdatesSummary.length,
          marginAlertsCount: marginAlertsTriggered.length,
        },
      });

      const [tenantInfo, owners] =
        marginAlertsTriggered.length > 0
          ? await Promise.all([
              tx.tenant.findUnique({ where: { id: options.tenantId } }),
              tx.user.findMany({
                where: { role: "OWNER", isActive: true },
                select: { email: true },
              }),
            ])
          : [null, []];

      if (tenantInfo && owners.length > 0) {
        for (const owner of owners) {
          sendMarginAlertDigestEmail({
            to: owner.email,
            tenantName: tenantInfo.name,
            alerts: marginAlertsTriggered.map((m) => ({
              menuName: m.menuName,
              previousHpp: m.previousHpp,
              newHpp: m.newHpp,
              currentMarginPct: m.currentMarginPct,
              targetMarginPct: m.targetMarginPct,
            })),
          }).catch(() => null);
        }
      }

      return {
        receipt: confirmedReceipt,
        stockUpdates: stockUpdatesSummary,
        affectedMenus,
        marginAlertsTriggered,
      };
    },
    { timeout: 25000 }
  );
}

export interface StockAdjustmentInput {
  tenantId: string;
  outletId: string;
  ingredientId: string;
  mode: "OPNAME" | "WASTE";
  /** Untuk OPNAME: stok fisik aktual (baseUnit). Untuk WASTE: jumlah bahan terbuang/rusak (baseUnit positif). */
  amountBaseQty: number;
  notes?: string;
}

/**
 * Mencatat Stok Opname fisik manual atau catatan Waste/Susut bahan rusak.
 */
export async function adjustIngredientStock(input: StockAdjustmentInput) {
  return withTenantRLS(input.tenantId, async (tx) => {
    const ing = await tx.ingredient.findUnique({
      where: { id: input.ingredientId },
    });
    if (!ing) {
      throw new Error("Bahan baku tidak ditemukan");
    }

    const currentStock = Number(ing.currentStock);
    let qtyChange = 0;
    let newBalance = currentStock;

    if (input.mode === "OPNAME") {
      if (input.amountBaseQty < 0) {
        throw new Error("Stok fisik opname tidak boleh negatif");
      }
      newBalance = Number(input.amountBaseQty.toFixed(3));
      qtyChange = Number((newBalance - currentStock).toFixed(3));
    } else {
      if (input.amountBaseQty <= 0) {
        throw new Error("Jumlah bahan waste/susut harus lebih besar dari 0");
      }
      qtyChange = -Number(input.amountBaseQty.toFixed(3));
      newBalance = Number(Math.max(0, currentStock + qtyChange).toFixed(3));
    }

    const updated = await tx.ingredient.update({
      where: { id: ing.id },
      data: { currentStock: newBalance },
    });

    const movement = await tx.stockMovement.create({
      data: {
        tenantId: input.tenantId,
        outletId: input.outletId,
        ingredientId: ing.id,
        movementType: input.mode === "OPNAME" ? "ADJUST_OPNAME" : "OUT_WASTE",
        qtyChange,
        balanceAfter: newBalance,
        unitCostMilli: ing.avgCostMilli,
        referenceType: "MANUAL",
        notes:
          input.notes?.trim() ||
          (input.mode === "OPNAME"
            ? "Penyesuaian stok opname manual"
            : "Catatan bahan rusak/susut"),
      },
    });

    return {
      ingredient: updated,
      movement,
      isLowStock: Number(updated.currentStock) <= Number(updated.minStock),
    };
  });
}
