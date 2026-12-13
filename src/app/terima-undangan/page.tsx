"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

function AcceptInvitationForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [info, setInfo] = useState<{
    email: string;
    fullName: string;
    role: string;
    tenantName: string;
  } | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError("Token undangan tidak ditemukan di URL.");
      setLoadingInfo(false);
      return;
    }
    fetch(`/api/auth/invitations/accept?token=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) {
          setError(d.error || "Undangan tidak ditemukan atau kedaluwarsa.");
          return;
        }
        setInfo(d.invitation);
      })
      .catch(() => setError("Gagal memuat detail undangan."))
      .finally(() => setLoadingInfo(false));
  }, [token]);

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal mengaktifkan akun staf.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Koneksi terputus saat menerima undangan.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingInfo) {
    return <p className="text-xs text-slate-600">Memuat rincian undangan tim...</p>;
  }

  if (!info) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-rose-600/50 bg-rose-50 p-4 text-xs font-semibold text-rose-800"
      >
        {error || "Undangan tidak dapat digunakan."}
      </div>
    );
  }

  return (
    <form onSubmit={handleAccept} className="space-y-4">
      <div className="rounded-lg border border-slate-300 bg-slate-50 p-3.5 text-xs space-y-1">
        <p className="text-slate-600">
          Usaha Pengundang: <strong className="text-slate-900">{info.tenantName}</strong>
        </p>
        <p className="text-slate-600">
          Nama & Peran: <strong className="text-slate-900">{info.fullName} ({info.role})</strong>
        </p>
        <p className="text-slate-600">
          Email Login: <strong className="text-slate-900">{info.email}</strong>
        </p>
      </div>

      <div>
        <label
          htmlFor="invite-password"
          className="block text-xs font-bold text-slate-700 mb-1.5"
        >
          Buat Kata Sandi Akun Anda (Minimal 8 Karakter)
        </label>
        <input
          id="invite-password"
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Minimal 8 karakter"
          className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3.5 py-2 text-sm"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-600/50 bg-rose-50 p-3 text-xs font-semibold text-rose-800"
        >
          {error}
        </div>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={submitting}>
        {submitting ? "Mengaktifkan akun..." : "Terima Undangan & Masuk"}
      </Button>
    </form>
  );
}

export default function TerimaUndanganPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10 space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">
          Bergabung ke Tim Usaha
        </h1>
        <Card className="p-6">
          <Suspense fallback={<p className="text-xs text-slate-600">Memuat undangan...</p>}>
            <AcceptInvitationForm />
          </Suspense>
        </Card>
      </main>
    </div>
  );
}
