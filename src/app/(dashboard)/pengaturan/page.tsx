"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { formatRupiah, formatTanggalWIB, formatWaktuWIB } from "@/lib/formatters";

interface PlanItem {
  tier: "FREE_TRIAL" | "STARTER" | "PRO";
  name: string;
  priceMonthlyRp: number;
  monthlyScanLimit: number;
  maxOutlets: number;
  maxStaffUsers: number;
  summary: string;
}

interface TenantOverviewData {
  tenant: {
    id: string;
    name: string;
    defaultCostingMethod: "WEIGHTED_AVG" | "LAST_PRICE";
  };
  subscription: {
    planTier: "FREE_TRIAL" | "STARTER" | "PRO";
    status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED";
    monthlyScanLimit: number;
    maxOutlets: number;
    maxStaffUsers: number;
    priceMonthlyRp: number;
    currentPeriodEnd: string;
  };
  plansCatalog: PlanItem[];
  usage: {
    periodYm: string;
    receiptScansUsed: number;
    monthlyScanLimit: number;
    geminiCallsUsed: number;
    storageBytesUsed: string;
    outletsUsed: number;
    maxOutlets: number;
    staffUsed: number;
    maxStaffUsers: number;
  };
  outlets: Array<{
    id: string;
    name: string;
    address: string | null;
    isDefault: boolean;
  }>;
  members: Array<{
    id: string;
    fullName: string;
    email: string;
    role: "OWNER" | "STAFF";
    isActive: boolean;
    emailVerifiedAt: string | null;
    defaultOutlet: { id: string; name: string } | null;
  }>;
  invitations: Array<{
    id: string;
    email: string;
    fullName: string;
    role: "OWNER" | "STAFF";
    expiresAt: string;
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    planTier: string;
    amountRp: number;
    status: "PENDING" | "PAID" | "EXPIRED" | "VOID";
    paymentMethod: string | null;
    paidAt: string | null;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    action: string;
    entityType: string;
    createdAt: string;
    actor: { fullName: string; email: string } | null;
  }>;
  telegram?: {
    connected: boolean;
    chatIdMasked: string | null;
    botUsername: string | null;
  };
}

function formatStorageKb(bytesStr: string): string {
  const bytes = Number(bytesStr || "0");
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function PengaturanSaaSPage() {
  const [data, setData] = useState<TenantOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [bizName, setBizName] = useState("");
  const [costingMethod, setCostingMethod] = useState<"WEIGHTED_AVG" | "LAST_PRICE">(
    "WEIGHTED_AVG"
  );

  const [newOutletName, setNewOutletName] = useState("");
  const [newOutletAddress, setNewOutletAddress] = useState("");

  const [invName, setInvName] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invRole, setInvRole] = useState<"STAFF" | "OWNER">("STAFF");
  const [invOutletId, setInvOutletId] = useState("");
  const [devInviteUrl, setDevInviteUrl] = useState<string | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<"QRIS" | "VIRTUAL_ACCOUNT">("QRIS");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [tgCode, setTgCode] = useState<string | null>(null);
  const [tgBusy, setTgBusy] = useState(false);
  const [tgError, setTgError] = useState<string | null>(null);

  async function reloadSettings() {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/tenant/settings");
      const json = await res.json();
      if (!res.ok) {
        setLoadError(json.error || "Gagal mengambil pengaturan usaha.");
        return;
      }
      setData(json);
      setBizName(json.tenant.name);
      setCostingMethod(json.tenant.defaultCostingMethod);
      if (json.outlets?.[0] && !invOutletId) {
        setInvOutletId(json.outlets[0].id);
      }
    } catch {
      setLoadError("Tidak dapat menghubungi server pengaturan.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    reloadSettings();
  }, []);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setActionError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/tenant/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: bizName,
          defaultCostingMethod: costingMethod,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error || "Gagal menyimpan profil usaha.");
        return;
      }
      setFeedback("Profil usaha dan metode perhitungan HPP disimpan.");
      await reloadSettings();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateTelegramCode() {
    setTgBusy(true);
    setTgError(null);
    try {
      const res = await fetch("/api/telegram/link", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setTgError(json.error || "Gagal membuat kode Telegram.");
        return;
      }
      setTgCode(json.code);
    } catch {
      setTgError("Tidak dapat menghubungi server.");
    } finally {
      setTgBusy(false);
    }
  }

  async function handleUnlinkTelegram() {
    setTgBusy(true);
    setTgError(null);
    try {
      const res = await fetch("/api/telegram/link", { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json();
        setTgError(json.error || "Gagal memutuskan Telegram.");
        return;
      }
      setTgCode(null);
      await reloadSettings();
    } catch {
      setTgError("Tidak dapat menghubungi server.");
    } finally {
      setTgBusy(false);
    }
  }

  async function handleAddOutlet(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setActionError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/tenant/outlets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newOutletName,
          address: newOutletAddress,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error || "Gagal menambah cabang.");
        return;
      }
      setNewOutletName("");
      setNewOutletAddress("");
      setFeedback("Cabang baru berhasil ditambahkan.");
      await reloadSettings();
    } finally {
      setBusy(false);
    }
  }

  async function handleInviteStaff(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setActionError(null);
    setFeedback(null);
    setDevInviteUrl(null);
    try {
      const res = await fetch("/api/tenant/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: invName,
          email: invEmail,
          role: invRole,
          outletId: invOutletId || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error || "Gagal mengirim undangan staf.");
        return;
      }
      setInvName("");
      setInvEmail("");
      setFeedback("Undangan anggota tim berhasil dibuat dan dikirim lewat email.");
      if (json.emailDelivery?.previewUrl) {
        setDevInviteUrl(json.emailDelivery.previewUrl);
      }
      await reloadSettings();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleMember(memberId: string, nextActive: boolean) {
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/tenant/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error || "Gagal mengubah status akses anggota.");
        return;
      }
      setFeedback(
        nextActive ? "Akses anggota diaktifkan kembali." : "Akses anggota dinonaktifkan."
      );
      await reloadSettings();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateInvoice(targetPlan: "STARTER" | "PRO") {
    setBusy(true);
    setActionError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetPlan, paymentMethod }),
      });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error || "Gagal menerbitkan tagihan paket.");
        return;
      }
      setFeedback(
        `Tagihan ${json.invoice.invoiceNumber} berhasil dibuat. Selesaikan pembayaran pada tabel tagihan di bawah.`
      );
      await reloadSettings();
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulatePayInvoice(invoiceId: string) {
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch("/api/billing/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error || "Gagal memverifikasi pembayaran tagihan.");
        return;
      }
      setFeedback("Pembayaran diterima dan kuota paket baru telah aktif.");
      await reloadSettings();
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <Card className="p-6 text-sm text-slate-700">
        Memuat pengaturan usaha, anggota tim, dan pemakaian kuota bulan berjalan...
      </Card>
    );
  }

  if (loadError || !data) {
    return (
      <Card className="p-6 space-y-3 border-rose-600/50 bg-rose-50">
        <p className="text-sm font-bold text-rose-900">
          {loadError || "Data pengaturan tidak tersedia."}
        </p>
        <Button type="button" variant="outline" onClick={reloadSettings}>
          Muat Ulang Pengaturan
        </Button>
      </Card>
    );
  }

  const scanPct = Math.min(
    100,
    Math.round((data.usage.receiptScansUsed / Math.max(1, data.usage.monthlyScanLimit)) * 100)
  );
  const paidPlans = data.plansCatalog.filter(
    (p): p is PlanItem & { tier: "STARTER" | "PRO" } =>
      p.tier === "STARTER" || p.tier === "PRO"
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
          Pengaturan Usaha, Tim, & Langganan
        </h1>
        <p className="text-sm text-slate-600">
          Kelola kuota pembacaan nota bulanan, undang staf dapur lewat Resend, dan atur cabang usaha.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-600/50 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900"
        >
          {feedback}
        </div>
      )}
      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-600/50 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
        >
          {actionError}
        </div>
      )}

      {/* Bagian 1: Kuota & Paket Langganan */}
      <section className="space-y-4">
        <Card className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  Status Paket & Pemakaian Kuota ({data.usage.periodYm})
                </h2>
                <Badge
                  tone={
                    data.subscription.status === "ACTIVE"
                      ? "success"
                      : data.subscription.status === "TRIALING"
                        ? "info"
                        : "danger"
                  }
                >
                  {data.subscription.planTier} ({data.subscription.status})
                </Badge>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Masa aktif berlaku hingga{" "}
                <strong className="text-slate-900">
                  {formatTanggalWIB(data.subscription.currentPeriodEnd)}
                </strong>
              </p>
            </div>
            <div className="text-left sm:text-right">
              <span className="block text-xs text-slate-600">Biaya Langganan</span>
              <strong className="ledger-num text-lg text-slate-900">
                {formatRupiah(data.subscription.priceMonthlyRp)}/bln
              </strong>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-300 bg-slate-50 p-3.5 space-y-2">
              <div className="flex justify-between text-xs font-bold text-slate-800">
                <span>Kuota Scan Nota</span>
                <span className="ledger-num">
                  {data.usage.receiptScansUsed} / {data.usage.monthlyScanLimit}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full ${
                    scanPct >= 90 ? "bg-rose-700" : "bg-emerald-700"
                  }`}
                  style={{ width: `${scanPct}%` }}
                />
              </div>
              <p className="text-xs text-slate-600">
                Panggilan Gemini: <strong className="ledger-num">{data.usage.geminiCallsUsed}</strong> •
                Arsip R2/Disk: <strong className="ledger-num">{formatStorageKb(data.usage.storageBytesUsed)}</strong>
              </p>
            </div>

            <div className="rounded-xl border border-slate-300 bg-slate-50 p-3.5 space-y-1">
              <span className="text-xs font-bold text-slate-800 block">
                Cabang / Outlet Aktif
              </span>
              <p className="ledger-num text-xl font-bold text-slate-900">
                {data.usage.outletsUsed} / {data.usage.maxOutlets}
              </p>
              <p className="text-xs text-slate-600">
                Penanda lokasi pembelian dan penjualan
              </p>
            </div>

            <div className="rounded-xl border border-slate-300 bg-slate-50 p-3.5 space-y-1">
              <span className="text-xs font-bold text-slate-800 block">
                Kuota Akun Staf Dapur
              </span>
              <p className="ledger-num text-xl font-bold text-slate-900">
                {data.usage.staffUsed} / {data.usage.maxStaffUsers}
              </p>
              <p className="text-xs text-slate-600">
                Termasuk undangan yang menunggu konfirmasi
              </p>
            </div>
          </div>

          <div className="receipt-rule pt-4 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Pilih Paket Berbayar (Perpanjangan 30 Hari)
              </h3>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="pay-method"
                  className="text-xs font-bold text-slate-700"
                >
                  Metode Pembayaran:
                </label>
                <select
                  id="pay-method"
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as "QRIS" | "VIRTUAL_ACCOUNT")
                  }
                  className="min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-xs font-semibold text-slate-900"
                >
                  <option value="QRIS">QRIS Instan</option>
                  <option value="VIRTUAL_ACCOUNT">Virtual Account Bank</option>
                </select>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {paidPlans.map((plan) => {
                const isCurrent =
                  data.subscription.planTier === plan.tier &&
                  data.subscription.status === "ACTIVE";
                return (
                  <div
                    key={plan.tier}
                    className="flex flex-col justify-between rounded-xl border border-slate-400 bg-white p-4 space-y-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-slate-900">
                          {plan.name}
                        </span>
                        <span className="ledger-num text-base font-bold text-emerald-800">
                          {formatRupiah(plan.priceMonthlyRp)}/bln
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">{plan.summary}</p>
                    </div>
                    <Button
                      type="button"
                      variant={isCurrent ? "outline" : "primary"}
                      disabled={busy}
                      onClick={() => handleCreateInvoice(plan.tier)}
                    >
                      {isCurrent
                        ? `Perpanjang ${plan.name}`
                        : `Terbitkan Tagihan ${plan.name}`}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Riwayat Tagihan */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              Daftar Tagihan Langganan
            </h3>
            {data.invoices.length === 0 ? (
              <p className="rounded-lg border border-slate-300 bg-slate-50 p-3.5 text-xs text-slate-600">
                Belum ada tagihan diterbitkan. Pilih salah satu paket di atas untuk membuat tagihan pertama.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-300">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-300 bg-slate-100 text-slate-800">
                    <tr>
                      <th className="px-3.5 py-2.5 font-bold">No. Tagihan</th>
                      <th className="px-3.5 py-2.5 font-bold">Paket</th>
                      <th className="px-3.5 py-2.5 font-bold">Nominal</th>
                      <th className="px-3.5 py-2.5 font-bold">Status</th>
                      <th className="px-3.5 py-2.5 font-bold text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="px-3.5 py-2.5 ledger-num font-semibold text-slate-900">
                          {inv.invoiceNumber}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-700">
                          {inv.planTier} ({inv.paymentMethod || "QRIS"})
                        </td>
                        <td className="px-3.5 py-2.5 ledger-num font-semibold text-slate-900">
                          {formatRupiah(inv.amountRp)}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <Badge
                            tone={inv.status === "PAID" ? "success" : "warning"}
                          >
                            {inv.status}
                          </Badge>
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          {inv.status === "PENDING" ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={busy}
                              onClick={() => handleSimulatePayInvoice(inv.id)}
                            >
                              Konfirmasi Bayar [Sandbox]
                            </Button>
                          ) : (
                            <span className="text-slate-600">
                              Lunas {inv.paidAt ? formatTanggalWIB(inv.paidAt) : ""}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>
      </section>

      {/* Bagian 2: Anggota Tim & Undangan Email Resend */}
      <section className="grid gap-6 lg:grid-cols-12">
        <Card className="p-5 sm:p-6 space-y-5 lg:col-span-7">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">
              Anggota Tim & Undangan Staf (Resend)
            </h2>
            <p className="text-xs text-slate-600">
              Staf operasional hanya dapat memindai nota, mencatat stok opname/waste, dan memasukkan penjualan tanpa mengubah resep maupun harga jual.
            </p>
          </div>

          <form onSubmit={handleInviteStaff} className="space-y-3 rounded-xl border border-slate-300 bg-slate-50 p-4">
            <h3 className="text-xs font-bold text-slate-800">
              Kirim Undangan Email Baru
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="inv-name"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  Nama Staf
                </label>
                <input
                  id="inv-name"
                  type="text"
                  required
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  placeholder="Nama panggilan / lengkap"
                  className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="inv-email"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  Email Staf
                </label>
                <input
                  id="inv-email"
                  type="email"
                  required
                  value={invEmail}
                  onChange={(e) => setInvEmail(e.target.value)}
                  placeholder="staf@usahaanda.id"
                  className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="inv-role"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  Peran Akses
                </label>
                <select
                  id="inv-role"
                  value={invRole}
                  onChange={(e) => setInvRole(e.target.value as "STAFF" | "OWNER")}
                  className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm"
                >
                  <option value="STAFF">STAFF (Operasional Dapur/Kasir)</option>
                  <option value="OWNER">OWNER (Pemilik / Manajer Penuh)</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="inv-outlet"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  Penempatan Cabang
                </label>
                <select
                  id="inv-outlet"
                  value={invOutletId}
                  onChange={(e) => setInvOutletId(e.target.value)}
                  className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm"
                >
                  {data.outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <Button type="submit" disabled={busy}>
              Kirim Undangan Email
            </Button>

            {devInviteUrl && (
              <div className="rounded-lg border border-amber-600/50 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
                <p className="font-bold">[Mode Lokal Tanpa RESEND_API_KEY]</p>
                <p>Tautan penerimaan undangan staf:</p>
                <a
                  href={devInviteUrl}
                  className="block break-all font-mono underline font-semibold"
                >
                  {devInviteUrl}
                </a>
              </div>
            )}
          </form>

          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-800">
              Daftar Akun Terdaftar ({data.members.length})
            </h3>
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-300">
              {data.members.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-col gap-2 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {m.fullName}
                      </span>
                      <Badge tone={m.role === "OWNER" ? "success" : "info"}>
                        {m.role}
                      </Badge>
                      {!m.isActive && <Badge tone="danger">Nonaktif</Badge>}
                    </div>
                    <p className="text-xs text-slate-600">
                      {m.email} • {m.defaultOutlet?.name || "Semua cabang"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => handleToggleMember(m.id, !m.isActive)}
                  >
                    {m.isActive ? "Nonaktifkan" : "Aktifkan Kembali"}
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-800">
              Undangan Tertunda ({data.invitations.length})
            </h3>
            {data.invitations.length === 0 ? (
              <p className="text-xs text-slate-600">
                Belum ada undangan staf tertunda. Isi formulir di atas untuk mengundang anggota baru.
              </p>
            ) : (
              <div className="space-y-2">
                {data.invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between rounded-lg border border-slate-300 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <strong className="text-slate-900">{inv.fullName}</strong> ({inv.email})
                    </div>
                    <Badge tone="warning">
                      Berlaku s/d {formatTanggalWIB(inv.expiresAt)}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Bagian 3: Profil Usaha & Cabang */}
        <div className="space-y-6 lg:col-span-5">
          <Card className="p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Profil Usaha & Metode HPP
            </h2>
            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div>
                <label
                  htmlFor="biz-name"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  Nama Usaha
                </label>
                <input
                  id="biz-name"
                  type="text"
                  required
                  value={bizName}
                  onChange={(e) => setBizName(e.target.value)}
                  className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="biz-costing"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  Metode Perhitungan HPP Default
                </label>
                <select
                  id="biz-costing"
                  value={costingMethod}
                  onChange={(e) =>
                    setCostingMethod(
                      e.target.value as "WEIGHTED_AVG" | "LAST_PRICE"
                    )
                  }
                  className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm"
                >
                  <option value="WEIGHTED_AVG">
                    Rata-rata Tertimbang (Weighted Average)
                  </option>
                  <option value="LAST_PRICE">
                    Harga Beli Nota Terakhir (Last Price)
                  </option>
                </select>
              </div>
              <Button type="submit" variant="secondary" disabled={busy}>
                Simpan Profil Usaha
              </Button>
            </form>
          </Card>

          <Card className="p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Daftar Cabang / Outlet ({data.outlets.length}/{data.usage.maxOutlets})
            </h2>
            <div className="space-y-2">
              {data.outlets.map((o) => (
                <div
                  key={o.id}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <strong className="text-slate-900">{o.name}</strong>
                    {o.isDefault && <Badge tone="neutral">Utama</Badge>}
                  </div>
                  {o.address && <p className="mt-0.5 text-slate-600">{o.address}</p>}
                </div>
              ))}
            </div>

            <form onSubmit={handleAddOutlet} className="receipt-rule pt-3 space-y-3">
              <div>
                <label
                  htmlFor="outlet-name"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  Nama Cabang Baru
                </label>
                <input
                  id="outlet-name"
                  type="text"
                  required
                  value={newOutletName}
                  onChange={(e) => setNewOutletName(e.target.value)}
                  placeholder="Contoh: Cabang Jakal KM 12"
                  className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="outlet-addr"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  Alamat Cabang (Opsional)
                </label>
                <input
                  id="outlet-addr"
                  type="text"
                  value={newOutletAddress}
                  onChange={(e) => setNewOutletAddress(e.target.value)}
                  placeholder="Alamat singkat"
                  className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-sm"
                />
              </div>
              <Button type="submit" variant="outline" disabled={busy}>
                Tambah Cabang
              </Button>
            </form>
          </Card>
        </div>
      </section>

      {/* Bagian: Nota via Telegram */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Nota via Telegram</h2>
            <p className="text-xs text-slate-600">
              Kirim foto nota suplier lewat bot Telegram — nota otomatis jadi draf untuk
              dikonfirmasi di web.
            </p>
          </div>
          <Badge tone={data.telegram?.connected ? "success" : "warning"}>
            {data.telegram?.connected ? "Terhubung" : "Belum terhubung"}
          </Badge>
        </div>

        {data.telegram?.connected ? (
          <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-700">
              Chat Telegram <strong>{data.telegram.chatIdMasked}</strong> terhubung. Kirim foto
              nota kapan saja ke bot.
            </p>
            <Button variant="outline" onClick={handleUnlinkTelegram} disabled={tgBusy}>
              Putuskan
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={handleCreateTelegramCode} disabled={tgBusy}>
                Buat Kode Taut
              </Button>
              {tgCode && (
                <span className="ledger-num rounded-lg bg-slate-900 px-3.5 py-2 font-mono text-lg font-bold tracking-widest text-white">
                  {tgCode}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600">
              Kirim{" "}
              <code className="font-mono font-bold">/start {tgCode ?? "KODE"}</code> ke bot
              {data.telegram?.botUsername
                ? ` @${data.telegram.botUsername}`
                : " Telegram HPPin"}{" "}
              dari aplikasi Telegram. Kode berlaku 15 menit dan sekali pakai.
            </p>
          </div>
        )}
        {tgError && <p className="text-xs font-semibold text-rose-700">{tgError}</p>}
      </Card>

      {/* Bagian 4: Catatan Audit */}
      <Card className="p-5 sm:p-6 space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          Catatan Audit Aktivitas Usaha Terakhir
        </h2>
        {data.auditLogs.length === 0 ? (
          <p className="text-xs text-slate-600">
            Belum ada riwayat aktivitas administratif tercatat pada usaha ini.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 text-xs">
            {data.auditLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <strong className="font-mono text-slate-900">{log.action}</strong>{" "}
                  <span className="text-slate-600">
                    pada {log.entityType} oleh {log.actor?.fullName || "Sistem"}
                  </span>
                </div>
                <span className="ledger-num text-slate-600">
                  {formatWaktuWIB(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
