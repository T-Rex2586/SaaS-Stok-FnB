import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { withTenantRLS } from "@/lib/db/rls";
import { rupiahToMilli, toJsonSafe } from "@/lib/formatters";

const CreateIngredientSchema = z.object({
  name: z.string().min(2, "Nama bahan minimal 2 karakter"),
  category: z.string().optional(),
  baseUnit: z.enum(["g", "ml", "pcs"]),
  currentStock: z.number().min(0).default(0),
  minStock: z.number().min(0).default(0),
  initialCostPerBaseRupiah: z.number().min(0).default(0),
  customUnits: z
    .array(
      z.object({
        unitName: z.string().min(1),
        toBaseFactor: z.number().positive(),
      })
    )
    .optional()
    .default([]),
});

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession();
    const lowStockOnly = req.nextUrl.searchParams.get("lowStock") === "true";

    const ingredients = await withTenantRLS(session.tenantId, (tx) =>
      tx.ingredient.findMany({
        include: {
          units: true,
          _count: { select: { recipeItems: true } },
        },
        orderBy: { name: "asc" },
      })
    );

    const enriched = ingredients
      .map((ing) => ({
        ...ing,
        currentStockNum: Number(ing.currentStock),
        minStockNum: Number(ing.minStock),
        isLowStock: Number(ing.currentStock) <= Number(ing.minStock),
        avgCostPerBaseRp: Number(ing.avgCostMilli) / 1000,
        lastCostPerBaseRp: Number(ing.lastCostMilli) / 1000,
      }))
      .filter((ing) => (lowStockOnly ? ing.isLowStock : true));

    return NextResponse.json(toJsonSafe({ ingredients: enriched }));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(["OWNER", "STAFF"]);
    const body = CreateIngredientSchema.parse(await req.json());
    const initialMilli = rupiahToMilli(body.initialCostPerBaseRupiah);

    const created = await withTenantRLS(session.tenantId, (tx) =>
      tx.ingredient.create({
        data: {
          tenantId: session.tenantId,
          name: body.name.trim(),
          category: body.category?.trim() || null,
          baseUnit: body.baseUnit,
          currentStock: body.currentStock,
          minStock: body.minStock,
          avgCostMilli: initialMilli,
          lastCostMilli: initialMilli,
          units: {
            create: body.customUnits.map((u) => ({
              tenantId: session.tenantId,
              unitName: u.unitName.trim().toLowerCase(),
              toBaseFactor: u.toBaseFactor,
            })),
          },
        },
        include: { units: true },
      })
    );

    return NextResponse.json(toJsonSafe({ ingredient: created }), { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: err.errors[0]?.message ?? "Input tidak valid" },
        { status: 400 }
      );
    }
    return handleApiError(err);
  }
}
