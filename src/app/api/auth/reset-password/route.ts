import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/auth/session";
import { resetPasswordWithToken } from "@/services/saas/onboarding.service";

const ResetSchema = z.object({
  token: z.string().min(20, "Token tidak valid"),
  newPassword: z.string().min(8, "Kata sandi baru minimal 8 karakter"),
});

export async function POST(req: NextRequest) {
  try {
    const body = ResetSchema.parse(await req.json());
    const result = await resetPasswordWithToken(body.token, body.newPassword);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
