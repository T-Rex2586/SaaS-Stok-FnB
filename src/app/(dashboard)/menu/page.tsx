"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Plus, Utensils } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatRupiah } from "@/lib/formatters";

interface MenuCardItem {
  id: string;
  name: string;
  category: string | null;
  currentSellingPrice: number;
  targetMarginPct: string | number;
  cachedHpp: number;
  currentMarginPct: string | number;
  isMarginAlert: boolean;
  recipe: {
    items: Array<{ id: string }>;
  } | null;
  channelPrices?: Array<{
    id: string;
    channel: "GOFOOD" | "GRABFOOD" | "SHOPEEFOOD";
    activeListedPriceRp: number | null;
    recommendedPriceRp: number;
    isChannelMarginAlert: boolean;
  }>;
}

export default function DaftarMenuPage() {
  const [menus, setMenus] = useState<MenuCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Makanan Utama");
  const [price, setPrice] = useState(15000);
  const [targetMargin, setTargetMargin] = useState(45);
  const [error, setError] = useState<string | null>(null);

  async function loadMenus() {
    setLoading(true);
    const res = await fetch("/api/menus");
    const data = await res.json();
    setMenus(data.menus ?? []);
    setLoading(false);
  }

  useEffect(() => {
    loadMenus();
  }, []);

  async function handleCreateMenu(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/menus", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        category,
        currentSellingPrice: Number(price),
        targetMarginPct: Number(targetMargin),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Gagal membuat menu (hanya Owner)");
      return;
    }
    setShowCreate(false);
    setName("");
    await loadMenus();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Resep Menu, HPP & Margin
          </h1>
          <p className="text-sm text-slate-500">
            HPP per porsi dihitung otomatis dari harga bahan baku, yield/susut, dan biaya overhead.
          </p>
        </div>
        <Button type="button" onClick={() => setShowCreate((v) => !v)}>
          <Plus className="h-4 w-4" /> Tambah Menu Baru
        </Button>
      </div>

      {showCreate && (
        <Card className="p-5 border-emerald-300 bg-emerald-50/30">
          <form onSubmit={handleCreateMenu} className="space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Buat Menu Baru</h2>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Nama Menu
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Paket Ayam Geprek Keju"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Harga Jual Saat Ini (Rp)
                </label>
                <input
                  type="number"
                  required
                  value={price}
                  onChange={(e) => setPrice(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Target Margin (%)
                </label>
                <input
                  type="number"
                  required
                  value={targetMargin}
                  onChange={(e) => setTargetMargin(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
            {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreate(false)}
              >
                Batal
              </Button>
              <Button type="submit">Simpan & Atur Resep</Button>
            </div>
          </form>
        </Card>
      )}

      {loading ? (
        <Card className="h-48 animate-pulse bg-slate-100" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {menus.map((m) => {
            const profit = m.currentSellingPrice - m.cachedHpp;
            return (
              <Card
                key={m.id}
                className={`p-5 space-y-4 ${
                  m.isMarginAlert ? "border-rose-300 bg-rose-50/20" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Utensils className="h-4 w-4 text-emerald-600" />
                      <h3 className="font-bold text-slate-900">{m.name}</h3>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {m.category || "Menu"} • {m.recipe?.items.length ?? 0} komponen bahan
                    </p>
                  </div>
                  {m.isMarginAlert ? (
                    <Badge tone="danger">
                      <AlertTriangle className="h-3 w-3" /> Margin {Number(m.currentMarginPct)}%
                    </Badge>
                  ) : (
                    <Badge tone="success">
                      Sehat {Number(m.currentMarginPct)}%
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-3 rounded-xl bg-slate-50 p-3 text-xs">
                  <div>
                    <span className="text-slate-600 block">Harga Warung</span>
                    <strong className="ledger-num text-sm text-slate-900">
                      {formatRupiah(m.currentSellingPrice)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-600 block">HPP / Porsi</span>
                    <strong className="ledger-num text-sm text-slate-900">
                      {formatRupiah(m.cachedHpp)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-600 block">Laba Warung</span>
                    <strong className="ledger-num text-sm text-emerald-800">
                      {formatRupiah(profit)}
                    </strong>
                  </div>
                </div>

                {m.channelPrices && m.channelPrices.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {m.channelPrices.map((cp) => (
                      <Badge
                        key={cp.id}
                        tone={cp.isChannelMarginAlert ? "danger" : "info"}
                        className="ledger-num"
                      >
                        {cp.channel}:{" "}
                        {formatRupiah(
                          cp.activeListedPriceRp ?? cp.recommendedPriceRp
                        )}
                        {cp.isChannelMarginAlert ? " (Bocor)" : ""}
                      </Badge>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-600">
                    Target Margin: <strong className="ledger-num">{Number(m.targetMarginPct)}%</strong>
                  </span>
                  <Link
                    href={`/menu/${m.id}`}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Resep & Harga Ojol
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden={true} />
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
