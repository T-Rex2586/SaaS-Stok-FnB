"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function LupaSandiPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [devPreviewUrl, setDevPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Permintaan gagal dikirim.");
        return;
      }
      setSubmitted(true);
      if (data.previewUrl) {
        setDevPreviewUrl(data.previewUrl);
      }
    } catch {
      setError("Koneksi terputus. Coba kirim ulang.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4">
          <Link href="/masuk" className="font-bold text-slate-900">
            HPPin Indonesia
          </Link>
          <Link
            href="/masuk"
            className="inline-flex min-h-11 items-center rounded-xl border border-slate-500 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            Kembali ke Halaman Masuk
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10 space-y-5">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold text-slate-900">
            Atur Ulang Kata Sandi
          </h1>
          <p className="text-sm text-slate-600">
            Masukkan email akun Anda. Kami akan mengirimkan tautan pengaturan ulang sandi yang berlaku selama 1 jam melalui Resend.
          </p>
        </div>

        <Card className="p-6">
          {submitted ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-emerald-600/50 bg-emerald-50 p-4 text-xs leading-relaxed text-emerald-900">
                Jika alamat <strong>{email}</strong> terdaftar di HPPin, tautan atur ulang kata sandi telah dikirim ke kotak masuk Anda.
              </div>
              {devPreviewUrl && (
                <div className="rounded-lg border border-amber-600/50 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1.5">
                  <p className="font-bold">
                    [Mode Lokal Tanpa RESEND_API_KEY]
                  </p>
                  <p>Buka tautan reset langsung di bawah ini untuk pengujian lokal:</p>
                  <a
                    href={devPreviewUrl}
                    className="block break-all font-mono underline font-semibold"
                  >
                    {devPreviewUrl}
                  </a>
                </div>
              )}
              <Link
                href="/masuk"
                className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-500 text-sm font-semibold text-slate-800 hover:bg-slate-100"
              >
                Kembali ke Halaman Masuk
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="forgot-email"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Alamat Email Terdaftar
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@usahaanda.id"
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
                {loading ? "Mengirim tautan..." : "Kirim Tautan Atur Ulang Sandi"}
              </Button>
            </form>
          )}
        </Card>
      </main>
    </div>
  );
}
