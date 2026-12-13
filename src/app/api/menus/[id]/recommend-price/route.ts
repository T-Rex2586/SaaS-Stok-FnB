import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { calculatePriceRecommendation } from "@/domain/pricing/recommender";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { withTenantRLS } from "@/lib/db/rls";
import { toJsonSafe } from "@/lib/formatters";
import { recalculateMenuHppInTx } from "@/services/costing/hpp-recalc.service";
import { generatePricingExplanation } from "@/services/pricing/pricing-advisor.service";

const RecommendRequestSchema = z.object({
  targetMarginPct: z.number().min(1).max(92),
  competitorPrice: z.number().int().positive().nullable().optional(),
  fixedMonthlyCost: z.number().int().positive().nullable().optional(),
  applyRecommendedPrice: z.boolean().optional().default(false),
  overrideSellingPrice: z.number().int().positive().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["OWNER"]);
    const { id } = await context.params;
    const body = RecommendRequestSchema.parse(await req.json());

    const menuInfo = await withTenantRLS(session.tenantId, async (tx) => {
      const hppSummary = await recalculateMenuHppInTx(tx, session.tenantId, id);
      if (!hppSummary) return null;
      return hppSummary;
    });

    if (!menuInfo) {
      return NextResponse.json({ error: "Menu tidak ditemukan" }, { status: 404 });
    }

    const recResult = calculatePriceRecommendation({
      hppPerPortion: menuInfo.newHpp,
      currentSellingPrice: menuInfo.sellingPrice,
      targetMarginPct: body.targetMarginPct,
      competitorPrice: body.competitorPrice ?? null,
      fixedMonthlyCost: body.fixedMonthlyCost ?? null,
    });

    const explanation = await generatePricingExplanation(
      menuInfo.menuName,
      recResult
    );

    const saved = await withTenantRLS(session.tenantId, async (tx) => {
      const createdRec = await tx.priceRecommendation.create({
        data: {
          tenantId: session.tenantId,
          menuId: id,
          hppSnapshot: recResult.hppPerPortion,
          targetMarginPct: recResult.targetMarginPct,
          competitorPrice: recResult.competitorPrice,
          rawRecommendedPrice: recResult.rawRecommendedPrice,
          psychologicalPrice: recResult.psychologicalPrice,
          actualMarginPct: recResult.actualMarginPct,
          breakEvenPrice: recResult.breakEvenPrice,
          fixedMonthlyCost: recResult.fixedMonthlyCost,
          breakEvenMonthlyPortions: recResult.breakEvenMonthlyPortions,
          explanation,
        },
      });

      if (body.applyRecommendedPrice) {
        const priceToApply =
          body.overrideSellingPrice ?? recResult.psychologicalPrice;
        await tx.menu.update({
          where: { id },
          data: {
            currentSellingPrice: priceToApply,
            targetMarginPct: body.targetMarginPct,
          },
        });
        await recalculateMenuHppInTx(tx, session.tenantId, id);
      }

      return createdRec;
    });

    return NextResponse.json(
      toJsonSafe({
        recommendation: recResult,
        explanation,
        savedRecord: saved,
      })
    );
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
