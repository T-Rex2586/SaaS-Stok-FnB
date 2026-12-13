"use client";

import { use, useEffect, useState } from "react";
import {
  Calculator,
  Plus,
  Save,
  Sliders,
  Trash2,
} from "lucide-react";
import { OjolPricingPanel } from "@/components/pricing/ojol-pricing-panel";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatRupiah } from "@/lib/formatters";

interface MasterIng {
  id: string;
  name: string;
  baseUnit: "g" | "ml" | "pcs";
  units: Array<{ unitName: string; toBaseFactor: string | number }>;
}

interface EditableRecipeItem {
  ingredientId: string;
  displayQty: number;
  displayUnit: string;
  yieldPct: number;
}

interface EditableOverhead {
  name: string;
  amountPerPortion: number;
}

interface HppSummaryData {
  newHpp: number;
  sellingPrice: number;
  currentMarginPct: number;
  targetMarginPct: number;
  isMarginAlert: boolean;
  breakdown: {
    ingredientCostPerPortion: number;
    overheadCostPerPortion: number;
    totalHppPerPortion: number;
    itemBreakdowns: Array<{
      ingredientId: string;
      ingredientName: string;
      costPerPortionRupiah: number;
      grossQtyPerPortion: number;
      baseUnit: string;
    }>;
  };
}

interface RecommendationView {
  psychologicalPrice: number;
  rawRecommendedPrice: number;
  actualMarginPct: number;
  profitPerPortion: number;
  breakEvenPrice: number;
  breakEvenMonthlyPortions: number | null;
  tierOptions: Array<{
    label: string;
    price: number;
    marginPct: number;
    profitPerPortion: number;
  }>;
  explanation: string;
}

interface SimulationView {
  baselineHpp: number;
  simulatedHpp: number;
  hppDeltaRp: number;
  simulatedMarginPctAtCurrentPrice: number;
  willTriggerMarginAlert: boolean;
  simulatedRecommendation: {
    psychologicalPrice: number;
    actualMarginPct: number;
  };
}

export default function DetailMenuResepPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [loading, setLoading] = useState(true);
  const [menuName, setMenuName] = useState("");
  const [sellingPrice, setSellingPrice] = useState(15000);
  const [targetMarginPct, setTargetMarginPct] = useState(40);
  const [portionYield, setPortionYield] = useState(1);
  const [costingMethodOverride, setCostingMethodOverride] = useState<string>("");
  const [recipeItems, setRecipeItems] = useState<EditableRecipeItem[]>([]);
  const [overheads, setOverheads] = useState<EditableOverhead[]>([]);
  const [masterIngredients, setMasterIngredients] = useState<MasterIng[]>([]);
  const [hppSummary, setHppSummary] = useState<HppSummaryData | null>(null);

  // Rekomendasi Harga AI
  const [competitorPrice, setCompetitorPrice] = useState<string>("17500");
  const [fixedMonthlyCost, setFixedMonthlyCost] = useState<string>("3500000");
  const [recView, setRecView] = useState<RecommendationView | null>(null);
  const [recLoading, setRecLoading] = useState(false);

  // Simulasi Kenaikan Bahan
  const [simIngredientId, setSimIngredientId] = useState<string>("");
  const [simChangePct, setSimChangePct] = useState<number>(25);
  const [simResult, setSimResult] = useState<SimulationView | null>(null);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadMenuDetail() {
    setLoading(true);
    const res = await fetch(`/api/menus/${id}/recipe`);
    const data = await res.json();
    if (data.menu) {
      setMenuName(data.menu.name);
      setSellingPrice(data.menu.currentSellingPrice);
      setTargetMarginPct(Number(data.menu.targetMarginPct));
      setPortionYield(data.menu.recipe?.portionYield ?? 1);
      setCostingMethodOverride(data.menu.recipe?.costingMethodOverride ?? "");
      const loadedItems: EditableRecipeItem[] = (data.menu.recipe?.items ?? []).map(
        (ri: Record<string, unknown>) => ({
          ingredientId: String(ri.ingredientId),
          displayQty: Number(ri.displayQty),
          displayUnit: String(ri.displayUnit),
          yieldPct: Number(ri.yieldPct),
        })
      );
      setRecipeItems(loadedItems);
      if (loadedItems[0] && !simIngredientId) {
        setSimIngredientId(loadedItems[0].ingredientId);
      }
      setOverheads(
        (data.menu.overheadCosts ?? []).map((ov: Record<string, unknown>) => ({
          name: String(ov.name),
          amountPerPortion: Number(ov.amountPerPortion),
        }))
      );
      setMasterIngredients(data.masterIngredients ?? []);
      setHppSummary(data.hppSummary);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadMenuDetail();
  }, [id]);

  async function handleSaveRecipe() {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/menus/${id}/recipe`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: menuName,
          currentSellingPrice: Math.round(sellingPrice),
          targetMarginPct: Number(targetMarginPct),
          portionYield: Math.max(1, Math.round(portionYield)),
          costingMethodOverride:
            costingMethodOverride === "WEIGHTED_AVG" ||
            costingMethodOverride === "LAST_PRICE"
              ? costingMethodOverride
              : null,
          items: recipeItems,
          overheads,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan resep (khusus Owner)");
        return;
      }
      setHppSummary(data.hppSummary);
      setFeedback("Resep & HPP berhasil diperbarui!");
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateRecommendation(applyPrice = false, overridePrice?: number) {
    setRecLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/menus/${id}/recommend-price`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetMarginPct: Number(targetMarginPct),
          competitorPrice: competitorPrice ? Number(competitorPrice) : null,
          fixedMonthlyCost: fixedMonthlyCost ? Number(fixedMonthlyCost) : null,
          applyRecommendedPrice: applyPrice,
          overrideSellingPrice: overridePrice,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menghitung rekomendasi harga");
        return;
      }
      setRecView({
        ...data.recommendation,
        explanation: data.explanation,
      });
      if (applyPrice) {
        await loadMenuDetail();
        setFeedback("Harga jual baru berhasil diterapkan ke menu!");
      }
    } finally {
      setRecLoading(false);
    }
  }

  async function handleRunSimulation(targetIngId: string, pct: number) {
    if (!targetIngId) return;
    const res = await fetch(`/api/menus/${id}/simulate-price`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shocks: [{ ingredientId: targetIngId, changePct: pct }],
        competitorPrice: competitorPrice ? Number(competitorPrice) : null,
      }),
    });
    const data = await res.json();
    if (res.ok && data.simulation) {
      setSimResult(data.simulation);
    }
  }

  useEffect(() => {
    if (simIngredientId) {
      handleRunSimulation(simIngredientId, simChangePct);
    }
  }, [simIngredientId, simChangePct]);

  if (loading) {
    return <Card className="h-64 animate-pulse bg-slate-100" />;
  }

  return (
    <div className="space-y-6">
      {/* Header Ringkasan HPP Menu */}
      <Card className="p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">{menuName}</h1>
            {hppSummary && (
              <Badge tone={hppSummary.isMarginAlert ? "danger" : "success"}>
                Margin Saat Ini: {hppSummary.currentMarginPct}% (Target {targetMarginPct}%)
              </Badge>
            )}
          </div>
          {hppSummary && (
            <p className="mt-1 text-xs text-slate-600">
              Bahan: <strong>{formatRupiah(hppSummary.breakdown.ingredientCostPerPortion)}</strong> + Overhead:{" "}
              <strong>{formatRupiah(hppSummary.breakdown.overheadCostPerPortion)}</strong> = Total HPP{" "}
              <strong className="text-slate-900">{formatRupiah(hppSummary.newHpp)}/porsi</strong>
            </p>
          )}
        </div>
        <div className="text-left sm:text-right">
          <span className="text-xs text-slate-500 block">Harga Jual Aktif</span>
          <span className="text-2xl font-bold text-emerald-700">
            {formatRupiah(sellingPrice)}
          </span>
        </div>
      </Card>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* Bagian 1: Editor Komposisi Resep + Yield + Overhead */}
      <Card className="p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">
            1. Komposisi Resep, Yield/Susut & Overhead
          </h2>
          <Button type="button" onClick={handleSaveRecipe} disabled={saving}>
            <Save className="h-4 w-4" />
            {saving ? "Menyimpan..." : "Simpan Resep & Hitung HPP"}
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Harga Jual Menu (Rp)
            </label>
            <input
              type="number"
              value={sellingPrice}
              onChange={(e) => setSellingPrice(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Target Margin (%)
            </label>
            <input
              type="number"
              value={targetMarginPct}
              onChange={(e) => setTargetMarginPct(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Hasil Porsi per Batch Resep
            </label>
            <input
              type="number"
              min={1}
              value={portionYield}
              onChange={(e) => setPortionYield(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Metode Harga Bahan
            </label>
            <select
              value={costingMethodOverride}
              onChange={(e) => setCostingMethodOverride(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Ikuti Default Usaha (Weighted Avg)</option>
              <option value="WEIGHTED_AVG">Rata-rata Tertimbang (Weighted Avg)</option>
              <option value="LAST_PRICE">Harga Beli Terakhir (Last Price)</option>
            </select>
          </div>
        </div>

        {/* Tabel Bahan Resep */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-600">
              Bahan Baku Resep
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const first = masterIngredients[0];
                if (!first) return;
                setRecipeItems((prev) => [
                  ...prev,
                  {
                    ingredientId: first.id,
                    displayQty: 10,
                    displayUnit: first.baseUnit,
                    yieldPct: 100,
                  },
                ]);
              }}
            >
              <Plus className="h-3.5 w-3.5" /> Tambah Bahan
            </Button>
          </div>

          {recipeItems.map((item, idx) => {
            const breakdownItem = hppSummary?.breakdown.itemBreakdowns.find(
              (b) => b.ingredientId === item.ingredientId
            );
            return (
              <div
                key={idx}
                className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 sm:items-center"
              >
                <div className="sm:col-span-4">
                  <select
                    value={item.ingredientId}
                    onChange={(e) => {
                      const nextIng = masterIngredients.find(
                        (m) => m.id === e.target.value
                      );
                      setRecipeItems((prev) =>
                        prev.map((r, i) =>
                          i === idx
                            ? {
                                ...r,
                                ingredientId: e.target.value,
                                displayUnit: nextIng?.baseUnit ?? r.displayUnit,
                              }
                            : r
                        )
                      );
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    {masterIngredients.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex gap-1.5 sm:col-span-3">
                  <input
                    type="number"
                    step="0.1"
                    value={item.displayQty}
                    onChange={(e) =>
                      setRecipeItems((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, displayQty: Number(e.target.value) } : r
                        )
                      )
                    }
                    className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    value={item.displayUnit}
                    onChange={(e) =>
                      setRecipeItems((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, displayUnit: e.target.value } : r
                        )
                      )
                    }
                    className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
                  />
                </div>

                <div className="flex items-center gap-1.5 sm:col-span-2">
                  <span className="text-xs text-slate-500">Yield %:</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={item.yieldPct}
                    onChange={(e) =>
                      setRecipeItems((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, yieldPct: Number(e.target.value) } : r
                        )
                      )
                    }
                    className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
                  />
                </div>

                <div className="flex items-center justify-between sm:col-span-3 sm:justify-end gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    {breakdownItem
                      ? `${formatRupiah(breakdownItem.costPerPortionRupiah)}/porsi`
                      : "-"}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setRecipeItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-rose-600 hover:text-rose-800 p-1"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Overhead per Porsi */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-600">
              Biaya Overhead per Porsi (Gas, Kemasan, Tenaga Kerja)
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setOverheads((prev) => [
                  ...prev,
                  { name: "Kemasan / Gas", amountPerPortion: 500 },
                ])
              }
            >
              <Plus className="h-3.5 w-3.5" /> Tambah Overhead
            </Button>
          </div>
          {overheads.map((ov, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input
                type="text"
                value={ov.name}
                onChange={(e) =>
                  setOverheads((prev) =>
                    prev.map((o, i) => (i === idx ? { ...o, name: e.target.value } : o))
                  )
                }
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
              <input
                type="number"
                value={ov.amountPerPortion}
                onChange={(e) =>
                  setOverheads((prev) =>
                    prev.map((o, i) =>
                      i === idx
                        ? { ...o, amountPerPortion: Number(e.target.value) }
                        : o
                    )
                  )
                }
                className="w-32 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
              <button
                type="button"
                onClick={() =>
                  setOverheads((prev) => prev.filter((_, i) => i !== idx))
                }
                className="text-rose-600 p-1"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </Card>

      {/* Bagian 2 & 3: Rekomendasi Harga AI + Simulator Kenaikan Bahan */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Panel Rekomendasi Harga */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-emerald-700" aria-hidden={true} />
            <h2 className="text-base font-bold text-slate-900">
              2. Rekomendasi Harga Jual & Break-Even
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Harga Kompetitor Sekitar (Rp)
              </label>
              <input
                type="number"
                value={competitorPrice}
                onChange={(e) => setCompetitorPrice(e.target.value)}
                placeholder="Opsional"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Biaya Tetap Warung/Bulan (Rp)
              </label>
              <input
                type="number"
                value={fixedMonthlyCost}
                onChange={(e) => setFixedMonthlyCost(e.target.value)}
                placeholder="Sewa + listrik tetap"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <Button
            type="button"
            className="w-full"
            disabled={recLoading}
            onClick={() => handleGenerateRecommendation(false)}
          >
            {recLoading
              ? "Menghitung & Meminta Saran Gemini..."
              : "Hitung Rekomendasi Harga Psikologis"}
          </Button>

          {recView && (
            <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-emerald-800 block">
                    Harga Jual Psikologis Rekomendasi
                  </span>
                  <span className="text-2xl font-extrabold text-emerald-700">
                    {formatRupiah(recView.psychologicalPrice)}
                  </span>
                </div>
                <div className="text-right text-xs text-slate-700">
                  <div>
                    Margin Aktual: <strong>{recView.actualMarginPct}%</strong>
                  </div>
                  <div>
                    Laba: <strong>{formatRupiah(recView.profitPerPortion)}/porsi</strong>
                  </div>
                  {recView.breakEvenMonthlyPortions && (
                    <div>
                      Break-even: <strong>{recView.breakEvenMonthlyPortions} porsi/bln</strong>
                    </div>
                  )}
                </div>
              </div>

              <p className="rounded-xl bg-white p-3 text-xs leading-relaxed text-slate-700 border border-emerald-100">
                {recView.explanation}
              </p>

              <div className="grid grid-cols-3 gap-2">
                {recView.tierOptions.map((tier) => (
                  <button
                    key={tier.price}
                    type="button"
                    onClick={() => handleGenerateRecommendation(true, tier.price)}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-left hover:border-emerald-500 transition"
                  >
                    <span className="block text-[10px] font-semibold text-slate-500">
                      {tier.label}
                    </span>
                    <span className="block text-sm font-bold text-slate-900">
                      {formatRupiah(tier.price)}
                    </span>
                    <span className="text-[11px] text-emerald-700 font-medium">
                      Margin {tier.marginPct}%
                    </span>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">
                Ketuk salah satu kartu opsi harga di atas untuk langsung menerapkannya ke menu.
              </p>
            </div>
          )}
        </Card>

        {/* Panel Simulasi "Jika Harga Bahan X Naik Y%" */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sliders className="h-5 w-5 text-amber-600" />
            <h2 className="text-base font-bold text-slate-900">
              3. Simulasi &ldquo;Jika Harga Bahan X Naik Y%&rdquo;
            </h2>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Pilih Bahan di Resep Ini
              </label>
              <select
                value={simIngredientId}
                onChange={(e) => setSimIngredientId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                {recipeItems.map((ri) => {
                  const ing = masterIngredients.find(
                    (m) => m.id === ri.ingredientId
                  );
                  return (
                    <option key={ri.ingredientId} value={ri.ingredientId}>
                      {ing?.name || ri.ingredientId}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span>Simulasi Perubahan Harga Bahan:</span>
                <span
                  className={
                    simChangePct >= 0 ? "text-rose-600" : "text-emerald-600"
                  }
                >
                  {simChangePct >= 0 ? `+${simChangePct}%` : `${simChangePct}%`}
                </span>
              </div>
              <input
                type="range"
                min={-30}
                max={100}
                step={5}
                value={simChangePct}
                onChange={(e) => setSimChangePct(Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Turun -30%</span>
                <span>0%</span>
                <span>Naik +50%</span>
                <span>Naik +100%</span>
              </div>
            </div>
          </div>

          {simResult && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-white p-3 border border-slate-200">
                  <span className="text-slate-500 block">HPP Simulasi Baru</span>
                  <strong className="text-base text-slate-900">
                    {formatRupiah(simResult.simulatedHpp)}
                  </strong>
                  <span
                    className={`block text-[11px] font-semibold ${
                      simResult.hppDeltaRp > 0 ? "text-rose-600" : "text-emerald-600"
                    }`}
                  >
                    {simResult.hppDeltaRp >= 0 ? "+" : ""}
                    {formatRupiah(simResult.hppDeltaRp)} dari{" "}
                    {formatRupiah(simResult.baselineHpp)}
                  </span>
                </div>

                <div className="rounded-xl bg-white p-3 border border-slate-200">
                  <span className="text-slate-500 block">
                    Margin jika Harga Tetap
                  </span>
                  <strong
                    className={`text-base ${
                      simResult.willTriggerMarginAlert
                        ? "text-rose-600"
                        : "text-emerald-700"
                    }`}
                  >
                    {simResult.simulatedMarginPctAtCurrentPrice}%
                  </strong>
                  <span className="block text-[11px] font-semibold text-slate-700">
                    {simResult.willTriggerMarginAlert
                      ? "Margin turun di bawah target usaha"
                      : "Margin masih memenuhi target"}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs">
                <span className="text-amber-900">
                  Harga psikologis baru agar margin tetap terjaga:
                </span>
                <strong className="text-sm text-amber-900">
                  {formatRupiah(simResult.simulatedRecommendation.psychologicalPrice)}
                </strong>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Bagian 4: Kalkulator Harga Aplikasi Ojol (GoFood / GrabFood / ShopeeFood) */}
      <OjolPricingPanel
        menuId={id}
        baseHppRp={hppSummary?.newHpp ?? 0}
        dineInPriceRp={sellingPrice}
        targetMarginPct={targetMarginPct}
      />
    </div>
  );
}
