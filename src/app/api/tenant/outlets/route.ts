import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { toJsonSafe } from "@/lib/formatters";
import { createAdditionalOutlet } from "@/services/saas/team-billing.service";

const OutletSchema = z.object({
  name: z.string().min(2, "Nama cabang minimal 2 karakter"),
  address: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(["OWNER"]);
    const body = OutletSchema.parse(await req.json());
    const outlet = await createAdditionalOutlet({
      tenantId: session.tenantId,
      actorUserId: session.userId,
      name: body.name,
      address: body.address,
    });
    return NextResponse.json(toJsonSafe({ outlet }), { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
