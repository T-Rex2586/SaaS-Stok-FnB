"use client";

import { useEffect, useMemo, useState } from "react";
import { Bike, Check, Save } from "lucide-react";
import {
  calculateOjolChannelPricing,
  DeliveryChannelCode,
  INDONESIAN_OJOL_PRESETS,
  OjolPricingGoalMode,
} from "@/domain/pricing/ojol-calculator";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatRupiah } from "@/lib/formatters";

interface ChannelDraftConfig {
  channel: DeliveryChannelCode;
  label: string;
  notes: string;
  isSaved: boolean;
  isActive: boolean;
  goalMode: OjolPricingGoalMode;
  commissionPct: number;
  taxOnCommissionPct: number;
  fixedPlatformFeeRp: number;
  extraPackagingRp: number;
  merchantPromoPct: number;
  merchantPromoFixedRp: number;
  activeListedPriceRp: number | null;
}

const CHANNEL_ORDER: DeliveryChannelCode[] = [
  "GOFOOD",
  "GRABFOOD",
  "SHOPEEFOOD",
];

function buildInitialChannels(): Record<DeliveryChannelCode, ChannelDraftConfig> {
  return {
    GOFOOD: {
      channel: "GOFOOD",
      label: INDONESIAN_OJOL_PRESETS.GOFOOD.label,
      notes: INDONESIAN_OJOL_PRESETS.GOFOOD.notes,
      isSaved: false,
      isActive: true,
      goalMode: "MATCH_DINE_IN_PROFIT",
      commissionPct: INDONESIAN_OJOL_PRESETS.GOFOOD.defaultCommissionPct,
      taxOnCommissionPct: INDONESIAN_OJOL_PRESETS.GOFOOD.defaultTaxOnCommissionPct,
      fixedPlatformFeeRp: INDONESIAN_OJOL_PRESETS.GOFOOD.defaultFixedFeeRp,
      extraPackagingRp: INDONESIAN_OJOL_PRESETS.GOFOOD.defaultExtraPackagingRp,
      merchantPromoPct: 0,
      merchantPromoFixedRp: 0,
      activeListedPriceRp: null,
    },
    GRABFOOD: {
      channel: "GRABFOOD",
      label: INDONESIAN_OJOL_PRESETS.GRABFOOD.label,
      notes: INDONESIAN_OJOL_PRESETS.GRABFOOD.notes,
      isSaved: false,
      isActive: true,
      goalMode: "MATCH_DINE_IN_PROFIT",
      commissionPct: INDONESIAN_OJOL_PRESETS.GRABFOOD.defaultCommissionPct,
      taxOnCommissionPct: INDONESIAN_OJOL_PRESETS.GRABFOOD.defaultTaxOnCommissionPct,
      fixedPlatformFeeRp: INDONESIAN_OJOL_PRESETS.GRABFOOD.defaultFixedFeeRp,
      extraPackagingRp: INDONESIAN_OJOL_PRESETS.GRABFOOD.defaultExtraPackagingRp,
      merchantPromoPct: 0,
      merchantPromoFixedRp: 0,
      activeListedPriceRp: null,
    },
    SHOPEEFOOD: {
      channel: "SHOPEEFOOD",
      label: INDONESIAN_OJOL_PRESETS.SHOPEEFOOD.label,
      notes: INDONESIAN_OJOL_PRESETS.SHOPEEFOOD.notes,
      isSaved: false,
      isActive: true,
      goalMode: "MATCH_DINE_IN_PROFIT",
      commissionPct: INDONESIAN_OJOL_PRESETS.SHOPEEFOOD.defaultCommissionPct,
      taxOnCommissionPct:
        INDONESIAN_OJOL_PRESETS.SHOPEEFOOD.defaultTaxOnCommissionPct,
      fixedPlatformFeeRp: INDONESIAN_OJOL_PRESETS.SHOPEEFOOD.defaultFixedFeeRp,
      extraPackagingRp: INDONESIAN_OJOL_PRESETS.SHOPEEFOOD.defaultExtraPackagingRp,
      merchantPromoPct: 0,
      merchantPromoFixedRp: 0,
      activeListedPriceRp: null,
    },
  };
}

export function OjolPricingPanel({
  menuId,
  baseHppRp,
  dineInPriceRp,
  targetMarginPct,
}: {
  menuId: string;
  baseHppRp: number;
  dineInPriceRp: number;
  targetMarginPct: number;
}) {
  const [configs, setConfigs] = useState<
    Record<DeliveryChannelCode, ChannelDraftConfig>
  >(buildInitialChannels);
  const [selectedChannel, setSelectedChannel] =
    useState<DeliveryChannelCode>("GOFOOD");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function fetchChannelConfigs() {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/menus/${menuId}/ojol-pricing`);
      const json = await res.json();
      if (!res.ok) {
        setLoadError(json.error || "Gagal memuat konfigurasi harga ojol.");
        return;
      }
      const next = buildInitialChannels();
      for (const item of json.channels ?? []) {
        const ch = item.config.channel as DeliveryChannelCode;
        if (next[ch]) {
          next[ch] = item.config;
        }
      }
      setConfigs(next);
    } catch {
      setLoadError("Tidak dapat terhubung ke layanan kalkulator ojol.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchChannelConfigs();
  }, [menuId]);

  const evaluations = useMemo(() => {
    const map = {} as Record<
      DeliveryChannelCode,
      ReturnType<typeof calculateOjolChannelPricing>
    >;
    for (const code of CHANNEL_ORDER) {
      const cfg = configs[code];
      map[code] = calculateOjolChannelPricing({
        channel: code,
        baseHppRp,
        dineInPriceRp,
        targetNetMarginPct: targetMarginPct,
        goalMode: cfg.goalMode,
        commissionPct: cfg.commissionPct,
        taxOnCommissionPct: cfg.taxOnCommissionPct,
        fixedPlatformFeeRp: cfg.fixedPlatformFeeRp,
        extraPackagingRp: cfg.extraPackagingRp,
        merchantPromoPct: cfg.merchantPromoPct,
        merchantPromoFixedRp: cfg.merchantPromoFixedRp,
        activeListedPriceRp: cfg.activeListedPriceRp,
      });
    }
    return map;
  }, [configs, baseHppRp, dineInPriceRp, targetMarginPct]);

  function updateChannel(
    code: DeliveryChannelCode,
    patch: Partial<ChannelDraftConfig>
  ) {
    setConfigs((prev) => ({
      ...prev,
      [code]: {
        ...prev[code],
        ...patch,
      },
    }));
  }

  async function persistAllChannels(
    overrideConfigs?: Record<DeliveryChannelCode, ChannelDraftConfig>
  ) {
    const source = overrideConfigs ?? configs;
    setSaving(true);
    setSaveError(null);
    setFeedback(null);
    try {
      const payload = CHANNEL_ORDER.map((code) => {
        const c = source[code];
        return {
          channel: c.channel,
          goalMode: c.goalMode,
          commissionPct: Number(c.commissionPct),
          taxOnCommissionPct: Number(c.taxOnCommissionPct),
          fixedPlatformFeeRp: Math.max(0, Math.round(c.fixedPlatformFeeRp)),
          extraPackagingRp: Math.max(0, Math.round(c.extraPackagingRp)),
          merchantPromoPct: Number(c.merchantPromoPct),
          merchantPromoFixedRp: Math.max(0, Math.round(c.merchantPromoFixedRp)),
          activeListedPriceRp:
            c.activeListedPriceRp && c.activeListedPriceRp > 0
              ? Math.round(c.activeListedPriceRp)
              : null,
          isActive: c.isActive,
        };
      });

      const res = await fetch(`/api/menus/${menuId}/ojol-pricing`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channels: payload }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSaveError(
          json.error || "Gagal menyimpan harga channel ojol (khusus Owner)."
        );
        return;
      }
      setFeedback(
        "Konfigurasi harga GoFood, GrabFood, dan ShopeeFood berhasil disimpan. Sistem akan otomatis mengecek ulang laba ojol saat harga bahan naik."
      );
      await fetchChannelConfigs();
    } catch {
      setSaveError("Koneksi ke server terputus saat menyimpan harga ojol.");
    } finally {
      setSaving(false);
    }
  }

  function applyRecommendedToActive(code: DeliveryChannelCode) {
    const recPrice = evaluations[code].psychologicalListedPriceRp;
    const next = {
      ...configs,
      [code]: {
        ...configs[code],
        activeListedPriceRp: recPrice,
        isSaved: true,
      },
    };
    setConfigs(next);
    persistAllChannels(next);
  }

  if (loading) {
    return (
      <Card id="ojol-calculator" className="p-5 text-sm text-slate-700">
        Memuat parameter komisi GoFood, GrabFood, dan ShopeeFood...
      </Card>
    );
  }

  if (loadError) {
    return (
      <Card
        id="ojol-calculator"
        className="p-5 border-rose-600/50 bg-rose-50 space-y-3"
      >
        <p className="text-sm font-bold text-rose-900">{loadError}</p>
        <Button type="button" variant="outline" onClick={fetchChannelConfigs}>
          Muat Ulang Kalkulator Ojol
        </Button>
      </Card>
    );
  }

  const activeCfg = configs[selectedChannel];
  const activeEval = evaluations[selectedChannel];
  const dineInProfit = Math.max(0, dineInPriceRp - baseHppRp);

  return (
    <Card id="ojol-calculator" className="p-5 sm:p-6 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Bike className="h-5 w-5 text-emerald-700" aria-hidden={true} />
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              4. Kalkulator Harga Aplikasi Ojol (GoFood, GrabFood, ShopeeFood)
            </h2>
          </div>
          <p className="text-xs text-slate-600">
            Hitung harga tayang pesan-antar agar komisi platform (20% hingga 30%), PPN komisi, kemasan ekstra, dan promo diskon toko tidak memakan laba warung Anda.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => persistAllChannels()}
          disabled={saving}
        >
          <Save className="h-4 w-4" aria-hidden={true} />
          {saving ? "Menyimpan..." : "Simpan Semua Channel"}
        </Button>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-600/50 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900"
        >
          {feedback}
        </div>
      )}
      {saveError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-600/50 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
        >
          {saveError}
        </div>
      )}

      {/* Baris Perbandingan Lintas Channel */}
      <div className="overflow-x-auto rounded-xl border border-slate-300">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-300 bg-slate-100 text-slate-800">
            <tr>
              <th className="px-3.5 py-2.5 font-bold">Channel Jualan</th>
              <th className="px-3.5 py-2.5 font-bold">Potongan Efektif</th>
              <th className="px-3.5 py-2.5 font-bold">Harga Tayang Saat Ini</th>
              <th className="px-3.5 py-2.5 font-bold">Rekomendasi Aman</th>
              <th className="px-3.5 py-2.5 font-bold">Laba Bersih / Porsi</th>
              <th className="px-3.5 py-2.5 font-bold">Status Margin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white">
            <tr className="bg-slate-50/70">
              <td className="px-3.5 py-2.5 font-bold text-slate-900">
                Makan di Tempat (Acuan)
              </td>
              <td className="px-3.5 py-2.5 ledger-num text-slate-600">0%</td>
              <td className="px-3.5 py-2.5 ledger-num font-bold text-slate-900">
                {formatRupiah(dineInPriceRp)}
              </td>
              <td className="px-3.5 py-2.5 ledger-num text-slate-600">
                {formatRupiah(dineInPriceRp)}
              </td>
              <td className="px-3.5 py-2.5 ledger-num font-bold text-emerald-800">
                {formatRupiah(dineInProfit)}
              </td>
              <td className="px-3.5 py-2.5">
                <Badge tone="neutral">Acuan Warung</Badge>
              </td>
            </tr>

            {CHANNEL_ORDER.map((code) => {
              const cfg = configs[code];
              const ev = evaluations[code];
              const shownProfit = ev.activeBreakdown
                ? ev.activeBreakdown.netProfitRp
                : ev.recommendedBreakdown.netProfitRp;
              return (
                <tr
                  key={code}
                  className={
                    selectedChannel === code ? "bg-emerald-50/40" : ""
                  }
                >
                  <td className="px-3.5 py-2.5 font-bold text-slate-900">
                    <button
                      type="button"
                      onClick={() => setSelectedChannel(code)}
                      className="underline decoration-slate-400 hover:text-emerald-800"
                    >
                      {cfg.label}
                    </button>
                  </td>
                  <td className="px-3.5 py-2.5 ledger-num text-slate-700">
                    {ev.effectiveCommissionRatePct}%
                    {cfg.merchantPromoPct > 0
                      ? ` + Promo ${cfg.merchantPromoPct}%`
                      : ""}
                  </td>
                  <td className="px-3.5 py-2.5 ledger-num font-semibold text-slate-900">
                    {cfg.activeListedPriceRp
                      ? formatRupiah(cfg.activeListedPriceRp)
                      : "Belum diisi"}
                  </td>
                  <td className="px-3.5 py-2.5 ledger-num font-bold text-emerald-800">
                    {formatRupiah(ev.psychologicalListedPriceRp)}
                  </td>
                  <td
                    className={`px-3.5 py-2.5 ledger-num font-bold ${
                      shownProfit < dineInProfit - 250
                        ? "text-rose-700"
                        : "text-emerald-800"
                    }`}
                  >
                    {formatRupiah(shownProfit)}
                  </td>
                  <td className="px-3.5 py-2.5">
                    {!cfg.activeListedPriceRp ? (
                      <Badge tone="info">Simulasi</Badge>
                    ) : ev.isChannelMarginAlert ? (
                      <Badge tone="danger">Laba Terpotong</Badge>
                    ) : (
                      <Badge tone="success">Laba Aman</Badge>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pemilih Tab Channel */}
      <div
        role="tablist"
        aria-label="Pilih platform pesan-antar"
        className="flex flex-wrap gap-2 border-b border-slate-300 pb-3"
      >
        {CHANNEL_ORDER.map((code) => {
          const isSelected = selectedChannel === code;
          const ev = evaluations[code];
          return (
            <button
              key={code}
              role="tab"
              type="button"
              aria-selected={isSelected}
              onClick={() => setSelectedChannel(code)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
                isSelected
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-slate-400 bg-white text-slate-800 hover:bg-slate-100"
              }`}
            >
              <span>{configs[code].label}</span>
              <span
                className={`ledger-num rounded px-1.5 py-0.5 text-[11px] ${
                  isSelected
                    ? "bg-emerald-900/50 text-white"
                    : ev.isChannelMarginAlert
                      ? "bg-rose-100 text-rose-800"
                      : "bg-slate-100 text-slate-700"
                }`}
              >
                {formatRupiah(ev.psychologicalListedPriceRp)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Meja Kerja 2 Kolom: Input Skema Potongan vs Nota Pencairan */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <p className="text-xs text-slate-600">{activeCfg.notes}</p>

          <div>
            <label
              htmlFor={`goal-${selectedChannel}`}
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              Target Penentuan Harga {activeCfg.label}
            </label>
            <select
              id={`goal-${selectedChannel}`}
              value={activeCfg.goalMode}
              onChange={(e) =>
                updateChannel(selectedChannel, {
                  goalMode: e.target.value as OjolPricingGoalMode,
                })
              }
              className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm font-medium text-slate-900"
            >
              <option value="MATCH_DINE_IN_PROFIT">
                Samakan Laba Rupiah dengan Makan di Tempat ({formatRupiah(dineInProfit)}/porsi)
              </option>
              <option value="TARGET_NET_MARGIN">
                Kejar Target Margin Bersih ({targetMarginPct}%) dari Dana Cair
              </option>
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`comm-${selectedChannel}`}
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Komisi Platform (%)
              </label>
              <input
                id={`comm-${selectedChannel}`}
                type="number"
                step="0.5"
                min={0}
                max={60}
                value={activeCfg.commissionPct}
                onChange={(e) =>
                  updateChannel(selectedChannel, {
                    commissionPct: Number(e.target.value),
                  })
                }
                className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm ledger-num"
              />
            </div>

            <div>
              <label
                htmlFor={`tax-${selectedChannel}`}
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                PPN atas Komisi Platform (%)
              </label>
              <div className="flex gap-2">
                <input
                  id={`tax-${selectedChannel}`}
                  type="number"
                  step="1"
                  min={0}
                  max={30}
                  value={activeCfg.taxOnCommissionPct}
                  onChange={(e) =>
                    updateChannel(selectedChannel, {
                      taxOnCommissionPct: Number(e.target.value),
                    })
                  }
                  className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm ledger-num"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateChannel(selectedChannel, {
                      taxOnCommissionPct:
                        activeCfg.taxOnCommissionPct === 11 ? 0 : 11,
                    })
                  }
                >
                  {activeCfg.taxOnCommissionPct === 11 ? "Tanpa PPN" : "PPN 11%"}
                </Button>
              </div>
            </div>

            <div>
              <label
                htmlFor={`fixfee-${selectedChannel}`}
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Biaya Jasa Tetap / Porsi (Rp)
              </label>
              <input
                id={`fixfee-${selectedChannel}`}
                type="number"
                step="100"
                min={0}
                value={activeCfg.fixedPlatformFeeRp}
                onChange={(e) =>
                  updateChannel(selectedChannel, {
                    fixedPlatformFeeRp: Number(e.target.value),
                  })
                }
                className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm ledger-num"
              />
            </div>

            <div>
              <label
                htmlFor={`pack-${selectedChannel}`}
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Kemasan Ekstra Ojol / Porsi (Rp)
              </label>
              <input
                id={`pack-${selectedChannel}`}
                type="number"
                step="100"
                min={0}
                value={activeCfg.extraPackagingRp}
                onChange={(e) =>
                  updateChannel(selectedChannel, {
                    extraPackagingRp: Number(e.target.value),
                  })
                }
                className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm ledger-num"
              />
            </div>

            <div>
              <label
                htmlFor={`promopct-${selectedChannel}`}
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Subsidi Diskon Toko (%)
              </label>
              <input
                id={`promopct-${selectedChannel}`}
                type="number"
                step="1"
                min={0}
                max={60}
                value={activeCfg.merchantPromoPct}
                onChange={(e) =>
                  updateChannel(selectedChannel, {
                    merchantPromoPct: Number(e.target.value),
                  })
                }
                className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm ledger-num"
              />
            </div>

            <div>
              <label
                htmlFor={`promorp-${selectedChannel}`}
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Potongan Voucher Toko (Rp)
              </label>
              <input
                id={`promorp-${selectedChannel}`}
                type="number"
                step="500"
                min={0}
                value={activeCfg.merchantPromoFixedRp}
                onChange={(e) =>
                  updateChannel(selectedChannel, {
                    merchantPromoFixedRp: Number(e.target.value),
                  })
                }
                className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm ledger-num"
              />
            </div>
          </div>

          <div className="receipt-rule pt-3">
            <label
              htmlFor={`listed-${selectedChannel}`}
              className="block text-xs font-bold text-slate-800 mb-1"
            >
              Harga Tayang Aktual di Aplikasi {activeCfg.label} Saat Ini (Rp, Opsional)
            </label>
            <input
              id={`listed-${selectedChannel}`}
              type="number"
              step="500"
              min={0}
              value={activeCfg.activeListedPriceRp ?? ""}
              onChange={(e) =>
                updateChannel(selectedChannel, {
                  activeListedPriceRp: e.target.value
                    ? Number(e.target.value)
                    : null,
                })
              }
              placeholder="Isi harga yang sedang tayang di aplikasi untuk cek kebocoran"
              className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm ledger-num font-semibold"
            />
          </div>
        </div>

        {/* Kolom Kanan: Rincian Nota Pencairan Bersih */}
        <div className="lg:col-span-5">
          <div className="rounded-xl border border-slate-400 bg-slate-50 p-4 sm:p-5 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-xs font-bold text-slate-600 block">
                  Rekomendasi Harga Tayang {activeCfg.label}
                </span>
                <span className="ledger-num text-2xl font-bold text-emerald-800">
                  {formatRupiah(activeEval.psychologicalListedPriceRp)}
                </span>
              </div>
              <Badge tone="success">
                Markup +{activeEval.markupVsDineInPct}% ({formatRupiah(activeEval.markupVsDineInRp)})
              </Badge>
            </div>

            <div className="receipt-rule pt-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-700">
                <span>Harga tayang ke pembeli</span>
                <span className="ledger-num font-semibold text-slate-900">
                  {formatRupiah(activeEval.recommendedBreakdown.listedPriceRp)}
                </span>
              </div>
              <div className="flex justify-between text-rose-800">
                <span>
                  (-) Komisi efektif ({activeEval.effectiveCommissionRatePct}%)
                </span>
                <span className="ledger-num">
                  -{formatRupiah(activeEval.recommendedBreakdown.platformCommissionRp)}
                </span>
              </div>
              {activeEval.recommendedBreakdown.fixedPlatformFeeRp > 0 && (
                <div className="flex justify-between text-rose-800">
                  <span>(-) Biaya jasa platform</span>
                  <span className="ledger-num">
                    -{formatRupiah(activeEval.recommendedBreakdown.fixedPlatformFeeRp)}
                  </span>
                </div>
              )}
              {activeEval.recommendedBreakdown.merchantPromoDiscountRp > 0 && (
                <div className="flex justify-between text-rose-800">
                  <span>(-) Subsidi promo toko</span>
                  <span className="ledger-num">
                    -{formatRupiah(activeEval.recommendedBreakdown.merchantPromoDiscountRp)}
                  </span>
                </div>
              )}

              <div className="receipt-rule pt-2 flex justify-between font-bold text-slate-900">
                <span>(=) Dana Cair Bersih ke Warung</span>
                <span className="ledger-num">
                  {formatRupiah(
                    activeEval.recommendedBreakdown.netPayoutToMerchantRp
                  )}
                </span>
              </div>

              <div className="flex justify-between text-slate-700">
                <span>
                  (-) HPP resep + kemasan ekstra ({formatRupiah(activeCfg.extraPackagingRp)})
                </span>
                <span className="ledger-num">
                  -{formatRupiah(activeEval.effectiveChannelHppRp)}
                </span>
              </div>

              <div className="receipt-rule pt-2 flex justify-between text-sm font-bold text-emerald-800">
                <span>(=) Laba Bersih per Porsi</span>
                <span className="ledger-num">
                  {formatRupiah(activeEval.recommendedBreakdown.netProfitRp)} (
                  {activeEval.recommendedBreakdown.netMarginOnPayoutPct}%)
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 flex justify-between">
              <span>Batas Harga Impas (Laba Rp0):</span>
              <strong className="ledger-num text-slate-900">
                {formatRupiah(activeEval.breakEvenListedPriceRp)}
              </strong>
            </div>

            {activeEval.activeBreakdown && (
              <div
                className={`rounded-lg border p-3 text-xs space-y-1 ${
                  activeEval.isChannelMarginAlert
                    ? "border-rose-600/50 bg-rose-50 text-rose-900"
                    : "border-emerald-600/50 bg-emerald-50 text-emerald-900"
                }`}
              >
                <div className="font-bold">
                  Evaluasi Harga Tayang Saat Ini (
                  <span className="ledger-num">
                    {formatRupiah(activeEval.activeBreakdown.listedPriceRp)}
                  </span>
                  ):
                </div>
                <p>
                  Dana cair{" "}
                  <strong className="ledger-num">
                    {formatRupiah(activeEval.activeBreakdown.netPayoutToMerchantRp)}
                  </strong>{" "}
                  menghasilkan laba bersih{" "}
                  <strong className="ledger-num">
                    {formatRupiah(activeEval.activeBreakdown.netProfitRp)}/porsi
                  </strong>{" "}
                  {activeEval.isChannelMarginAlert
                    ? `(tergerus dibanding laba makan di tempat ${formatRupiah(dineInProfit)}).`
                    : "(sudah menutup target laba usaha)."}
                </p>
              </div>
            )}

            <Button
              type="button"
              className="w-full"
              disabled={saving}
              onClick={() => applyRecommendedToActive(selectedChannel)}
            >
              <Check className="h-4 w-4" aria-hidden={true} />
              Gunakan {formatRupiah(activeEval.psychologicalListedPriceRp)} sebagai Harga {activeCfg.label}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
