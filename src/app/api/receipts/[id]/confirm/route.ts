import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { toJsonSafe } from "@/lib/formatters";
import { confirmReceiptToStock } from "@/services/inventory/stock.service";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["OWNER", "STAFF"]);
    const { id } = await context.params;

    const result = await confirmReceiptToStock({
      tenantId: session.tenantId,
      receiptId: id,
      outletId: session.outletId,
    });

    return NextResponse.json(toJsonSafe(result));
  } catch (err) {
    return handleApiError(err);
  }
}
