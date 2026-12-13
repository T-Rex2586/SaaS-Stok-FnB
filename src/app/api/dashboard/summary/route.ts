import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { toJsonSafe } from "@/lib/formatters";
import { getDashboardAnalytics } from "@/services/dashboard/dashboard.service";

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession();
    const rawDays = Number(req.nextUrl.searchParams.get("days"));
    const days: 30 | 90 = rawDays === 90 ? 90 : 30;

    const summary = await getDashboardAnalytics(session.tenantId, days);
    return NextResponse.json(toJsonSafe(summary));
  } catch (err) {
    return handleApiError(err);
  }
}
