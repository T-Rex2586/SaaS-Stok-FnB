import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { withTenantRLS } from "@/lib/db/rls";
import { updateDraftReceiptReview } from "@/services/receipts/receipt-pipeline.service";

const UpdateReceiptSchema = z.object({
  supplierId: z.string().uuid().nullable().optional(),
  supplierNameRaw: z.string().nullable().optional(),
  receiptNumber: z.string().nullable().optional(),
  receiptDate: z.string().optional(),
  totalAmount: z.number().int().nonnegative(),
  notes: z.string().nullable().optional(),
  items: z.array(
    z.object({
      id: z.string().optional(),
      ingredientId: z.string().uuid().nullable(),
      rawName: z.string().min(1),
      qty: z.number().positive(),
      rawUnit: z.string().min(1),
      conversionFactor: z.number().positive().nullable().optional(),
      unitPrice: z.number().int().nonnegative(),
      totalPrice: z.number().int().nonnegative(),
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

    const data = await withTenantRLS(session.tenantId, async (tx) => {
      const [receipt, masterIngredients, suppliers] = await Promise.all([
        tx.receipt.findUnique({
          where: { id },
          include: {
            supplier: true,
            outlet: true,
            items: {
              include: { ingredient: { include: { units: true } } },
            },
          },
        }),
        tx.ingredient.findMany({
          include: { units: true },
          orderBy: { name: "asc" },
        }),
        tx.supplier.findMany({ orderBy: { name: "asc" } }),
      ]);

      return { receipt, masterIngredients, suppliers };
    });

    if (!data.receipt) {
      return NextResponse.json({ error: "Nota tidak ditemukan" }, { status: 404 });
    }

    // Serialisasi aman untuk BigInt pada masterIngredients
    const serializedIngredients = data.masterIngredients.map((i) => ({
      ...i,
      avgCostMilli: i.avgCostMilli.toString(),
      lastCostMilli: i.lastCostMilli.toString(),
    }));

    const serializedReceipt = {
      ...data.receipt,
      items: data.receipt.items.map((it) => ({
        ...it,
        ingredient: it.ingredient
          ? {
              ...it.ingredient,
              avgCostMilli: it.ingredient.avgCostMilli.toString(),
              lastCostMilli: it.ingredient.lastCostMilli.toString(),
            }
          : null,
      })),
    };

    return NextResponse.json({
      receipt: serializedReceipt,
      masterIngredients: serializedIngredients,
      suppliers: data.suppliers,
    });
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
    const body = UpdateReceiptSchema.parse(await req.json());

    const updated = await updateDraftReceiptReview(session.tenantId, id, body);
    const serializedReceipt = {
      ...updated.receipt,
      items: updated.receipt.items.map((it) => ({
        ...it,
        ingredient: it.ingredient
          ? {
              ...it.ingredient,
              avgCostMilli: it.ingredient.avgCostMilli.toString(),
              lastCostMilli: it.ingredient.lastCostMilli.toString(),
            }
          : null,
      })),
    };

    return NextResponse.json({
      receipt: serializedReceipt,
      validation: updated.validation,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: err.errors[0]?.message ?? "Input review tidak valid" },
        { status: 400 }
      );
    }
    return handleApiError(err);
  }
}
