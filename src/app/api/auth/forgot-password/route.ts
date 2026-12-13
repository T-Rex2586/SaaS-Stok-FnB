import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkSlidingWindowRateLimit } from "@/domain/saas/plans";
import { handleApiError } from "@/lib/auth/session";
import { requestPasswordReset } from "@/services/saas/onboarding.service";

const ForgotSchema = z.object({
  email: z.string().email("Masukkan alamat email yang valid"),
});

export async function POST(req: NextRequest) {
  try {
    const body = ForgotSchema.parse(await req.json());
    const rate = checkSlidingWindowRateLimit(
      `forgot:${body.email.toLowerCase()}`,
      3,
      10 * 60_000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Terlalu banyak permintaan. Coba kembali beberapa menit lagi." },
        { status: 429 }
      );
    }

    const res = await requestPasswordReset(body.email);
    return NextResponse.json(res);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
