import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { withTenantRLS } from "@/lib/db/rls";
import { toJsonSafe } from "@/lib/formatters";
import { markInvoicePaidAndActivate } from "@/services/saas/team-billing.service";

const WebhookSchema = z.object({
  invoiceId: z.string().uuid("ID tagihan tidak valid"),
  externalRef: z.string().optional(),
});

// Accepts signed payment gateway callbacks via x-webhook-secret,
// or authenticated Owner sandbox confirmation in non-production environments.
export async function POST(req: NextRequest) {
  try {
    const body = WebhookSchema.parse(await req.json());
    const providedSecret = req.headers.get("x-webhook-secret");
    const expectedSecret = process.env.BILLING_WEBHOOK_SECRET?.trim();

    const validWebhookHeader =
      Boolean(expectedSecret) && providedSecret === expectedSecret;

    if (!validWebhookHeader) {
      if (process.env.NODE_ENV === "production") {
        return NextResponse.json(
          { error: "Tanda tangan webhook pembayaran tidak valid." },
          { status: 401 }
        );
      }

      const session = await requireSession(["OWNER"]);
      const owned = await withTenantRLS(session.tenantId, (tx) =>
        tx.billingInvoice.findUnique({ where: { id: body.invoiceId } })
      );
      if (!owned) {
        return NextResponse.json(
          { error: "Tagihan tidak ditemukan pada usaha Anda." },
          { status: 404 }
        );
      }
    }

    const activated = await markInvoicePaidAndActivate({
      invoiceId: body.invoiceId,
      externalRef: body.externalRef,
    });

    return NextResponse.json(toJsonSafe(activated));
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
