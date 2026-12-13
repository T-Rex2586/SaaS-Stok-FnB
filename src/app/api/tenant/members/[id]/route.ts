import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { toJsonSafe } from "@/lib/formatters";
import { toggleTeamMemberStatus } from "@/services/saas/team-billing.service";

const ToggleMemberSchema = z.object({
  isActive: z.boolean(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["OWNER"]);
    const { id } = await context.params;
    const body = ToggleMemberSchema.parse(await req.json());

    const updated = await toggleTeamMemberStatus({
      tenantId: session.tenantId,
      actorUserId: session.userId,
      targetUserId: id,
      isActive: body.isActive,
    });

    return NextResponse.json(toJsonSafe({ member: updated }));
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
