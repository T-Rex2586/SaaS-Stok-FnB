"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChefHat, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const DEMO_ACCOUNTS = [
  {
    label: "Owner: Warung Ayam Geprek Bu Sari",
    email: "owner@geprekbusari.id",
    password: "password123",
    desc: "Akses penuh resep, simulasi harga, pengaturan tim, dan panel platform",
  },
  {
    label: "Staf Dapur: Budi Santoso",
    email: "staff@geprekbusari.id",
    password: "password123",
    desc: "Akses operasional scan nota, stok opname, waste, dan penjualan",
  },
  {
    label: "Owner Tenant 2: Kedai Kopi Senja",
    email: "owner@kopisenja.id",
    password: "password123",
    desc: "Akun usaha terpisah untuk uji isolasi data PostgreSQL RLS",
  },
];

export default function MasukPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitLogin(targetEmail: string, targetPassword: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Email atau kata sandi tidak cocok.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Koneksi ke server terputus. Periksa jaringan lalu coba kembali.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 font-mono text-sm font-bold text-white">
              HP
            </span>
            <span className="font-bold text-slate-900">HPPin Indonesia</span>
          </div>
          <Link
            href="/daftar"
            className="inline-flex min-h-11 items-center rounded-xl border border-slate-500 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            Daftarkan Usaha Baru
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Masuk ke Buku Kas HPPin
          </h1>
          <p className="text-sm text-slate-600">
            Pantau harga pokok bahan baku, nota belanja suplier, dan margin menu harian.
          </p>
        </div>

        <Card className="p-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitLogin(email, password);
            }}
            className="space-y-4"
          >
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                Alamat Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500"
                placeholder="nama@usahaanda.id"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-bold text-slate-700"
                >
                  Kata Sandi
                </label>
                <Link
                  href="/lupa-sandi"
                  className="text-xs font-semibold text-emerald-800 underline hover:text-emerald-950"
                >
                  Lupa kata sandi?
                </Link>
              </div>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500"
                placeholder="Masukkan kata sandi"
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
              {loading ? "Memeriksa kredensial..." : "Buka Buku Kas Usaha"}
            </Button>
          </form>

          <div className="mt-5 receipt-rule pt-4 text-center text-xs text-slate-600">
            Belum punya akun usaha?{" "}
            <Link
              href="/daftar"
              className="font-bold text-emerald-800 underline hover:text-emerald-950"
            >
              Buat akun uji coba 14 hari
            </Link>
          </div>
        </Card>

        <Card className="p-5 space-y-3 bg-slate-100/70">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <KeyRound className="h-4 w-4 text-emerald-700" aria-hidden={true} />
            <span>Akun Contoh Hasil Seed Lokal</span>
          </div>
          <div className="space-y-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                disabled={loading}
                onClick={() => {
                  setEmail(acc.email);
                  setPassword(acc.password);
                  submitLogin(acc.email, acc.password);
                }}
                className="w-full rounded-xl border border-slate-400 bg-white p-3 text-left transition-colors hover:border-emerald-700 hover:bg-emerald-50/40 active:bg-emerald-50"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <ChefHat className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden={true} />
                  <span>{acc.label}</span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{acc.desc}</p>
              </button>
            ))}
          </div>
        </Card>
      </main>

      <footer className="border-t border-slate-300 bg-white py-4 text-center text-xs text-slate-600">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-4 px-4">
          <span>HPPin Indonesia</span>
          <Link href="/ketentuan" className="font-medium text-slate-700 underline">
            Syarat Layanan
          </Link>
          <Link href="/privasi" className="font-medium text-slate-700 underline">
            Kebijakan Privasi
          </Link>
        </div>
      </footer>
    </div>
  );
}
