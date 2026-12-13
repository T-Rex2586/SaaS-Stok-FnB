"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Camera, CheckCircle2, Clock, ReceiptText } from "lucide-react";
import { Badge, Card } from "@/components/ui/card";
import { formatRupiah, formatTanggalWIB } from "@/lib/formatters";

interface ReceiptListItem {
  id: string;
  supplierNameRaw: string | null;
  receiptNumber: string | null;
  receiptDate: string;
  totalAmount: number;
  status: "DRAFT_REVIEW" | "CONFIRMED" | "CANCELLED";
  ocrProvider: string;
  supplier: { name: string } | null;
  _count: { items: number };
}

export default function DaftarStrukPage() {
  const [receipts, setReceipts] = useState<ReceiptListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/receipts")
      .then((r) => r.json())
      .then((d) => setReceipts(d.receipts ?? []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Nota & Struk Belanja Suplier
          </h1>
          <p className="text-sm text-slate-500">
            Foto struk belanja harian untuk memperbarui stok bahan dan HPP menu otomatis.
          </p>
        </div>
        <Link
          href="/struk/upload"
          className="inline-flex items-center justify-center gap-2 self-start rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <Camera className="h-4 w-4" />
          Scan Struk Baru
        </Link>
      </div>

      {loading ? (
        <Card className="h-40 animate-pulse bg-slate-100" />
      ) : receipts.length === 0 ? (
        <Card className="p-8 text-center space-y-3">
          <ReceiptText className="mx-auto h-10 w-10 text-slate-400" />
          <p className="text-sm font-medium text-slate-700">
            Belum ada nota belanja yang diunggah.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {receipts.map((r) => (
            <Card
              key={r.id}
              className={`p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${
                r.status === "DRAFT_REVIEW" ? "border-amber-300 bg-amber-50/30" : ""
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900 text-sm sm:text-base">
                    {r.supplier?.name || r.supplierNameRaw || "Suplier Umum"}
                  </span>
                  {r.status === "DRAFT_REVIEW" ? (
                    <Badge tone="warning">
                      <Clock className="h-3 w-3" /> Perlu Review
                    </Badge>
                  ) : (
                    <Badge tone="success">
                      <CheckCircle2 className="h-3 w-3" /> Masuk Stok
                    </Badge>
                  )}
                  <Badge tone="neutral">{r.ocrProvider}</Badge>
                </div>
                <p className="text-xs text-slate-500">
                  Tanggal: {formatTanggalWIB(r.receiptDate)} • {r._count.items} item bahan
                  {r.receiptNumber ? ` • No: ${r.receiptNumber}` : ""}
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4">
                <span className="text-base font-bold text-slate-900">
                  {formatRupiah(r.totalAmount)}
                </span>
                <Link
                  href={`/struk/${r.id}/review`}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                    r.status === "DRAFT_REVIEW"
                      ? "bg-amber-600 text-white hover:bg-amber-700"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {r.status === "DRAFT_REVIEW" ? "Review & Simpan" : "Lihat Detail"}
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
