import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { toJsonSafe } from "@/lib/formatters";
import { inviteStaffMember } from "@/services/saas/team-billing.service";

const InviteSchema = z.object({
  email: z.string().email("Format email tidak valid"),
  fullName: z.string().min(2, "Nama staf minimal 2 karakter"),
  role: z.enum(["OWNER", "STAFF"]).default("STAFF"),
  outletId: z.string().uuid().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(["OWNER"]);
    const body = InviteSchema.parse(await req.json());
    const created = await inviteStaffMember({
      tenantId: session.tenantId,
      actorUserId: session.userId,
      inviterName: session.fullName,
      tenantName: session.tenantName,
      email: body.email,
      fullName: body.fullName,
      role: body.role,
      outletId: body.outletId,
    });

    return NextResponse.json(
      toJsonSafe({
        invitation: created.invitation,
        emailDelivery: {
          provider: created.emailDelivery.provider,
          previewUrl:
            process.env.NODE_ENV !== "production"
              ? created.emailDelivery.previewUrl
              : undefined,
        },
      }),
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
