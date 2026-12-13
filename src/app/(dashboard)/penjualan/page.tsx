"use client";

import { useEffect, useState } from "react";
import { FileSpreadsheet, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatRupiah, formatTanggalWIB } from "@/lib/formatters";

interface MenuOption {
  id: string;
  name: string;
  currentSellingPrice: number;
  cachedHpp: number;
}

interface SaleRecord {
  id: string;
  saleDate: string;
  source: "MANUAL" | "CSV_IMPORT";
  totalRevenue: number;
  totalCogs: number;
  notes: string | null;
  items: Array<{
    id: string;
    qtySold: number;
    unitSellingPrice: number;
    menu: { name: string };
  }>;
}

const SAMPLE_CSV = `tanggal,nama_menu,qty,harga_satuan
2026-12-03,Paket Ayam Geprek + Nasi,28,16000
2026-12-03,Es Teh Manis Jumbo,40,5000
2026-12-03,Paket Tahu Tempe Penyet + Nasi,12,12000`;

export default function PenjualanPage() {
  const [menus, setMenus] = useState<MenuOption[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [tab, setTab] = useState<"MANUAL" | "CSV">("MANUAL");
  const [rows, setRows] = useState<Array<{ menuId: string; qtySold: number }>>([]);
  const [notes, setNotes] = useState("");
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadAll() {
    const [mRes, sRes] = await Promise.all([
      fetch("/api/menus"),
      fetch("/api/sales"),
    ]);
    const mData = await mRes.json();
    const sData = await sRes.json();
    const loadedMenus = mData.menus ?? [];
    setMenus(loadedMenus);
    setSales(sData.sales ?? []);
    if (loadedMenus.length > 0 && rows.length === 0) {
      setRows([{ menuId: loadedMenus[0].id, qtySold: 10 }]);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleSubmitManual(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notes,
          items: rows,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal mencatat penjualan");
        return;
      }
      setFeedback(
        `Penjualan berhasil dicatat! Stok dari ${data.deductedIngredientsCount} bahan baku otomatis dipotong sesuai resep.`
      );
      setNotes("");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleImportCsv() {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/sales/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal mengimpor CSV");
        return;
      }
      setFeedback(
        `Berhasil mengimpor ${data.importedRows} baris CSV & memotong stok bahan baku otomatis!`
      );
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
          Rekap Penjualan & Potong Stok Resep
        </h1>
        <p className="text-sm text-slate-500">
          Catat porsi menu terjual harian secara manual atau impor CSV kasir untuk mengurangi stok bahan otomatis.
        </p>
      </div>

      <div className="grid grid-cols-2 max-w-md rounded-xl border border-slate-200 bg-white p-1">
        <button
          type="button"
          onClick={() => setTab("MANUAL")}
          className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold ${
            tab === "MANUAL" ? "bg-emerald-600 text-white" : "text-slate-600"
          }`}
        >
          <ShoppingBag className="h-4 w-4" /> Input Harian Manual
        </button>
        <button
          type="button"
          onClick={() => setTab("CSV")}
          className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold ${
            tab === "CSV" ? "bg-emerald-600 text-white" : "text-slate-600"
          }`}
        >
          <FileSpreadsheet className="h-4 w-4" /> Import CSV Kasir
        </button>
      </div>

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

      {tab === "MANUAL" ? (
        <Card className="p-5">
          <form onSubmit={handleSubmitManual} className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Input Menu Terjual Hari Ini
              </h2>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  if (menus[0]) {
                    setRows((prev) => [
                      ...prev,
                      { menuId: menus[0].id, qtySold: 5 },
                    ]);
                  }
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Menu
              </Button>
            </div>

            <div className="space-y-2.5">
              {rows.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={row.menuId}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, menuId: e.target.value } : r
                        )
                      )
                    }
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {menus.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({formatRupiah(m.currentSellingPrice)})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={row.qtySold}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, qtySold: Number(e.target.value) } : r
                        )
                      )
                    }
                    className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    placeholder="Porsi"
                  />
                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setRows((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-rose-600 p-1.5"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan opsional (misal: Penjualan Shift Malam + GoFood)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />

            <Button type="submit" disabled={submitting}>
              {submitting ? "Menyimpan..." : "Simpan Penjualan & Potong Stok Bahan"}
            </Button>
          </form>
        </Card>
      ) : (
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-600">
              Tempel Isi CSV atau Unggah File CSV (`tanggal,nama_menu,qty,harga_satuan`)
            </span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setCsvText(await file.text());
                }
              }}
              className="text-xs"
            />
          </div>
          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
          />
          <Button type="button" onClick={handleImportCsv} disabled={submitting}>
            {submitting ? "Mengimpor..." : "Proses Import CSV & Kurangi Stok"}
          </Button>
        </Card>
      )}

      {/* Riwayat Penjualan */}
      <div className="space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          Riwayat Transaksi Penjualan Terakhir
        </h2>
        {sales.map((s) => {
          const grossProfit = s.totalRevenue - s.totalCogs;
          return (
            <Card key={s.id} className="p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-slate-900">
                    {formatTanggalWIB(s.saleDate)}
                  </span>
                  <Badge tone={s.source === "CSV_IMPORT" ? "info" : "neutral"}>
                    {s.source}
                  </Badge>
                  {s.notes && (
                    <span className="text-xs text-slate-500">• {s.notes}</span>
                  )}
                </div>
                <div className="text-xs sm:text-sm">
                  Omzet <strong>{formatRupiah(s.totalRevenue)}</strong> • Laba Kotor{" "}
                  <strong className="text-emerald-700">
                    {formatRupiah(grossProfit)}
                  </strong>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-xs text-slate-600">
                {s.items.map((it) => (
                  <span
                    key={it.id}
                    className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium"
                  >
                    {it.menu.name} × {it.qtySold}
                  </span>
                ))}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
