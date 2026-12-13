"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/card";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("Memverifikasi token email Anda...");

  useEffect(() => {
    if (!token) {
      setState("error");
      setMessage("Tautan tidak memiliki token verifikasi.");
      return;
    }
    fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          setState("error");
          setMessage(data.error || "Verifikasi email gagal.");
          return;
        }
        setState("ok");
        setMessage(`Alamat email ${data.email} telah terverifikasi.`);
      })
      .catch(() => {
        setState("error");
        setMessage("Gagal menghubungi server verifikasi.");
      });
  }, [token]);

  return (
    <div className="space-y-4">
      <div
        role="status"
        className={`rounded-lg border p-4 text-xs font-semibold ${
          state === "ok"
            ? "border-emerald-600/50 bg-emerald-50 text-emerald-900"
            : state === "error"
              ? "border-rose-600/50 bg-rose-50 text-rose-800"
              : "border-slate-300 bg-slate-100 text-slate-700"
        }`}
      >
        {message}
      </div>
      <Link
        href="/"
        className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800"
      >
        Buka Dashboard Usaha
      </Link>
    </div>
  );
}

export default function VerifikasiEmailPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10 space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">
          Verifikasi Email Usaha
        </h1>
        <Card className="p-6">
          <Suspense fallback={<p className="text-xs text-slate-600">Memeriksa tautan...</p>}>
            <VerifyEmailContent />
          </Suspense>
        </Card>
      </main>
    </div>
  );
}
