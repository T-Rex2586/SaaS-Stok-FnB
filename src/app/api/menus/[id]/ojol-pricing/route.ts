import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  calculateOjolChannelPricing,
  DeliveryChannelCode,
  INDONESIAN_OJOL_PRESETS,
} from "@/domain/pricing/ojol-calculator";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { withTenantRLS } from "@/lib/db/rls";
import { toJsonSafe } from "@/lib/formatters";
import { recalculateMenuHppInTx } from "@/services/costing/hpp-recalc.service";
import { logTenantAuditInTx } from "@/services/saas/metering.service";

const ALL_CHANNELS: DeliveryChannelCode[] = ["GOFOOD", "GRABFOOD", "SHOPEEFOOD"];

const ChannelConfigSchema = z.object({
  channel: z.enum(["GOFOOD", "GRABFOOD", "SHOPEEFOOD"]),
  goalMode: z.enum(["MATCH_DINE_IN_PROFIT", "TARGET_NET_MARGIN"]),
  commissionPct: z.number().min(0).max(60),
  taxOnCommissionPct: z.number().min(0).max(30).default(0),
  fixedPlatformFeeRp: z.number().int().min(0).default(0),
  extraPackagingRp: z.number().int().min(0).default(0),
  merchantPromoPct: z.number().min(0).max(60).default(0),
  merchantPromoFixedRp: z.number().int().min(0).default(0),
  activeListedPriceRp: z.number().int().positive().nullable().optional(),
  isActive: z.boolean().optional().default(true),
});

const SaveOjolSchema = z.object({
  channels: z.array(ChannelConfigSchema).min(1).max(3),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;

    const data = await withTenantRLS(session.tenantId, async (tx) => {
      const hppSummary = await recalculateMenuHppInTx(tx, session.tenantId, id);
      if (!hppSummary) return null;

      const menu = await tx.menu.findUnique({
        where: { id },
        include: {
          channelPrices: true,
        },
      });
      if (!menu) return null;

      const savedMap = new Map(
        menu.channelPrices.map((c) => [c.channel as DeliveryChannelCode, c])
      );

      const channels = ALL_CHANNELS.map((chCode) => {
        const preset = INDONESIAN_OJOL_PRESETS[chCode];
        const saved = savedMap.get(chCode);

        const config = {
          channel: chCode,
          label: preset.label,
          notes: preset.notes,
          isSaved: Boolean(saved),
          isActive: saved ? saved.isActive : true,
          goalMode: saved ? saved.goalMode : ("MATCH_DINE_IN_PROFIT" as const),
          commissionPct: saved
            ? Number(saved.commissionPct)
            : preset.defaultCommissionPct,
          taxOnCommissionPct: saved
            ? Number(saved.taxOnCommissionPct)
            : preset.defaultTaxOnCommissionPct,
          fixedPlatformFeeRp: saved
            ? saved.fixedPlatformFeeRp
            : preset.defaultFixedFeeRp,
          extraPackagingRp: saved
            ? saved.extraPackagingRp
            : preset.defaultExtraPackagingRp,
          merchantPromoPct: saved ? Number(saved.merchantPromoPct) : 0,
          merchantPromoFixedRp: saved ? saved.merchantPromoFixedRp : 0,
          activeListedPriceRp: saved?.activeListedPriceRp ?? null,
        };

        const evaluation = calculateOjolChannelPricing({
          channel: chCode,
          baseHppRp: menu.cachedHpp,
          dineInPriceRp: menu.currentSellingPrice,
          targetNetMarginPct: Number(menu.targetMarginPct),
          goalMode: config.goalMode,
          commissionPct: config.commissionPct,
          taxOnCommissionPct: config.taxOnCommissionPct,
          fixedPlatformFeeRp: config.fixedPlatformFeeRp,
          extraPackagingRp: config.extraPackagingRp,
          merchantPromoPct: config.merchantPromoPct,
          merchantPromoFixedRp: config.merchantPromoFixedRp,
          activeListedPriceRp: config.activeListedPriceRp,
        });

        return {
          config,
          evaluation,
        };
      });

      return {
        menu: {
          id: menu.id,
          name: menu.name,
          cachedHpp: menu.cachedHpp,
          currentSellingPrice: menu.currentSellingPrice,
          targetMarginPct: Number(menu.targetMarginPct),
        },
        channels,
      };
    });

    if (!data) {
      return NextResponse.json({ error: "Menu tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json(toJsonSafe(data));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["OWNER"]);
    const { id } = await context.params;
    const body = SaveOjolSchema.parse(await req.json());

    const result = await withTenantRLS(session.tenantId, async (tx) => {
      const menu = await tx.menu.findUnique({ where: { id } });
      if (!menu) {
        throw new Error("Menu tidak ditemukan");
      }

      const savedChannels = [];
      for (const item of body.channels) {
        const evalCh = calculateOjolChannelPricing({
          channel: item.channel,
          baseHppRp: menu.cachedHpp,
          dineInPriceRp: menu.currentSellingPrice,
          targetNetMarginPct: Number(menu.targetMarginPct),
          goalMode: item.goalMode,
          commissionPct: item.commissionPct,
          taxOnCommissionPct: item.taxOnCommissionPct,
          fixedPlatformFeeRp: item.fixedPlatformFeeRp,
          extraPackagingRp: item.extraPackagingRp,
          merchantPromoPct: item.merchantPromoPct,
          merchantPromoFixedRp: item.merchantPromoFixedRp,
          activeListedPriceRp: item.activeListedPriceRp ?? null,
        });

        const basisBreakdown =
          evalCh.activeBreakdown ?? evalCh.recommendedBreakdown;

        const upserted = await tx.menuChannelPrice.upsert({
          where: {
            menuId_channel: {
              menuId: menu.id,
              channel: item.channel,
            },
          },
          update: {
            goalMode: item.goalMode,
            commissionPct: item.commissionPct,
            taxOnCommissionPct: item.taxOnCommissionPct,
            fixedPlatformFeeRp: item.fixedPlatformFeeRp,
            extraPackagingRp: item.extraPackagingRp,
            merchantPromoPct: item.merchantPromoPct,
            merchantPromoFixedRp: item.merchantPromoFixedRp,
            activeListedPriceRp: item.activeListedPriceRp ?? null,
            recommendedPriceRp: evalCh.psychologicalListedPriceRp,
            netPayoutRp: basisBreakdown.netPayoutToMerchantRp,
            netProfitRp: basisBreakdown.netProfitRp,
            isChannelMarginAlert: evalCh.isChannelMarginAlert,
            isActive: item.isActive,
          },
          create: {
            tenantId: session.tenantId,
            menuId: menu.id,
            channel: item.channel,
            goalMode: item.goalMode,
            commissionPct: item.commissionPct,
            taxOnCommissionPct: item.taxOnCommissionPct,
            fixedPlatformFeeRp: item.fixedPlatformFeeRp,
            extraPackagingRp: item.extraPackagingRp,
            merchantPromoPct: item.merchantPromoPct,
            merchantPromoFixedRp: item.merchantPromoFixedRp,
            activeListedPriceRp: item.activeListedPriceRp ?? null,
            recommendedPriceRp: evalCh.psychologicalListedPriceRp,
            netPayoutRp: basisBreakdown.netPayoutToMerchantRp,
            netProfitRp: basisBreakdown.netProfitRp,
            isChannelMarginAlert: evalCh.isChannelMarginAlert,
            isActive: item.isActive,
          },
        });

        savedChannels.push({
          record: upserted,
          evaluation: evalCh,
        });
      }

      await logTenantAuditInTx(tx, {
        tenantId: session.tenantId,
        actorUserId: session.userId,
        action: "OJOL_PRICING_UPDATED",
        entityType: "MENU",
        entityId: menu.id,
        metadata: {
          channels: body.channels.map((c) => c.channel),
        },
      });

      return savedChannels;
    });

    return NextResponse.json(toJsonSafe({ savedChannels: result }));
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0]?.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
