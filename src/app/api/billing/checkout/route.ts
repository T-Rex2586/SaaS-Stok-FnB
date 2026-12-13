import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { toJsonSafe } from "@/lib/formatters";
import { createPlanUpgradeInvoice } from "@/services/saas/team-billing.service";

const CheckoutSchema = z.object({
  targetPlan: z.enum(["STARTER", "PRO"]),
  paymentMethod: z.enum(["QRIS", "VIRTUAL_ACCOUNT"]).default("QRIS"),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(["OWNER"]);
    const body = CheckoutSchema.parse(await req.json());

    const invoice = await createPlanUpgradeInvoice({
      tenantId: session.tenantId,
      actorUserId: session.userId,
      targetPlan: body.targetPlan,
      paymentMethod: body.paymentMethod,
    });

    return NextResponse.json(toJsonSafe({ invoice }), { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
