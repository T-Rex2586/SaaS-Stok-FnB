import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyPassword } from "@/lib/auth/password";
import {
  attachSessionCookie,
  SessionUser,
  signSessionToken,
} from "@/lib/auth/session";
import { adminPrisma } from "@/lib/db/prisma";

const LoginSchema = z.object({
  email: z.string().email("Format email tidak valid"),
  password: z.string().min(6, "Password minimal 6 karakter"),
});

export async function POST(req: NextRequest) {
  try {
    const body = LoginSchema.parse(await req.json());
    const user = await adminPrisma.user.findUnique({
      where: { email: body.email.toLowerCase().trim() },
      include: {
        tenant: {
          include: {
            outlets: { orderBy: { isDefault: "desc" } },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      return NextResponse.json(
        { error: "Email atau kata sandi salah." },
        { status: 401 }
      );
    }

    const valid = await verifyPassword(body.password, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Email atau kata sandi salah." },
        { status: 401 }
      );
    }

    if (user.tenant.isSuspended && !user.isSuperAdmin) {
      return NextResponse.json(
        {
          error: `Akses usaha ${user.tenant.name} sedang ditangguhkan: ${
            user.tenant.suspendedReason || "Hubungi tim dukungan HPPin."
          }`,
        },
        { status: 403 }
      );
    }

    const outletId =
      user.defaultOutletId ?? user.tenant.outlets[0]?.id ?? "";

    const sessionPayload: SessionUser = {
      userId: user.id,
      tenantId: user.tenantId,
      tenantName: user.tenant.name,
      outletId,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      isSuperAdmin: user.isSuperAdmin,
    };

    const token = await signSessionToken(sessionPayload);
    const res = NextResponse.json({ user: sessionPayload });
    attachSessionCookie(res, token);
    return res;
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: err.errors[0]?.message ?? "Input tidak valid" },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: "Gagal memproses masuk" },
      { status: 500 }
    );
  }
}
