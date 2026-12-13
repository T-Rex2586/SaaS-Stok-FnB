import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { withTenantRLS } from "@/lib/db/rls";
import { toJsonSafe } from "@/lib/formatters";
import { recordSaleAndDeductStock } from "@/services/sales/sales.service";

const RecordSaleSchema = z.object({
  saleDate: z.string().optional(),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        menuId: z.string().uuid(),
        qtySold: z.number().int().positive(),
        unitSellingPriceOverride: z.number().int().positive().optional(),
      })
    )
    .min(1, "Pilih minimal 1 menu yang terjual"),
});

export async function GET() {
  try {
    const session = await requireSession();
    const sales = await withTenantRLS(session.tenantId, (tx) =>
      tx.sale.findMany({
        include: {
          outlet: true,
          items: { include: { menu: true } },
        },
        orderBy: [{ saleDate: "desc" }, { createdAt: "desc" }],
        take: 30,
      })
    );
    return NextResponse.json(toJsonSafe({ sales }));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(["OWNER", "STAFF"]);
    const body = RecordSaleSchema.parse(await req.json());

    const result = await recordSaleAndDeductStock({
      tenantId: session.tenantId,
      outletId: session.outletId,
      saleDate: body.saleDate,
      source: "MANUAL",
      notes: body.notes,
      items: body.items,
    });

    return NextResponse.json(toJsonSafe(result), { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
