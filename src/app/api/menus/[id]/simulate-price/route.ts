import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { simulateIngredientPriceChange } from "@/domain/pricing/recommender";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { withTenantRLS } from "@/lib/db/rls";
import { toJsonSafe } from "@/lib/formatters";

const SimulateSchema = z.object({
  shocks: z
    .array(
      z.object({
        ingredientId: z.string().uuid(),
        changePct: z.number().min(-90).max(500),
      })
    )
    .min(1),
  competitorPrice: z.number().int().positive().nullable().optional(),
  fixedMonthlyCost: z.number().int().positive().nullable().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const body = SimulateSchema.parse(await req.json());

    const data = await withTenantRLS(session.tenantId, async (tx) => {
      const [tenant, menu, globalOverheads] = await Promise.all([
        tx.tenant.findUnique({ where: { id: session.tenantId } }),
        tx.menu.findUnique({
          where: { id },
          include: {
            recipe: {
              include: { items: { include: { ingredient: true } } },
            },
            overheadCosts: { where: { isActive: true } },
          },
        }),
        tx.overheadCost.findMany({
          where: { tenantId: session.tenantId, menuId: null, isActive: true },
        }),
      ]);

      if (!tenant || !menu) return null;

      const costingMethod =
        menu.recipe?.costingMethodOverride ?? tenant.defaultCostingMethod;

      return simulateIngredientPriceChange({
        menuHppInput: {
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
          overheads: [...globalOverheads, ...menu.overheadCosts].map((ov) => ({
            id: ov.id,
            name: ov.name,
            amountPerPortion: ov.amountPerPortion,
          })),
        },
        shocks: body.shocks,
        competitorPrice: body.competitorPrice ?? null,
        fixedMonthlyCost: body.fixedMonthlyCost ?? null,
      });
    });

    if (!data) {
      return NextResponse.json({ error: "Menu tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json(toJsonSafe({ simulation: data }));
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
