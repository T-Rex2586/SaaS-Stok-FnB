import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  attachSessionCookie,
  handleApiError,
  SessionUser,
  signSessionToken,
} from "@/lib/auth/session";
import { registerNewTenantSelfService } from "@/services/saas/onboarding.service";

const RegisterSchema = z.object({
  businessName: z.string().min(2, "Nama usaha minimal 2 karakter"),
  outletName: z.string().optional(),
  outletAddress: z.string().optional(),
  businessPreset: z
    .enum(["WARUNG_AYAM", "KEDAI_KOPI", "WARUNG_NASI", "KOSONG"])
    .default("WARUNG_AYAM"),
  ownerName: z.string().min(2, "Nama lengkap minimal 2 karakter"),
  email: z.string().email("Format email tidak valid"),
  password: z.string().min(8, "Kata sandi minimal 8 karakter"),
});

export async function POST(req: NextRequest) {
  try {
    const body = RegisterSchema.parse(await req.json());
    const result = await registerNewTenantSelfService(body);

    const sessionPayload: SessionUser = {
      userId: result.user.id,
      tenantId: result.tenant.id,
      tenantName: result.tenant.name,
      outletId: result.outlet.id,
      fullName: result.user.fullName,
      email: result.user.email,
      role: "OWNER",
      isSuperAdmin: false,
    };

    const token = await signSessionToken(sessionPayload);
    const res = NextResponse.json(
      {
        user: sessionPayload,
        emailDelivery: {
          provider: result.emailDelivery.provider,
          previewUrl:
            process.env.NODE_ENV !== "production"
              ? result.emailDelivery.previewUrl
              : undefined,
        },
      },
      { status: 201 }
    );
    attachSessionCookie(res, token);
    return res;
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: err.errors[0]?.message ?? "Data pendaftaran belum lengkap" },
        { status: 400 }
      );
    }
    return handleApiError(err);
  }
}
