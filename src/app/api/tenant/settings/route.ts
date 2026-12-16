import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { toJsonSafe } from "@/lib/formatters";
import {
  getTenantSettingsAndBilling,
  updateTenantProfileSettings,
} from "@/services/saas/team-billing.service";
import { getTelegramLinkStatus } from "@/services/telegram/link.service";

const UpdateProfileSchema = z.object({
  name: z.string().min(2, "Nama usaha minimal 2 karakter"),
  defaultCostingMethod: z.enum(["WEIGHTED_AVG", "LAST_PRICE"]),
});

export async function GET() {
  try {
    const session = await requireSession();
    const overview = await getTenantSettingsAndBilling(session.tenantId);
    const telegram = await getTelegramLinkStatus(session.userId);
    return NextResponse.json(
      toJsonSafe({ ...overview, telegram: { ...telegram, botUsername: process.env.TELEGRAM_BOT_USERNAME ?? null } })
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireSession(["OWNER"]);
    const body = UpdateProfileSchema.parse(await req.json());
    const tenant = await updateTenantProfileSettings({
      tenantId: session.tenantId,
      actorUserId: session.userId,
      name: body.name,
      defaultCostingMethod: body.defaultCostingMethod,
    });
    return NextResponse.json(toJsonSafe({ tenant }));
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
