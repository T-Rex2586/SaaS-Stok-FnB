"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  ClipboardCheck,
  History,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatRupiah, formatTanggalWIB } from "@/lib/formatters";

interface IngredientRow {
  id: string;
  name: string;
  category: string | null;
  baseUnit: "g" | "ml" | "pcs";
  currentStockNum: number;
  minStockNum: number;
  isLowStock: boolean;
  avgCostPerBaseRp: number;
  lastCostPerBaseRp: number;
  units: Array<{ id: string; unitName: string; toBaseFactor: string | number }>;
}

interface IngredientDetail {
  id: string;
  name: string;
  baseUnit: string;
  priceHistory: Array<{
    id: string;
    purchaseUnitPrice: number;
    purchaseQty: string | number;
    purchaseUnit: string;
    recordedAt: string;
    supplier: { name: string } | null;
  }>;
  stockMovements: Array<{
    id: string;
    movementType: string;
    qtyChange: string | number;
    balanceAfter: string | number;
    notes: string | null;
    createdAt: string;
  }>;
}

export default function BahanPage() {
  const [ingredients, setIngredients] = useState<IngredientRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterLowOnly, setFilterLowOnly] = useState(false);

  // Modal Tambah Bahan
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("Sembako");
  const [newBaseUnit, setNewBaseUnit] = useState<"g" | "ml" | "pcs">("g");
  const [newStock, setNewStock] = useState(0);
  const [newMinStock, setNewMinStock] = useState(1000);
  const [newCostPerBase, setNewCostPerBase] = useState(15);
  const [customUnitName, setCustomUnitName] = useState("kg");
  const [customUnitFactor, setCustomUnitFactor] = useState(1000);

  // Modal Opname / Waste
  const [adjustTarget, setAdjustTarget] = useState<{
    ing: IngredientRow;
    mode: "OPNAME" | "WASTE";
  } | null>(null);
  const [adjustAmount, setAdjustAmount] = useState(0);
  const [adjustNotes, setAdjustNotes] = useState("");

  // Panel Riwayat
  const [detailData, setDetailData] = useState<IngredientDetail | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadIngredients() {
    setLoading(true);
    const res = await fetch("/api/ingredients");
    const data = await res.json();
    setIngredients(data.ingredients ?? []);
    setLoading(false);
  }

  useEffect(() => {
    loadIngredients();
  }, []);

  async function handleAddIngredient(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const customUnits =
        customUnitName.trim() && customUnitFactor > 0
          ? [{ unitName: customUnitName.trim(), toBaseFactor: customUnitFactor }]
          : [];
      const res = await fetch("/api/ingredients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          category: newCategory,
          baseUnit: newBaseUnit,
          currentStock: newStock,
          minStock: newMinStock,
          initialCostPerBaseRupiah: newCostPerBase,
          customUnits,
        }),
      });
      if (res.ok) {
        setShowAdd(false);
        setNewName("");
        await loadIngredients();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/ingredients/${adjustTarget.ing.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: adjustTarget.mode,
          amountBaseQty: Number(adjustAmount),
          notes: adjustNotes,
        }),
      });
      if (res.ok) {
        setAdjustTarget(null);
        setAdjustNotes("");
        await loadIngredients();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function openHistory(id: string) {
    const res = await fetch(`/api/ingredients/${id}`);
    const data = await res.json();
    if (data.ingredient) {
      setDetailData(data.ingredient);
    }
  }

  const displayed = filterLowOnly
    ? ingredients.filter((i) => i.isLowStock)
    : ingredients;

  function formatDisplayUnitPrice(ing: IngredientRow, costPerBase: number) {
    if (ing.baseUnit === "g") {
      return `${formatRupiah(costPerBase * 1000)}/kg`;
    }
    if (ing.baseUnit === "ml") {
      return `${formatRupiah(costPerBase * 1000)}/L`;
    }
    return `${formatRupiah(costPerBase)}/pcs`;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Master Bahan Baku & Stok
          </h1>
          <p className="text-sm text-slate-500">
            Kelola konversi satuan, stok opname fisik, catatan bahan rusak (waste), dan riwayat harga.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={filterLowOnly ? "danger" : "outline"}
            onClick={() => setFilterLowOnly((v) => !v)}
          >
            <AlertCircle className="h-4 w-4" />
            {filterLowOnly ? "Tampilkan Semua" : "Filter Stok Tipis"}
          </Button>
          <Button type="button" onClick={() => setShowAdd((v) => !v)}>
            <Plus className="h-4 w-4" />
            Bahan Baru
          </Button>
        </div>
      </div>

      {/* Form Tambah Bahan Baru */}
      {showAdd && (
        <Card className="p-5 border-emerald-300 bg-emerald-50/30">
          <form onSubmit={handleAddIngredient} className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Tambah Master Bahan Baku
              </h2>
              <button
                type="button"
                aria-label="Tutup form tambah bahan"
                onClick={() => setShowAdd(false)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-200/60"
              >
                <X className="h-4 w-4" aria-hidden={true} />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Nama Bahan
                </label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Misal: Telur Ayam Negeri"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Kategori
                </label>
                <input
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Satuan Dasar Stok
                </label>
                <select
                  value={newBaseUnit}
                  onChange={(e) =>
                    setNewBaseUnit(e.target.value as "g" | "ml" | "pcs")
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="g">Gram (g)</option>
                  <option value="ml">Mililiter (ml)</option>
                  <option value="pcs">Pcs / Butir / Potong (pcs)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Stok Awal ({newBaseUnit})
                </label>
                <input
                  type="number"
                  value={newStock}
                  onChange={(e) => setNewStock(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Stok Minimum Alert ({newBaseUnit})
                </label>
                <input
                  type="number"
                  value={newMinStock}
                  onChange={(e) => setNewMinStock(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Harga Awal per {newBaseUnit} (Rp)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={newCostPerBase}
                  onChange={(e) => setNewCostPerBase(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
              <span className="font-semibold">Konversi Kemasan Beli Opsional: 1</span>
              <input
                value={customUnitName}
                onChange={(e) => setCustomUnitName(e.target.value)}
                placeholder="papan / ikat / kg"
                className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <span>=</span>
              <input
                type="number"
                value={customUnitFactor}
                onChange={(e) => setCustomUnitFactor(Number(e.target.value))}
                className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <span>{newBaseUnit}</span>
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={submitting}>
                Simpan Bahan
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Modal Stok Opname / Waste */}
      {adjustTarget && (
        <Card className="p-5 border-amber-300 bg-amber-50/40">
          <form onSubmit={handleSubmitAdjust} className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {adjustTarget.mode === "OPNAME"
                  ? `Stok Opname Fisik: ${adjustTarget.ing.name}`
                  : `Catat Bahan Rusak / Waste: ${adjustTarget.ing.name}`}
              </h3>
              <button
                type="button"
                aria-label="Tutup panel penyesuaian stok"
                onClick={() => setAdjustTarget(null)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-700 hover:bg-amber-100"
              >
                <X className="h-4 w-4" aria-hidden={true} />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Stok tercatat saat ini:{" "}
              <strong>
                {adjustTarget.ing.currentStockNum.toLocaleString("id-ID")}{" "}
                {adjustTarget.ing.baseUnit}
              </strong>
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {adjustTarget.mode === "OPNAME"
                    ? `Jumlah Stok Fisik Sebenarnya (${adjustTarget.ing.baseUnit})`
                    : `Jumlah Terbuang / Susut (${adjustTarget.ing.baseUnit})`}
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catatan Alasan
                </label>
                <input
                  type="text"
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  placeholder={
                    adjustTarget.mode === "OPNAME"
                      ? "Hitung fisik tutup warung"
                      : "Contoh: Busuk / tumpah"
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAdjustTarget(null)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant={adjustTarget.mode === "WASTE" ? "danger" : "primary"}
                disabled={submitting}
              >
                Simpan Penyesuaian
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Panel Riwayat Harga & Mutasi */}
      {detailData && (
        <Card className="p-5 border-sky-200 bg-sky-50/30 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">
              Riwayat Harga & Mutasi Stok: {detailData.name}
            </h3>
            <button
              type="button"
              aria-label="Tutup riwayat harga"
              onClick={() => setDetailData(null)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-700 hover:bg-sky-100"
            >
              <X className="h-5 w-5" aria-hidden={true} />
            </button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl bg-white p-3.5 border border-slate-200 space-y-2">
              <p className="text-xs font-bold uppercase text-slate-600">
                Riwayat Harga Beli Terakhir
              </p>
              {detailData.priceHistory.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada histori pembelian.</p>
              ) : (
                detailData.priceHistory.slice(0, 6).map((ph) => (
                  <div
                    key={ph.id}
                    className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5 last:border-0"
                  >
                    <span>
                      {formatTanggalWIB(ph.recordedAt)} •{" "}
                      {ph.supplier?.name || "Suplier"}
                    </span>
                    <span className="font-semibold text-slate-900">
                      {formatRupiah(ph.purchaseUnitPrice)}/{ph.purchaseUnit}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-xl bg-white p-3.5 border border-slate-200 space-y-2">
              <p className="text-xs font-bold uppercase text-slate-600">
                Mutasi Stok Terakhir
              </p>
              {detailData.stockMovements.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada mutasi stok.</p>
              ) : (
                detailData.stockMovements.slice(0, 6).map((mv) => (
                  <div
                    key={mv.id}
                    className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5 last:border-0"
                  >
                    <div>
                      <span className="font-semibold">{mv.movementType}</span>
                      {mv.notes && (
                        <p className="text-[11px] text-slate-500">{mv.notes}</p>
                      )}
                    </div>
                    <span
                      className={`font-bold ${
                        Number(mv.qtyChange) >= 0
                          ? "text-emerald-700"
                          : "text-rose-600"
                      }`}
                    >
                      {Number(mv.qtyChange) >= 0 ? "+" : ""}
                      {Number(mv.qtyChange).toLocaleString("id-ID")}{" "}
                      {detailData.baseUnit}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Daftar Kartu Bahan */}
      {loading ? (
        <Card className="h-48 animate-pulse bg-slate-100" />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {displayed.map((ing) => (
            <Card
              key={ing.id}
              className={`p-4 space-y-3 ${
                ing.isLowStock ? "border-amber-300 bg-amber-50/20" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-slate-900">{ing.name}</h3>
                    {ing.isLowStock && <Badge tone="warning">Stok Tipis</Badge>}
                  </div>
                  <p className="text-xs text-slate-500">
                    {ing.category || "Umum"} • Satuan dasar: {ing.baseUnit}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-base font-bold text-slate-900">
                    {ing.currentStockNum.toLocaleString("id-ID")} {ing.baseUnit}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Min: {ing.minStockNum.toLocaleString("id-ID")} {ing.baseUnit}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 rounded-xl bg-slate-50 p-2.5 text-xs">
                <div>
                  <span className="text-slate-500 block">Rata-rata Tertimbang</span>
                  <strong className="text-slate-900">
                    {formatDisplayUnitPrice(ing, ing.avgCostPerBaseRp)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Harga Beli Terakhir</span>
                  <strong className="text-slate-900">
                    {formatDisplayUnitPrice(ing, ing.lastCostPerBaseRp)}
                  </strong>
                </div>
              </div>

              {ing.units.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {ing.units.map((u) => (
                    <Badge key={u.id} tone="neutral">
                      1 {u.unitName} = {Number(u.toBaseFactor).toLocaleString("id-ID")}{" "}
                      {ing.baseUnit}
                    </Badge>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setAdjustTarget({ ing, mode: "OPNAME" });
                    setAdjustAmount(ing.currentStockNum);
                  }}
                >
                  <ClipboardCheck className="h-3.5 w-3.5" /> Opname
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setAdjustTarget({ ing, mode: "WASTE" });
                    setAdjustAmount(100);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5 text-rose-600" /> Catat Waste
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => openHistory(ing.id)}
                >
                  <History className="h-3.5 w-3.5" /> Riwayat Harga
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
