"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) {
      setError("Token tidak ditemukan di URL. Minta tautan baru dari halaman Lupa Kata Sandi.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal memperbarui kata sandi.");
        return;
      }
      setDone(true);
    } catch {
      setError("Koneksi ke server gagal.");
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-emerald-600/50 bg-emerald-50 p-4 text-xs font-semibold text-emerald-900">
          Kata sandi akun berhasil diperbarui. Silakan masuk menggunakan kata sandi baru Anda.
        </div>
        <Link
          href="/masuk"
          className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          Masuk Sekarang
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label
          htmlFor="new-password"
          className="block text-xs font-bold text-slate-700 mb-1.5"
        >
          Kata Sandi Baru (Minimal 8 Karakter)
        </label>
        <input
          id="new-password"
          type="password"
          required
          minLength={8}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="Minimal 8 karakter"
          className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3.5 py-2 text-sm"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-600/50 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
        >
          {error}
        </div>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={loading}>
        {loading ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
      </Button>
    </form>
  );
}

export default function ResetSandiPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10 space-y-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">
            Buat Kata Sandi Baru
          </h1>
          <p className="text-sm text-slate-600">
            Gunakan kata sandi baru yang mudah Anda ingat untuk mengakses buku kas usaha.
          </p>
        </div>
        <Card className="p-6">
          <Suspense fallback={<p className="text-xs text-slate-600">Memuat formulir...</p>}>
            <ResetPasswordForm />
          </Suspense>
        </Card>
      </main>
    </div>
  );
}
