"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Award,
  Bike,
  FileWarning,
  PackageOpen,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { HppTrendChart, TrendPoint } from "@/components/dashboard/hpp-trend-chart";
import { Badge, Card } from "@/components/ui/card";
import { formatRupiah } from "@/lib/formatters";

interface MenuRankItem {
  id: string;
  name: string;
  category: string | null;
  currentSellingPrice: number;
  cachedHpp: number;
  currentMarginPct: number;
  targetMarginPct: number;
  isMarginAlert: boolean;
  recommendedPrice: number;
  explanation: string | null;
}

interface DashboardData {
  periodDays: 30 | 90;
  kpis: {
    totalActiveMenus: number;
    avgMarginPct: number;
    marginAlertCount: number;
    ojolAlertCount?: number;
    lowStockCount: number;
    draftReceiptsCount: number;
  };
  highestMarginMenu: MenuRankItem | null;
  lowestMarginMenu: MenuRankItem | null;
  marginAlertMenus: MenuRankItem[];
  ojolChannelAlerts?: Array<{
    id: string;
    menuId: string;
    menuName: string;
    channel: string;
    activeListedPriceRp: number | null;
    recommendedPriceRp: number;
    netPayoutRp: number;
    netProfitRp: number;
    dineInProfitRp: number;
  }>;
  lowStockIngredients: Array<{
    id: string;
    name: string;
    baseUnit: string;
    currentStock: number;
    minStock: number;
    suggestedQty?: number;
    supplierName?: string | null;
    supplierPhone?: string | null;
    lastPurchaseUnitPrice?: number | null;
    lastPurchaseUnit?: string | null;
    reorderMessage?: string;
    waMeLink?: string | null;
  }>;
  topPriceIncreases: Array<{
    ingredientId: string;
    ingredientName: string;
    displayUnit: string;
    oldPricePerDisplayUnit: number;
    newPricePerDisplayUnit: number;
    changePct: number;
  }>;
  hppTrendSeries: TrendPoint[];
}

export default function DashboardPage() {
  const [days, setDays] = useState<30 | 90>(30);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/dashboard/summary?days=${days}`)
      .then((r) => r.json())
      .then((json) => {
        if (active) setData(json);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [days]);

  return (
    <div className="space-y-6">
      {/* Header + Filter Periode */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Ringkasan Margin & HPP Usaha
          </h1>
          <p className="text-sm text-slate-500">
            Pantau kebocoran margin menu dan lonjakan harga bahan baku secara real-time.
          </p>
        </div>

        <div className="inline-flex self-start rounded-xl border border-slate-200 bg-white p-1">
          {([30, 90] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                days === d
                  ? "bg-emerald-600 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {d} Hari Terakhir
            </button>
          ))}
        </div>
      </div>

      {/* Banner Nota Menunggu Review */}
      {data && data.kpis.draftReceiptsCount > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <FileWarning className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-900">
                Ada {data.kpis.draftReceiptsCount} nota suplier menunggu review konfirmasi
              </p>
              <p className="text-xs text-amber-800">
                Periksa hasil pembacaan AI agar stok bahan & HPP otomatis diperbarui.
              </p>
            </div>
          </div>
          <Link
            href="/struk"
            className="inline-flex items-center justify-center gap-1.5 self-start rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 sm:self-center"
          >
            Review Nota Sekarang
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <Card key={n} className="h-28 animate-pulse bg-slate-100" />
          ))}
        </div>
      ) : data ? (
        <>
          {/* 4 Kartu KPI */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500">Rata-rata Margin</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {data.kpis.avgMarginPct}%
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Dari {data.kpis.totalActiveMenus} menu aktif
              </p>
            </Card>

            <Card className="p-4 border-rose-200/80 bg-rose-50/30">
              <p className="text-xs font-medium text-rose-700">Alert Margin Bocor</p>
              <p className="mt-1 text-2xl font-bold text-rose-600">
                {data.kpis.marginAlertCount} Menu
              </p>
              <p className="mt-1 text-xs text-rose-700/80">
                Margin di bawah target usaha
              </p>
            </Card>

            <Card className="p-4 border-amber-200/80 bg-amber-50/30">
              <p className="text-xs font-medium text-amber-800">Stok Bahan Menipis</p>
              <p className="mt-1 text-2xl font-bold text-amber-700">
                {data.kpis.lowStockCount} Bahan
              </p>
              <p className="mt-1 text-xs text-amber-800/80">
                Perlu belanja ulang segera
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500">Kenaikan Tertinggi</p>
              <p className="mt-1 text-xl font-bold text-slate-900 truncate">
                {data.topPriceIncreases[0]
                  ? `+${data.topPriceIncreases[0].changePct}%`
                  : "Stabil"}
              </p>
              <p className="mt-1 text-xs text-slate-500 truncate">
                {data.topPriceIncreases[0]?.ingredientName ?? "Belum ada lonjakan"}
              </p>
            </Card>
          </div>

          {/* Menu Margin Tertinggi & Terendah */}
          <div className="grid gap-4 md:grid-cols-2">
            {data.highestMarginMenu && (
              <Card className="p-5 flex items-start justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <Award className="h-4 w-4" />
                    MARGIN TERTINGGI
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    {data.highestMarginMenu.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Jual {formatRupiah(data.highestMarginMenu.currentSellingPrice)} • HPP{" "}
                    {formatRupiah(data.highestMarginMenu.cachedHpp)}
                  </p>
                </div>
                <Badge tone="success" className="text-sm px-3 py-1">
                  {data.highestMarginMenu.currentMarginPct}%
                </Badge>
              </Card>
            )}

            {data.lowestMarginMenu && (
              <Card className="p-5 flex items-start justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                    <TrendingDown className="h-4 w-4" />
                    MARGIN TERENDAH
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    {data.lowestMarginMenu.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Jual {formatRupiah(data.lowestMarginMenu.currentSellingPrice)} • HPP{" "}
                    {formatRupiah(data.lowestMarginMenu.cachedHpp)} (Target{" "}
                    {data.lowestMarginMenu.targetMarginPct}%)
                  </p>
                </div>
                <Badge
                  tone={data.lowestMarginMenu.isMarginAlert ? "danger" : "warning"}
                  className="text-sm px-3 py-1"
                >
                  {data.lowestMarginMenu.currentMarginPct}%
                </Badge>
              </Card>
            )}
          </div>

          {/* Alert Menu yang Margin-nya Turun di Bawah Target */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-rose-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Alert Menu Margin di Bawah Target
                </h2>
              </div>
              <Link
                href="/menu"
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                Kelola Semua Menu
              </Link>
            </div>

            {data.marginAlertMenus.length === 0 ? (
              <p className="text-sm text-slate-500">
                Semua menu memiliki margin sehat sesuai target.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.marginAlertMenus.map((menu) => (
                  <div
                    key={menu.id}
                    className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 text-sm">
                          {menu.name}
                        </span>
                        <Badge tone="danger">
                          Margin {menu.currentMarginPct}% &lt; Target {menu.targetMarginPct}%
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-600">
                        Harga saat ini{" "}
                        <strong>{formatRupiah(menu.currentSellingPrice)}</strong> • HPP
                        terbaru <strong>{formatRupiah(menu.cachedHpp)}</strong> •
                        Rekomendasi psikologis:{" "}
                        <strong className="text-emerald-700">
                          {formatRupiah(menu.recommendedPrice)}
                        </strong>
                      </p>
                    </div>
                    <Link
                      href={`/menu/${menu.id}`}
                      className="inline-flex min-h-11 items-center gap-1 self-start rounded-xl border border-slate-500 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 sm:self-center"
                    >
                      Simulasi & Sesuaikan
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden={true} />
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Alert Laba Channel Ojol (GoFood / GrabFood / ShopeeFood) */}
          {data.ojolChannelAlerts && data.ojolChannelAlerts.length > 0 && (
            <Card className="p-5 space-y-4 border-rose-600/40 bg-rose-50/20">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bike className="h-5 w-5 text-rose-700" aria-hidden={true} />
                  <h2 className="text-base font-bold text-slate-900">
                    Peringatan Laba Channel Ojol Tergerus Komisi & Promo
                  </h2>
                </div>
                <Badge tone="danger" className="ledger-num">
                  {data.ojolChannelAlerts.length} Listing Bocor
                </Badge>
              </div>

              <div className="divide-y divide-slate-200">
                {data.ojolChannelAlerts.map((oj) => (
                  <div
                    key={oj.id}
                    className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {oj.menuName}
                        </span>
                        <Badge tone="danger">{oj.channel}</Badge>
                      </div>
                      <p className="text-xs text-slate-700">
                        Tayang{" "}
                        <strong className="ledger-num">
                          {formatRupiah(oj.activeListedPriceRp ?? 0)}
                        </strong>{" "}
                        • Laba bersih sisa{" "}
                        <strong className="ledger-num text-rose-800">
                          {formatRupiah(oj.netProfitRp)}/porsi
                        </strong>{" "}
                        (vs warung{" "}
                        <span className="ledger-num">
                          {formatRupiah(oj.dineInProfitRp)}
                        </span>
                        ) • Rekomendasi aman:{" "}
                        <strong className="ledger-num text-emerald-800">
                          {formatRupiah(oj.recommendedPriceRp)}
                        </strong>
                      </p>
                    </div>
                    <Link
                      href={`/menu/${oj.menuId}#ojol-calculator`}
                      className="inline-flex min-h-11 items-center gap-1 self-start rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 sm:self-center"
                    >
                      Sesuaikan Harga {oj.channel}
                    </Link>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Grafik Tren HPP 30/90 Hari */}
          <Card className="p-5 space-y-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Tren Perubahan HPP ({days} Hari)
              </h2>
              <p className="text-xs text-slate-500">
                Klik nama menu di bawah untuk memfilter pergerakan HPP per porsi.
              </p>
            </div>
            <HppTrendChart data={data.hppTrendSeries} />
          </Card>

          {/* Kenaikan Harga Bahan Terbesar & Stok Menipis */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5 space-y-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-amber-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Bahan dengan Kenaikan Harga Terbesar
                </h2>
              </div>
              {data.topPriceIncreases.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Belum ada perubahan harga bahan pada periode ini.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {data.topPriceIncreases.map((item) => (
                    <div
                      key={item.ingredientId}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-800">
                          {item.ingredientName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatRupiah(item.oldPricePerDisplayUnit)}/{item.displayUnit} →{" "}
                          <strong>
                            {formatRupiah(item.newPricePerDisplayUnit)}/{item.displayUnit}
                          </strong>
                        </p>
                      </div>
                      <Badge tone={item.changePct > 0 ? "danger" : "success"}>
                        {item.changePct > 0 ? `+${item.changePct}%` : `${item.changePct}%`}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <PackageOpen className="h-5 w-5 text-amber-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    Notifikasi Stok Bahan Minimum
                  </h2>
                </div>
                <Link
                  href="/bahan"
                  className="text-xs font-semibold text-emerald-700 hover:underline"
                >
                  Lihat Stok
                </Link>
              </div>
              {data.lowStockIngredients.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Seluruh stok bahan baku berada di atas batas minimum.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {data.lowStockIngredients.map((ing) => (
                    <div
                      key={ing.id}
                      className="flex flex-col gap-2 rounded-xl border border-amber-200/70 bg-amber-50/50 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {ing.name}
                        </p>
                        <p className="text-xs text-slate-600">
                          Minimum: {ing.minStock.toLocaleString("id-ID")} {ing.baseUnit}
                          {ing.supplierName ? ` • Suplier: ${ing.supplierName}` : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="warning">
                          Sisa {ing.currentStock.toLocaleString("id-ID")} {ing.baseUnit}
                        </Badge>
                        {ing.waMeLink && (
                          <a
                            href={ing.waMeLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-9 items-center rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                            title={ing.reorderMessage}
                          >
                            Pesan via WA
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
