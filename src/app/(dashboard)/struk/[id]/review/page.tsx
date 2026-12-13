"use client";

import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatRupiah } from "@/lib/formatters";

interface MasterIngredient {
  id: string;
  name: string;
  baseUnit: "g" | "ml" | "pcs";
  units: Array<{ unitName: string; toBaseFactor: string | number }>;
}

interface EditableItem {
  id?: string;
  ingredientId: string | null;
  rawName: string;
  qty: number;
  rawUnit: string;
  conversionFactor: number | null;
  unitPrice: number;
  totalPrice: number;
  confidenceScore: number;
  isLowConfidence: boolean;
  validationFlags: string[];
}

interface ConfirmResult {
  stockUpdates: Array<{
    ingredientName: string;
    addedBaseQty: number;
    newStock: number;
    baseUnit: string;
  }>;
  affectedMenus: Array<{
    menuId: string;
    menuName: string;
    previousHpp: number;
    newHpp: number;
    hppDelta: number;
    currentMarginPct: number;
    targetMarginPct: number;
    isMarginAlert: boolean;
  }>;
}

export default function ReviewStrukPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<string>("DRAFT_REVIEW");
  const [ocrProvider, setOcrProvider] = useState<string>("GEMINI");
  const [storageDriver, setStorageDriver] = useState<string>("LOCAL");
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [supplierNameRaw, setSupplierNameRaw] = useState("");
  const [receiptNumber, setReceiptNumber] = useState("");
  const [receiptDate, setReceiptDate] = useState("");
  const [totalAmount, setTotalAmount] = useState(0);
  const [items, setItems] = useState<EditableItem[]>([]);
  const [masterIngredients, setMasterIngredients] = useState<MasterIngredient[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmResult, setConfirmResult] = useState<ConfirmResult | null>(null);

  useEffect(() => {
    fetch(`/api/receipts/${id}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        const rec = data.receipt;
        setStatus(rec.status);
        setOcrProvider(rec.ocrProvider);
        setStorageDriver(rec.storageDriver || "LOCAL");
        setImagePath(rec.imagePath);
        setSupplierNameRaw(rec.supplier?.name || rec.supplierNameRaw || "");
        setReceiptNumber(rec.receiptNumber || "");
        setReceiptDate(String(rec.receiptDate).slice(0, 10));
        setTotalAmount(rec.totalAmount);
        setMasterIngredients(data.masterIngredients || []);
        setItems(
          (rec.items || []).map((it: Record<string, unknown>) => ({
            id: String(it.id),
            ingredientId: (it.ingredientId as string) || null,
            rawName: String(it.rawName || ""),
            qty: Number(it.qty || 0),
            rawUnit: String(it.rawUnit || "pcs"),
            conversionFactor: it.conversionFactor ? Number(it.conversionFactor) : null,
            unitPrice: Number(it.unitPrice || 0),
            totalPrice: Number(it.totalPrice || 0),
            confidenceScore: Number(it.confidenceScore || 1),
            isLowConfidence: Boolean(it.isLowConfidence),
            validationFlags: Array.isArray(it.validationFlags)
              ? (it.validationFlags as string[])
              : [],
          }))
        );
      })
      .finally(() => setLoading(false));
  }, [id]);

  const itemsSum = useMemo(
    () => items.reduce((acc, it) => acc + Math.round(it.totalPrice || 0), 0),
    [items]
  );

  const sumMismatch = Math.abs(itemsSum - totalAmount) > 200;
  const isReadOnly = status !== "DRAFT_REVIEW";

  function updateItem(idx: number, patch: Partial<EditableItem>) {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const next = { ...item, ...patch };
        if ("qty" in patch || "unitPrice" in patch) {
          next.totalPrice = Math.round(next.qty * next.unitPrice);
        }
        return next;
      })
    );
  }

  async function saveDraft(): Promise<boolean> {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/receipts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierNameRaw: supplierNameRaw || null,
          receiptNumber: receiptNumber || null,
          receiptDate,
          totalAmount: Math.round(totalAmount),
          items: items.map((it) => ({
            id: it.id,
            ingredientId: it.ingredientId,
            rawName: it.rawName,
            qty: Number(it.qty),
            rawUnit: it.rawUnit,
            conversionFactor: it.conversionFactor,
            unitPrice: Math.round(it.unitPrice),
            totalPrice: Math.round(it.totalPrice),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan koreksi nota");
        return false;
      }
      setMessage("Draft koreksi berhasil disimpan.");
      return true;
    } catch {
      setError("Gagal menghubungi server.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmStock() {
    setConfirming(true);
    setError(null);
    const saved = await saveDraft();
    if (!saved) {
      setConfirming(false);
      return;
    }

    try {
      const res = await fetch(`/api/receipts/${id}/confirm`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal mengonfirmasi stok masuk");
        return;
      }
      setStatus("CONFIRMED");
      setConfirmResult({
        stockUpdates: data.stockUpdates || [],
        affectedMenus: data.affectedMenus || [],
      });
    } catch {
      setError("Gagal mengonfirmasi nota.");
    } finally {
      setConfirming(false);
    }
  }

  if (loading) {
    return <Card className="h-64 animate-pulse bg-slate-100" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
              Review & Normalisasi Nota
            </h1>
            <Badge tone={status === "CONFIRMED" ? "success" : "warning"}>
              {status === "CONFIRMED" ? "Sudah Masuk Stok" : "Draft Review"}
            </Badge>
            <Badge tone="neutral">{ocrProvider}</Badge>
          </div>
          <p className="text-sm text-slate-500">
            Periksa item bertanda kuning (confidence rendah / selisih hitung) sebelum disimpan ke stok.
          </p>
        </div>
      </div>

      {/* Ringkasan Dampak Setelah Konfirmasi */}
      {confirmResult && (
        <Card className="border-emerald-300 bg-emerald-50/60 p-5 space-y-4">
          <div className="flex items-center gap-2 text-emerald-800 font-bold">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            Stok Berhasil Masuk & HPP Menu Telah Dihitung Ulang!
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl bg-white p-3.5 space-y-2 border border-emerald-200">
              <p className="text-xs font-bold uppercase text-slate-600">
                Stok Bahan Bertambah
              </p>
              {confirmResult.stockUpdates.map((s) => (
                <div key={s.ingredientName} className="flex justify-between text-xs">
                  <span className="font-medium text-slate-800">{s.ingredientName}</span>
                  <span className="text-emerald-700 font-semibold">
                    +{s.addedBaseQty.toLocaleString("id-ID")} {s.baseUnit} (Total:{" "}
                    {s.newStock.toLocaleString("id-ID")} {s.baseUnit})
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-white p-3.5 space-y-2 border border-emerald-200">
              <p className="text-xs font-bold uppercase text-slate-600">
                Dampak Perubahan HPP Menu
              </p>
              {confirmResult.affectedMenus.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Tidak ada menu yang terpengaruh.
                </p>
              ) : (
                confirmResult.affectedMenus.map((m) => (
                  <div key={m.menuId} className="flex justify-between items-center text-xs">
                    <Link
                      href={`/menu/${m.menuId}`}
                      className="font-semibold text-slate-800 hover:underline"
                    >
                      {m.menuName}
                    </Link>
                    <div className="text-right">
                      <span className="font-semibold">
                        {formatRupiah(m.previousHpp)} → {formatRupiah(m.newHpp)}
                      </span>
                      {m.isMarginAlert && (
                        <span className="ml-1.5 text-rose-600 font-bold">
                          (Margin {m.currentMarginPct}%!)
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex gap-3">
            <Link
              href="/"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Lihat Dashboard Margin
            </Link>
            <Link
              href="/bahan"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cek Stok Bahan
            </Link>
          </div>
        </Card>
      )}

      {/* Foto Struk + Info Header Nota */}
      <div className="grid gap-4 lg:grid-cols-3">
        {imagePath && (
          <Card className="p-4 space-y-2">
            <p className="text-xs font-semibold uppercase text-slate-500">
              Foto Nota Asli
            </p>
            <img
              src={`/api/files/receipts/${imagePath}?driver=${encodeURIComponent(storageDriver)}`}
              alt="Foto nota belanja suplier asli"
              width={800}
              height={600}
              className="max-h-72 w-full rounded-xl object-contain bg-slate-100"
            />
          </Card>
        )}

        <Card className={`p-5 space-y-4 ${imagePath ? "lg:col-span-2" : "lg:col-span-3"}`}>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Nama Suplier / Toko
              </label>
              <input
                type="text"
                disabled={isReadOnly}
                value={supplierNameRaw}
                onChange={(e) => setSupplierNameRaw(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                placeholder="Contoh: Lapak Sayur Pak Slamet"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Tanggal Nota
              </label>
              <input
                type="date"
                disabled={isReadOnly}
                value={receiptDate}
                onChange={(e) => setReceiptDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Total Nota Tertulis (Rp)
              </label>
              <input
                type="number"
                disabled={isReadOnly}
                value={totalAmount}
                onChange={(e) => setTotalAmount(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold disabled:bg-slate-100"
              />
            </div>
          </div>

          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs ${
              sumMismatch
                ? "border border-rose-200 bg-rose-50 text-rose-800"
                : "border border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            <span>
              Jumlah Subtotal Item: <strong>{formatRupiah(itemsSum)}</strong> vs Total Nota:{" "}
              <strong>{formatRupiah(totalAmount)}</strong>
            </span>
            {sumMismatch ? (
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => setTotalAmount(itemsSum)}
                className="font-bold underline"
              >
                Samakan Total ke {formatRupiah(itemsSum)}
              </button>
            ) : (
              <span className="font-semibold">✓ Cocok Matematis</span>
            )}
          </div>
        </Card>
      </div>

      {/* Daftar Baris Item Struk */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">
            Item Belanja & Mapping Master Bahan ({items.length})
          </h2>
          {!isReadOnly && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setItems((prev) => [
                  ...prev,
                  {
                    ingredientId: null,
                    rawName: "",
                    qty: 1,
                    rawUnit: "kg",
                    conversionFactor: null,
                    unitPrice: 0,
                    totalPrice: 0,
                    confidenceScore: 1,
                    isLowConfidence: false,
                    validationFlags: [],
                  },
                ])
              }
            >
              <Plus className="h-3.5 w-3.5" /> Tambah Baris
            </Button>
          )}
        </div>

        {items.map((item, idx) => {
          const matchedIng = masterIngredients.find((m) => m.id === item.ingredientId);
          const needsAttention =
            item.isLowConfidence ||
            item.validationFlags.length > 0 ||
            !item.ingredientId;

          return (
            <Card
              key={idx}
              className={`p-4 space-y-3 ${
                needsAttention && !isReadOnly
                  ? "border-amber-300 bg-amber-50/40"
                  : ""
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-500">
                    #{idx + 1}
                  </span>
                  <Badge
                    tone={item.confidenceScore >= 0.75 ? "success" : "warning"}
                  >
                    Confidence {Math.round(item.confidenceScore * 100)}%
                  </Badge>
                  {item.validationFlags.map((fl) => (
                    <Badge key={fl} tone="danger">
                      <AlertTriangle className="h-3 w-3" /> {fl}
                    </Badge>
                  ))}
                  {!item.ingredientId && (
                    <Badge tone="warning">Belum Dipetakan ke Bahan</Badge>
                  )}
                </div>

                {!isReadOnly && items.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-rose-600 hover:text-rose-800 p-1"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Nama di Struk
                  </label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={item.rawName}
                    onChange={(e) => updateItem(idx, { rawName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Mapping Master Bahan Baku
                  </label>
                  <select
                    disabled={isReadOnly}
                    value={item.ingredientId ?? ""}
                    onChange={(e) =>
                      updateItem(idx, {
                        ingredientId: e.target.value || null,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="">-- Abaikan / Bukan Bahan Resep --</option>
                    {masterIngredients.map((ing) => (
                      <option key={ing.id} value={ing.id}>
                        {ing.name} (Dasar: {ing.baseUnit})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Qty & Satuan Beli
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.01"
                      disabled={isReadOnly}
                      value={item.qty}
                      onChange={(e) =>
                        updateItem(idx, { qty: Number(e.target.value) })
                      }
                      className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={item.rawUnit}
                      onChange={(e) =>
                        updateItem(idx, { rawUnit: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
                      placeholder="kg / pak"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Harga Satuan & Subtotal
                  </label>
                  <div className="space-y-1">
                    <input
                      type="number"
                      disabled={isReadOnly}
                      value={item.unitPrice}
                      onChange={(e) =>
                        updateItem(idx, { unitPrice: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      placeholder="Harga @Rp"
                    />
                    <p className="text-[11px] font-semibold text-slate-600 text-right">
                      Subtotal: {formatRupiah(item.totalPrice)}
                    </p>
                  </div>
                </div>
              </div>

              {matchedIng && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-600">
                  <span>
                    Konversi: 1 <strong>{item.rawUnit || "unit"}</strong> =
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    disabled={isReadOnly}
                    value={item.conversionFactor ?? ""}
                    onChange={(e) =>
                      updateItem(idx, {
                        conversionFactor: e.target.value
                          ? Number(e.target.value)
                          : null,
                      })
                    }
                    placeholder="Otomatis"
                    className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                  <span>
                    <strong>{matchedIng.baseUnit}</strong>
                    {matchedIng.units.length > 0 && (
                      <span className="ml-2 text-slate-400">
                        (Tersimpan:{" "}
                        {matchedIng.units
                          .map((u) => `1 ${u.unitName}=${Number(u.toBaseFactor)}${matchedIng.baseUnit}`)
                          .join(", ")}
                        )
                      </span>
                    )}
                  </span>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">
          {message}
        </div>
      )}

      {!isReadOnly && (
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={saving || confirming}
            onClick={saveDraft}
          >
            <Save className="h-4 w-4" />
            {saving ? "Menyimpan..." : "Simpan Draft Koreksi"}
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={saving || confirming}
            onClick={handleConfirmStock}
          >
            <CheckCircle2 className="h-4 w-4" />
            {confirming
              ? "Memproses Stok & HPP..."
              : "Konfirmasi & Masukkan ke Stok Bahan"}
          </Button>
        </div>
      )}
    </div>
  );
}
