import Link from "next/link";
import { Card } from "@/components/ui/card";

export default function SyaratLayananPage() {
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
          Syarat Penggunaan Layanan HPPin
        </h1>

        <Card className="p-6 space-y-4 text-sm leading-relaxed text-slate-700">
          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">
              1. Ruang Lingkup Layanan
            </h2>
            <p>
              HPPin menyediakan alat bantu pencatatan nota suplier, perhitungan Harga Pokok Penjualan (HPP) per porsi berdasarkan resep, dan pemantauan stok bahan baku untuk pelaku usaha kuliner. HPPin bukan perangkat pelaporan pajak atau akuntansi audit resmi.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">
              2. Verifikasi Hasil Pembacaan Nota (OCR)
            </h2>
            <p>
              Pembacaan foto nota secara otomatis dapat mengandung ketidakakuratan akibat kondisi cetakan atau tulisan tangan. Pengguna bertanggung jawab memeriksa dan mengoreksi angka pada layar review sebelum menekan konfirmasi masuk stok.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">
              3. Kuota Paket & Masa Uji Coba
            </h2>
            <p>
              Setiap akun usaha baru memperoleh masa uji coba gratis selama 14 hari dengan batas kuota pembacaan nota bulanan sesuai tabel paket di halaman Pengaturan. Setelah masa uji coba berakhir, pembacaan foto nota baru memerlukan paket aktif, sedangkan data resep dan stok yang sudah tercatat tetap dapat dilihat.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">
              4. Keamanan Akses Tim
            </h2>
            <p>
              Pemilik usaha (`OWNER`) bertanggung jawab atas pemberian dan pencabutan akses akun staf (`STAFF`) melalui menu Pengaturan Usaha.
            </p>
          </section>
        </Card>
      </main>
    </div>
  );
}
