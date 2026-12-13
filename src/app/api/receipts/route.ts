import { NextRequest, NextResponse } from "next/server";
import { ReceiptStatus } from "@prisma/client";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { withTenantRLS } from "@/lib/db/rls";

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession();
    const statusParam = req.nextUrl.searchParams.get("status") as ReceiptStatus | null;

    const receipts = await withTenantRLS(session.tenantId, (tx) =>
      tx.receipt.findMany({
        where: statusParam ? { status: statusParam } : undefined,
        include: {
          supplier: true,
          outlet: true,
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      })
    );

    return NextResponse.json({ receipts });
  } catch (err) {
    return handleApiError(err);
  }
}
