import Link from "next/link";
import { Card } from "@/components/ui/card";

export default function KebijakanPrivasiPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4">
          <Link href="/masuk" className="font-bold text-slate-900">
            HPPin Indonesia
          </Link>
          <Link
            href="/masuk"
            className="inline-flex min-h-11 items-center rounded-xl border border-slate-500 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            Kembali
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">
          Kebijakan Privasi Data Usaha
        </h1>

        <Card className="p-6 space-y-4 text-sm leading-relaxed text-slate-700">
          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">
              1. Data yang Dikumpulkan
            </h2>
            <p>
              Kami menyimpan nama usaha, alamat cabang, email pengguna, foto struk belanja suplier yang Anda unggah, komposisi resep menu, serta catatan stok dan penjualan yang Anda masukkan ke aplikasi.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">
              2. Isolasi Data Antar-Usaha
            </h2>
            <p>
              Setiap baris data di database PostgreSQL HPPin dipisahkan menggunakan kebijakan Row-Level Security (RLS) berbasis `tenant_id`, dan berkas foto struk disimpan di bawah direktori khusus usaha Anda pada penyimpanan objek Cloudflare R2 sehingga tidak dapat diakses oleh akun usaha lain.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">
              3. Pemrosesan Pihak Ketiga
            </h2>
            <p>
              Untuk menjalankan fungsi aplikasi, HPPin menggunakan layanan eksternal berikut sesuai kebutuhan fitur:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Cloudflare R2 untuk penyimpanan berkas foto nota belanja.</li>
              <li>Google Gemini API untuk mengekstrak teks nota dan menyusun penjelasan rekomendasi harga (atau Tesseract lokal bila dijalankan tanpa kunci API eksternal).</li>
              <li>Resend untuk pengiriman email verifikasi pendaftaran, undangan staf, atur ulang kata sandi, dan peringatan margin.</li>
            </ul>
          </section>
        </Card>
      </main>
    </div>
  );
}
