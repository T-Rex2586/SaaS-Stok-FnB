import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { withTenantRLS } from "@/lib/db/rls";
import { toJsonSafe } from "@/lib/formatters";
import { adjustIngredientStock } from "@/services/inventory/stock.service";

const UpdateIngredientSchema = z.object({
  name: z.string().min(2).optional(),
  category: z.string().nullable().optional(),
  minStock: z.number().min(0).optional(),
  customUnits: z
    .array(
      z.object({
        unitName: z.string().min(1),
        toBaseFactor: z.number().positive(),
      })
    )
    .optional(),
});

const AdjustStockSchema = z.object({
  mode: z.enum(["OPNAME", "WASTE"]),
  amountBaseQty: z.number().nonnegative(),
  notes: z.string().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;

    const ingredient = await withTenantRLS(session.tenantId, (tx) =>
      tx.ingredient.findUnique({
        where: { id },
        include: {
          units: true,
          aliases: true,
          priceHistory: {
            include: { supplier: true },
            orderBy: { recordedAt: "desc" },
            take: 30,
          },
          stockMovements: {
            orderBy: { createdAt: "desc" },
            take: 30,
          },
        },
      })
    );

    if (!ingredient) {
      return NextResponse.json({ error: "Bahan tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json(toJsonSafe({ ingredient }));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["OWNER", "STAFF"]);
    const { id } = await context.params;
    const body = UpdateIngredientSchema.parse(await req.json());

    const updated = await withTenantRLS(session.tenantId, async (tx) => {
      if (body.customUnits) {
        await tx.ingredientUnit.deleteMany({ where: { ingredientId: id } });
        if (body.customUnits.length > 0) {
          await tx.ingredientUnit.createMany({
            data: body.customUnits.map((u) => ({
              tenantId: session.tenantId,
              ingredientId: id,
              unitName: u.unitName.trim().toLowerCase(),
              toBaseFactor: u.toBaseFactor,
            })),
          });
        }
      }

      return tx.ingredient.update({
        where: { id },
        data: {
          name: body.name?.trim(),
          category: body.category,
          minStock: body.minStock,
        },
        include: { units: true },
      });
    });

    return NextResponse.json(toJsonSafe({ ingredient: updated }));
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["OWNER", "STAFF"]);
    const { id } = await context.params;
    const body = AdjustStockSchema.parse(await req.json());

    const result = await adjustIngredientStock({
      tenantId: session.tenantId,
      outletId: session.outletId,
      ingredientId: id,
      mode: body.mode,
      amountBaseQty: body.amountBaseQty,
      notes: body.notes,
    });

    return NextResponse.json(toJsonSafe(result));
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
