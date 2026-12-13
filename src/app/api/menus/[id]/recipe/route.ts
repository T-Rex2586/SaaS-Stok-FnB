import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { convertToBaseUnit } from "@/domain/units/converter";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { withTenantRLS } from "@/lib/db/rls";
import { toJsonSafe } from "@/lib/formatters";
import { recalculateMenuHppInTx } from "@/services/costing/hpp-recalc.service";

const SaveRecipeSchema = z.object({
  name: z.string().min(2).optional(),
  category: z.string().nullable().optional(),
  currentSellingPrice: z.number().int().positive(),
  targetMarginPct: z.number().min(0).max(95),
  portionYield: z.number().int().min(1).default(1),
  costingMethodOverride: z.enum(["WEIGHTED_AVG", "LAST_PRICE"]).nullable().optional(),
  notes: z.string().nullable().optional(),
  items: z.array(
    z.object({
      ingredientId: z.string().uuid(),
      displayQty: z.number().positive(),
      displayUnit: z.string().min(1),
      yieldPct: z.number().min(1).max(100).default(100),
    })
  ),
  overheads: z.array(
    z.object({
      name: z.string().min(1),
      amountPerPortion: z.number().int().nonnegative(),
    })
  ),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;

    const payload = await withTenantRLS(session.tenantId, async (tx) => {
      const hppSummary = await recalculateMenuHppInTx(tx, session.tenantId, id);
      if (!hppSummary) return null;

      const [menu, masterIngredients] = await Promise.all([
        tx.menu.findUnique({
          where: { id },
          include: {
            recipe: {
              include: {
                items: { include: { ingredient: { include: { units: true } } } },
              },
            },
            overheadCosts: { where: { isActive: true } },
            recommendations: {
              orderBy: { generatedAt: "desc" },
              take: 5,
            },
            hppSnapshots: {
              orderBy: { recordedDate: "asc" },
              take: 90,
            },
          },
        }),
        tx.ingredient.findMany({
          include: { units: true },
          orderBy: { name: "asc" },
        }),
      ]);

      return { menu, hppSummary, masterIngredients };
    });

    if (!payload || !payload.menu) {
      return NextResponse.json({ error: "Menu tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json(toJsonSafe(payload));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["OWNER"]);
    const { id } = await context.params;
    const body = SaveRecipeSchema.parse(await req.json());

    const result = await withTenantRLS(session.tenantId, async (tx) => {
      const existingMenu = await tx.menu.findUnique({
        where: { id },
        include: { recipe: true },
      });
      if (!existingMenu) {
        throw new Error("Menu tidak ditemukan");
      }

      const ingredients = await tx.ingredient.findMany({
        where: { id: { in: body.items.map((i) => i.ingredientId) } },
        include: { units: true },
      });
      const ingMap = new Map(ingredients.map((i) => [i.id, i]));

      await tx.menu.update({
        where: { id },
        data: {
          name: body.name?.trim() ?? existingMenu.name,
          category: body.category !== undefined ? body.category : existingMenu.category,
          currentSellingPrice: body.currentSellingPrice,
          targetMarginPct: body.targetMarginPct,
        },
      });

      const recipe = await tx.recipe.upsert({
        where: { menuId: id },
        update: {
          portionYield: body.portionYield,
          costingMethodOverride: body.costingMethodOverride ?? null,
          notes: body.notes ?? null,
        },
        create: {
          tenantId: session.tenantId,
          menuId: id,
          portionYield: body.portionYield,
          costingMethodOverride: body.costingMethodOverride ?? null,
          notes: body.notes ?? null,
        },
      });

      await tx.recipeItem.deleteMany({ where: { recipeId: recipe.id } });

      const recipeItemsToCreate = body.items.map((item) => {
        const ing = ingMap.get(item.ingredientId);
        if (!ing) {
          throw new Error(`Bahan ID ${item.ingredientId} tidak ditemukan`);
        }
        const conv = convertToBaseUnit(
          item.displayQty,
          item.displayUnit,
          ing.baseUnit,
          ing.units.map((u) => ({
            unitName: u.unitName,
            toBaseFactor: Number(u.toBaseFactor),
          }))
        );
        if (!conv) {
          throw new Error(
            `Satuan "${item.displayUnit}" tidak dapat dikonversi ke satuan dasar (${ing.baseUnit}) untuk "${ing.name}".`
          );
        }

        return {
          tenantId: session.tenantId,
          recipeId: recipe.id,
          ingredientId: ing.id,
          qtyNeeded: conv.baseQty,
          displayQty: item.displayQty,
          displayUnit: item.displayUnit,
          yieldPct: item.yieldPct,
        };
      });

      if (recipeItemsToCreate.length > 0) {
        await tx.recipeItem.createMany({ data: recipeItemsToCreate });
      }

      await tx.overheadCost.deleteMany({ where: { menuId: id } });
      if (body.overheads.length > 0) {
        await tx.overheadCost.createMany({
          data: body.overheads.map((ov) => ({
            tenantId: session.tenantId,
            menuId: id,
            name: ov.name.trim(),
            amountPerPortion: ov.amountPerPortion,
            isActive: true,
          })),
        });
      }

      const hppSummary = await recalculateMenuHppInTx(tx, session.tenantId, id);
      return { hppSummary };
    });

    return NextResponse.json(toJsonSafe(result));
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
