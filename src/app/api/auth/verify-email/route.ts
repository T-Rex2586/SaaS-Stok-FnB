import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/auth/session";
import { verifyEmailWithToken } from "@/services/saas/onboarding.service";

const VerifySchema = z.object({
  token: z.string().min(20, "Token verifikasi tidak valid"),
});

export async function POST(req: NextRequest) {
  try {
    const body = VerifySchema.parse(await req.json());
    const result = await verifyEmailWithToken(body.token);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
