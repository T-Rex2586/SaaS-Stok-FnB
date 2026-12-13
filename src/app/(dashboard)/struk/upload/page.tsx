"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, FileText, ScanLine, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const SAMPLE_NOTA_PASAR = `LAPAK SAYUR PAK SLAMET
Tgl: 03/12/2026
Cabe Rwt Mrh Setan 2 kg x 80.000 = 160.000
Bwg Pth Kating 1,5 kg x 46.000 = 69.000
Tahu Putih 3 pak10 x 7.500 = 22.500
TOTAL BAYAR Rp 251.500
TUNAI Rp 260.000
KEMBALI Rp 8.500`;

/**
 * Kompresi gambar di browser menggunakan Canvas ke WebP maks 1400px
 * agar upload cepat di jaringan seluler & ekstraksi Gemini Flash optimal.
 */
async function compressImageToWebp(file: File): Promise<File> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1400;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(new File([blob], "receipt.webp", { type: "image/webp" }));
        },
        "image/webp",
        0.84
      );
    };
    img.onerror = () => resolve(file);
    img.src = url;
  });
}

export default function UploadStrukPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"PHOTO" | "TEXT">("PHOTO");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [ocrText, setOcrText] = useState(SAMPLE_NOTA_PASAR);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quotaReached, setQuotaReached] = useState(false);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const compressed = await compressImageToWebp(file);
    setSelectedFile(compressed);
    setPreviewUrl(URL.createObjectURL(compressed));
  }

  async function handleExtract() {
    setLoading(true);
    setError(null);
    try {
      let res: Response;
      if (mode === "PHOTO") {
        if (!selectedFile) {
          setError("Pilih atau ambil foto struk terlebih dahulu.");
          setLoading(false);
          return;
        }
        const fd = new FormData();
        fd.append("file", selectedFile);
        res = await fetch("/api/receipts/extract", {
          method: "POST",
          body: fd,
        });
      } else {
        res = await fetch("/api/receipts/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ocrText }),
        });
      }

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal mengekstrak nota");
        setQuotaReached(res.status === 402 || data.code === "QUOTA_EXCEEDED");
        return;
      }

      router.push(`/struk/${data.receipt.id}/review`);
    } catch {
      setError("Terjadi gangguan saat memproses nota.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
          Scan Struk / Nota Suplier
        </h1>
        <p className="text-sm text-slate-500">
          AI mengekstrak nama suplier, tanggal, qty, harga, serta mencocokkan otomatis ke bahan baku Anda.
        </p>
      </div>

      <div className="grid grid-cols-2 rounded-xl border border-slate-200 bg-white p-1">
        <button
          type="button"
          onClick={() => setMode("PHOTO")}
          className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
            mode === "PHOTO"
              ? "bg-emerald-600 text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Camera className="h-4 w-4" />
          Foto / Kamera Struk
        </button>
        <button
          type="button"
          onClick={() => setMode("TEXT")}
          className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
            mode === "TEXT"
              ? "bg-emerald-600 text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <FileText className="h-4 w-4" />
          Teks Nota WA / Demo Cepat
        </button>
      </div>

      {mode === "PHOTO" ? (
        <Card className="p-6 space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 px-4 py-8 text-center transition hover:bg-emerald-50">
            <UploadCloud className="h-10 w-10 text-emerald-600 mb-2" />
            <span className="text-sm font-semibold text-slate-800">
              Ketuk untuk Buka Kamera atau Pilih Foto Struk
            </span>
            <span className="mt-1 text-xs text-slate-500">
              Mendukung struk kasir thermal & nota tulis tangan (JPG, PNG, WebP)
            </span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          {previewUrl && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-600">
                Pratinjau Struk (Terkompresi WebP):
              </p>
              <img
                src={previewUrl}
                alt="Pratinjau foto nota belanja sebelum diekstrak"
                width={800}
                height={600}
                className="max-h-80 w-full rounded-xl border border-slate-300 object-contain bg-slate-900/5"
              />
            </div>
          )}

          <div className="rounded-xl bg-slate-100 p-3 text-xs text-slate-700 flex items-start gap-2">
            <ScanLine className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" aria-hidden={true} />
            <span>
              Berkas foto diunggah terisolasi ke <strong>Cloudflare R2</strong> (atau penyimpanan lokal saat dev) dan diekstrak menggunakan <strong>Gemini Flash Vision</strong> dengan cadangan <strong>Tesseract.js</strong>.
            </span>
          </div>
        </Card>
      ) : (
        <Card className="p-6 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Tempel Teks Nota Suplier (WhatsApp / Simulasi)
            </label>
            <button
              type="button"
              onClick={() => setOcrText(SAMPLE_NOTA_PASAR)}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              Isi Contoh Kenaikan Cabai Rp80rb/kg
            </button>
          </div>
          <textarea
            rows={8}
            value={ocrText}
            onChange={(e) => setOcrText(e.target.value)}
            className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs focus:border-emerald-600 focus:outline-none"
          />
          <p className="text-xs text-slate-500">
            Cocok untuk nota suplier yang dikirim via chat WhatsApp atau menguji alur kenaikan HPP secara instan.
          </p>
        </Card>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-600/50 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 space-y-2"
        >
          <p>{error}</p>
          {quotaReached && (
            <Link
              href="/pengaturan"
              className="inline-block font-bold text-emerald-800 underline"
            >
              Buka Pengaturan Langganan untuk Menambah Kuota Scan
            </Link>
          )}
        </div>
      )}

      <Button
        type="button"
        size="lg"
        className="w-full"
        disabled={loading}
        onClick={handleExtract}
      >
        {loading
          ? "Mengekstrak & Mencocokkan Bahan..."
          : "Proses Ekstraksi & Lanjut ke Layar Review"}
      </Button>
    </div>
  );
}
