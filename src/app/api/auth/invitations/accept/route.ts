import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  attachSessionCookie,
  handleApiError,
  SessionUser,
  signSessionToken,
} from "@/lib/auth/session";
import {
  acceptStaffInvitation,
  inspectStaffInvitation,
} from "@/services/saas/team-billing.service";

const AcceptSchema = z.object({
  token: z.string().min(20, "Token undangan tidak valid"),
  password: z.string().min(8, "Kata sandi minimal 8 karakter"),
});

export async function GET(req: NextRequest) {
  try {
    const rawToken = req.nextUrl.searchParams.get("token") ?? "";
    if (!rawToken) {
      return NextResponse.json({ error: "Token wajib diisi" }, { status: 400 });
    }
    const info = await inspectStaffInvitation(rawToken);
    return NextResponse.json({ invitation: info });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = AcceptSchema.parse(await req.json());
    const accepted = await acceptStaffInvitation({
      rawToken: body.token,
      password: body.password,
    });

    const sessionPayload: SessionUser = {
      userId: accepted.user.id,
      tenantId: accepted.tenant.id,
      tenantName: accepted.tenant.name,
      outletId: accepted.outletId,
      fullName: accepted.user.fullName,
      email: accepted.user.email,
      role: accepted.user.role,
      isSuperAdmin: false,
    };

    const jwt = await signSessionToken(sessionPayload);
    const res = NextResponse.json({ user: sessionPayload }, { status: 201 });
    attachSessionCookie(res, jwt);
    return res;
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
