"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatRupiah, formatTanggalWIB } from "@/lib/formatters";

interface SuperAdminTenantRow {
  id: string;
  name: string;
  businessType: string | null;
  isSuspended: boolean;
  suspendedReason: string | null;
  createdAt: string;
  planTier: "FREE_TRIAL" | "STARTER" | "PRO";
  subscriptionStatus: string;
  monthlyScanLimit: number;
  receiptScansUsed: number;
  geminiCallsUsed: number;
  usersCount: number;
  outletsCount: number;
  receiptsCount: number;
  menusCount: number;
}

interface SuperAdminOverview {
  periodYm: string;
  metrics: {
    totalTenants: number;
    activePaidCount: number;
    trialingCount: number;
    suspendedCount: number;
    mrrRupiah: number;
    totalScansMonth: number;
    totalGeminiCallsMonth: number;
  };
  tenants: SuperAdminTenantRow[];
}

export default function SuperAdminBackofficePage() {
  const [data, setData] = useState<SuperAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function loadOverview() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/superadmin/tenants");
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Anda tidak memiliki izin mengakses panel pengelola platform.");
        return;
      }
      setData(json);
    } catch {
      setError("Koneksi ke server backoffice gagal.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOverview();
  }, []);

  async function handlePlanOverride(
    tenantId: string,
    planTier: "FREE_TRIAL" | "STARTER" | "PRO"
  ) {
    setBusyId(tenantId);
    try {
      await fetch("/api/superadmin/tenants", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "OVERRIDE_PLAN",
          targetTenantId: tenantId,
          planTier,
        }),
      });
      await loadOverview();
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleSuspend(tenantId: string, nextSuspend: boolean) {
    setBusyId(tenantId);
    try {
      await fetch("/api/superadmin/tenants", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SET_SUSPENSION",
          targetTenantId: tenantId,
          isSuspended: nextSuspend,
          reason: nextSuspend ? "Peninjauan kuota / tagihan oleh admin platform" : undefined,
        }),
      });
      await loadOverview();
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <Card className="p-6 text-sm text-slate-700">
        Memuat metrik lintas-tenant dan pemakaian kuota bulan berjalan...
      </Card>
    );
  }

  if (error || !data) {
    return (
      <Card className="p-6 border-rose-600/50 bg-rose-50 space-y-3">
        <h1 className="text-lg font-bold text-rose-900">
          Akses Backoffice Ditolak
        </h1>
        <p className="text-xs text-rose-800">{error}</p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
          Backoffice Pengelola Platform HPPin
        </h1>
        <p className="text-sm text-slate-600">
          Pemantauan seluruh tenant terdaftar, pendapatan berulang bulanan (MRR), dan konsumsi OCR periode {data.periodYm}.
        </p>
      </div>

      {/* Ringkasan Operasional Platform */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4 space-y-1">
          <span className="text-xs font-bold text-slate-600">
            MRR Langganan Aktif
          </span>
          <p className="ledger-num text-2xl font-bold text-emerald-800">
            {formatRupiah(data.metrics.mrrRupiah)}
          </p>
          <p className="text-xs text-slate-600">
            {data.metrics.activePaidCount} berbayar • {data.metrics.trialingCount} masa uji coba
          </p>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-xs font-bold text-slate-600">
            Total Usaha Terdaftar
          </span>
          <p className="ledger-num text-2xl font-bold text-slate-900">
            {data.metrics.totalTenants} Usaha
          </p>
          <p className="text-xs text-slate-600">
            Ditangguhkan: <strong className="ledger-num">{data.metrics.suspendedCount}</strong>
          </p>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-xs font-bold text-slate-600">
            Konsumsi Scan & Gemini ({data.periodYm})
          </span>
          <p className="ledger-num text-2xl font-bold text-slate-900">
            {data.metrics.totalScansMonth} Nota
          </p>
          <p className="text-xs text-slate-600">
            Panggilan API Gemini: <strong className="ledger-num">{data.metrics.totalGeminiCallsMonth}</strong>
          </p>
        </Card>
      </div>

      {/* Tabel Tata Kelola Tenant */}
      <Card className="overflow-hidden">
        <div className="border-b border-slate-300 bg-slate-100 px-4 py-3">
          <h2 className="text-sm font-bold text-slate-900">
            Daftar Tenant & Kontrol Paket
          </h2>
        </div>

        {data.tenants.length === 0 ? (
          <p className="p-6 text-xs text-slate-600">
            Belum ada usaha yang terdaftar di platform.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-300 bg-white text-slate-800">
                <tr>
                  <th className="px-4 py-3 font-bold">Usaha & Status Akses</th>
                  <th className="px-4 py-3 font-bold">Pemakaian Kuota Scan</th>
                  <th className="px-4 py-3 font-bold">Data Operasional</th>
                  <th className="px-4 py-3 font-bold">Ubah Paket</th>
                  <th className="px-4 py-3 font-bold text-right">Kontrol Akses</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {data.tenants.map((t) => (
                  <tr key={t.id} className={t.isSuspended ? "bg-rose-50/50" : ""}>
                    <td className="px-4 py-3 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm text-slate-900">{t.name}</strong>
                        {t.isSuspended ? (
                          <Badge tone="danger">Ditangguhkan</Badge>
                        ) : (
                          <Badge tone="success">{t.subscriptionStatus}</Badge>
                        )}
                      </div>
                      <p className="text-slate-600">
                        Terdaftar {formatTanggalWIB(t.createdAt)}
                      </p>
                    </td>

                    <td className="px-4 py-3">
                      <div className="ledger-num font-bold text-slate-900">
                        {t.receiptScansUsed} / {t.monthlyScanLimit} nota
                      </div>
                      <div className="text-slate-600">
                        Gemini: <span className="ledger-num">{t.geminiCallsUsed}</span> panggilan
                      </div>
                    </td>

                    <td className="px-4 py-3 text-slate-700">
                      <span className="ledger-num">{t.usersCount}</span> akun •{" "}
                      <span className="ledger-num">{t.outletsCount}</span> cabang •{" "}
                      <span className="ledger-num">{t.menusCount}</span> menu •{" "}
                      <span className="ledger-num">{t.receiptsCount}</span> nota
                    </td>

                    <td className="px-4 py-3">
                      <label htmlFor={`plan-${t.id}`} className="sr-only">
                        Paket untuk {t.name}
                      </label>
                      <select
                        id={`plan-${t.id}`}
                        disabled={busyId === t.id}
                        value={t.planTier}
                        onChange={(e) =>
                          handlePlanOverride(
                            t.id,
                            e.target.value as "FREE_TRIAL" | "STARTER" | "PRO"
                          )
                        }
                        className="min-h-11 rounded-lg border border-slate-500 bg-white px-2.5 text-xs font-semibold text-slate-900"
                      >
                        <option value="FREE_TRIAL">FREE_TRIAL (15 scan)</option>
                        <option value="STARTER">STARTER (120 scan)</option>
                        <option value="PRO">PRO (500 scan)</option>
                      </select>
                    </td>

                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant={t.isSuspended ? "primary" : "danger"}
                        disabled={busyId === t.id}
                        onClick={() => handleToggleSuspend(t.id, !t.isSuspended)}
                      >
                        {t.isSuspended ? "Pulihkan Akses" : "Tangguhkan"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
