"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const PRESET_OPTIONS = [
  {
    value: "WARUNG_AYAM",
    title: "Warung Ayam / Penyetan",
    detail: "Memuat bahan awal ayam potong, cabai rawit, bawang putih, minyak, terigu, dan beras.",
  },
  {
    value: "KEDAI_KOPI",
    title: "Kedai Kopi & Minuman",
    detail: "Memuat biji kopi, susu UHT, gula aren cair, dan es batu kristal.",
  },
  {
    value: "WARUNG_NASI",
    title: "Warung Makan & Katering",
    detail: "Memuat beras, telur ayam, minyak goreng, dan bawang merah.",
  },
  {
    value: "KOSONG",
    title: "Mulai dari Kosong",
    detail: "Tanpa daftar bahan bawaan, isi sendiri dari awal.",
  },
] as const;

export default function DaftarUsahaPage() {
  const router = useRouter();
  const [businessName, setBusinessName] = useState("");
  const [outletName, setOutletName] = useState("");
  const [businessPreset, setBusinessPreset] =
    useState<(typeof PRESET_OPTIONS)[number]["value"]>("WARUNG_AYAM");
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!acceptedTerms) {
      setError("Centang persetujuan Syarat Layanan dan Kebijakan Privasi terlebih dahulu.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName,
          outletName: outletName.trim() || undefined,
          businessPreset,
          ownerName,
          email,
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Pendaftaran gagal diproses.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Gagal menghubungi server pendaftaran. Coba kembali beberapa saat lagi.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/masuk" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 font-mono text-sm font-bold text-white">
              HP
            </span>
            <span className="font-bold text-slate-900">HPPin Indonesia</span>
          </Link>
          <Link
            href="/masuk"
            className="inline-flex min-h-11 items-center rounded-xl border border-slate-500 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            Sudah Punya Akun? Masuk
          </Link>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:py-12">
        <section className="space-y-6 lg:col-span-5">
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Buka Buku Kas HPP untuk Usaha Kuliner Anda
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              Catat nota belanja pasar, hitung ulang HPP resep saat harga bahan naik, dan pisahkan akses pemilik dengan staf dapur dalam satu ruang kerja.
            </p>
          </div>

          <Card className="p-5 space-y-3 bg-white">
            <h2 className="text-sm font-bold text-slate-900">
              Cakupan Uji Coba Gratis 14 Hari
            </h2>
            <ul className="space-y-2 text-xs text-slate-700">
              <li className="flex items-start gap-2">
                <Check className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden={true} />
                <span>Kuota <strong className="ledger-num">15</strong> pembacaan foto nota suplier di bulan pertama</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden={true} />
                <span><strong className="ledger-num">1</strong> cabang utama dan undangan hingga <strong className="ledger-num">2</strong> akun staf operasional</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden={true} />
                <span>Penyimpanan foto struk terisolasi per usaha di Cloudflare R2</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden={true} />
                <span>Tanpa perlu kartu kredit saat pendaftaran awal</span>
              </li>
            </ul>

            <div className="receipt-rule pt-3 space-y-1.5 text-xs">
              <div className="font-bold text-slate-800">
                Contoh Struktur Hitung HPP di Dalam Aplikasi
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Bahan baku + susut kupas (yield)</span>
                <span className="ledger-num font-semibold text-slate-900">Rp9.624</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Overhead gas, kemasan, tenaga per porsi</span>
                <span className="ledger-num font-semibold text-slate-900">Rp1.200</span>
              </div>
              <div className="flex justify-between font-bold text-emerald-800 pt-1">
                <span>HPP Aktual per Porsi</span>
                <span className="ledger-num">Rp10.824</span>
              </div>
            </div>
          </Card>
        </section>

        <section className="lg:col-span-7">
          <Card className="p-6 sm:p-7">
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-business"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Nama Usaha Kuliner
                  </label>
                  <input
                    id="reg-business"
                    type="text"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="Contoh: Kedai Mie Nyemek Pak Dhe"
                    className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-outlet"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Nama Cabang Pertama (Opsional)
                  </label>
                  <input
                    id="reg-outlet"
                    type="text"
                    value={outletName}
                    onChange={(e) => setOutletName(e.target.value)}
                    placeholder="Contoh: Cabang Utama"
                    className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500"
                  />
                </div>
              </div>

              <fieldset className="space-y-2">
                <legend className="text-xs font-bold text-slate-700">
                  Template Bahan Baku Awal
                </legend>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {PRESET_OPTIONS.map((opt) => {
                    const selected = businessPreset === opt.value;
                    return (
                      <label
                        key={opt.value}
                        className={`flex flex-col rounded-xl border p-3 text-left transition-colors ${
                          selected
                            ? "border-emerald-700 bg-emerald-50/70 ring-1 ring-emerald-700"
                            : "border-slate-400 bg-white hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="businessPreset"
                            value={opt.value}
                            checked={selected}
                            onChange={() => setBusinessPreset(opt.value)}
                            className="h-4 w-4 accent-emerald-700"
                          />
                          <span className="text-xs font-bold text-slate-900">
                            {opt.title}
                          </span>
                        </div>
                        <span className="mt-1 pl-6 text-xs text-slate-600">
                          {opt.detail}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="receipt-rule pt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-owner"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Nama Lengkap Pemilik
                  </label>
                  <input
                    id="reg-owner"
                    type="text"
                    required
                    autoComplete="name"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Nama lengkap Anda"
                    className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-email"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Email Aktif (Untuk Verifikasi Resend)
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="pemilik@usahaanda.id"
                    className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Kata Sandi Baru (Minimal 8 Karakter)
                </label>
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  className="w-full min-h-11 rounded-lg border border-slate-500 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-500"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-emerald-700"
                />
                <span>
                  Saya menyetujui{" "}
                  <Link href="/ketentuan" className="font-bold text-emerald-800 underline">
                    Syarat Layanan
                  </Link>{" "}
                  dan{" "}
                  <Link href="/privasi" className="font-bold text-emerald-800 underline">
                    Kebijakan Privasi
                  </Link>{" "}
                  HPPin.
                </span>
              </label>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-600/50 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
                >
                  {error}
                </div>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={loading}>
                {loading
                  ? "Menyiapkan ruang kerja usaha..."
                  : "Buat Akun Usaha & Mulai Uji Coba 14 Hari"}
              </Button>
            </form>
          </Card>
        </section>
      </main>

      <footer className="border-t border-slate-300 bg-white py-4 text-center text-xs text-slate-600">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-4 px-4">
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
