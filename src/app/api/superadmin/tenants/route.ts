import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireSuperAdmin } from "@/lib/auth/session";
import { toJsonSafe } from "@/lib/formatters";
import {
  getSuperAdminOverview,
  overrideTenantPlanByAdmin,
  setTenantSuspensionByAdmin,
} from "@/services/saas/superadmin.service";

const AdminActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("SET_SUSPENSION"),
    targetTenantId: z.string().uuid(),
    isSuspended: z.boolean(),
    reason: z.string().optional(),
  }),
  z.object({
    action: z.literal("OVERRIDE_PLAN"),
    targetTenantId: z.string().uuid(),
    planTier: z.enum(["FREE_TRIAL", "STARTER", "PRO"]),
  }),
]);

export async function GET() {
  try {
    await requireSuperAdmin();
    const overview = await getSuperAdminOverview();
    return NextResponse.json(toJsonSafe(overview));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireSuperAdmin();
    const body = AdminActionSchema.parse(await req.json());

    if (body.action === "SET_SUSPENSION") {
      const tenant = await setTenantSuspensionByAdmin({
        actorUserId: admin.userId,
        targetTenantId: body.targetTenantId,
        isSuspended: body.isSuspended,
        reason: body.reason,
      });
      return NextResponse.json(toJsonSafe({ tenant }));
    }

    const subscription = await overrideTenantPlanByAdmin({
      actorUserId: admin.userId,
      targetTenantId: body.targetTenantId,
      planTier: body.planTier,
    });
    return NextResponse.json(toJsonSafe({ subscription }));
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
