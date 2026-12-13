import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { withTenantRLS } from "@/lib/db/rls";
import { toJsonSafe } from "@/lib/formatters";
import { recalculateMenuHppInTx } from "@/services/costing/hpp-recalc.service";

const CreateMenuSchema = z.object({
  name: z.string().min(2, "Nama menu minimal 2 karakter"),
  category: z.string().optional(),
  currentSellingPrice: z.number().int().positive(),
  targetMarginPct: z.number().min(1).max(95).default(45),
});

export async function GET() {
  try {
    const session = await requireSession();
    const menus = await withTenantRLS(session.tenantId, (tx) =>
      tx.menu.findMany({
        include: {
          recipe: {
            include: {
              items: { include: { ingredient: true } },
            },
          },
          overheadCosts: { where: { isActive: true } },
          channelPrices: { where: { isActive: true }, orderBy: { channel: "asc" } },
        },
        orderBy: { name: "asc" },
      })
    );

    return NextResponse.json(toJsonSafe({ menus }));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(["OWNER"]);
    const body = CreateMenuSchema.parse(await req.json());

    const created = await withTenantRLS(session.tenantId, async (tx) => {
      const menu = await tx.menu.create({
        data: {
          tenantId: session.tenantId,
          name: body.name.trim(),
          category: body.category?.trim() || null,
          currentSellingPrice: body.currentSellingPrice,
          targetMarginPct: body.targetMarginPct,
          recipe: {
            create: {
              tenantId: session.tenantId,
              portionYield: 1,
            },
          },
        },
      });
      await recalculateMenuHppInTx(tx, session.tenantId, menu.id);
      return tx.menu.findUnique({
        where: { id: menu.id },
        include: { recipe: true },
      });
    });

    return NextResponse.json(toJsonSafe({ menu: created }), { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
