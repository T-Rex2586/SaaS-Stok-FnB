/**
 * Draft pesan pesan-ulang (reorder) ke suplier: normalisasi nomor WhatsApp
 * Indonesia, saran jumlah dari ambang stok minimum, pesan siap-kirim, dan
 * ringkasan digest untuk alert (dashboard / Telegram / n8n).
 */

export interface ReorderDraftInput {
  ingredientName: string;
  suggestedQty: number;
  baseUnit: string;
  supplierName?: string | null;
  lastPurchaseUnitPrice?: number | null;
  lastPurchaseUnit?: string | null;
}

const WA_MAX_TEXT = 1500;

/** 08xx / 8xx / 62xx / +62xx -> 62xx (format wa.me). Null jika tak valid. */
export function normalizePhoneToWaMe(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, "").replace(/^\+/, "");
  if (/^0\d{8,13}$/.test(digits)) return `62${digits.slice(1)}`;
  if (/^62\d{8,13}$/.test(digits)) return digits;
  if (/^8\d{8,12}$/.test(digits)) return `62${digits}`;
  return null;
}

/** Isi ulang hingga 2x stok minimum (minimal 1 unit), dibulatkan ke atas. */
export function suggestReorderQty(currentStock: number, minStock: number): number {
  const target = Math.max(minStock * 2, 1);
  return Math.max(Math.ceil(target - currentStock), 1);
}

export function buildReorderMessage(input: ReorderDraftInput): string {
  const lines = [
    `Halo${input.supplierName ? ` ${input.supplierName}` : ""}, saya mau pesan ulang bahan:`,
    `- ${input.ingredientName} ${input.suggestedQty.toLocaleString("id-ID")} ${input.baseUnit}`,
  ];
  if (input.lastPurchaseUnitPrice && input.lastPurchaseUnit) {
    lines.push(
      `  (harga terakhir Rp ${input.lastPurchaseUnitPrice.toLocaleString("id-ID")}/${input.lastPurchaseUnit})`
    );
  }
  lines.push("Mohon info ketersediaan & harga terkini. Terima kasih.");
  return lines.join("\n").slice(0, WA_MAX_TEXT);
}

export function buildWaMeLink(
  phone: string | null | undefined,
  message: string
): string | null {
  const wa = normalizePhoneToWaMe(phone);
  if (!wa) return null;
  return `https://wa.me/${wa}?text=${encodeURIComponent(message.slice(0, WA_MAX_TEXT))}`;
}

export interface DigestInput {
  lowStock: Array<{ name: string; currentStock: number; minStock: number; baseUnit: string }>;
  priceRises: Array<{
    ingredientName: string;
    changePct: number;
    oldPricePerDisplayUnit: number;
    newPricePerDisplayUnit: number;
    displayUnit: string;
  }>;
  marginBreaches: Array<{ name: string; currentMarginPct: number; targetMarginPct: number }>;
}

export function buildDigestText(input: DigestInput): string {
  const sections: string[] = ["HPPin - Ringkasan Alert Harian"];

  if (input.lowStock.length > 0) {
    sections.push(
      `Stok menipis (${input.lowStock.length}):`,
      ...input.lowStock
        .slice(0, 10)
        .map(
          (i) =>
            `- ${i.name}: sisa ${i.currentStock.toLocaleString("id-ID")}/${i.minStock.toLocaleString("id-ID")} ${i.baseUnit}`
        )
    );
  }

  const rises = input.priceRises.filter((p) => p.changePct > 0);
  if (rises.length > 0) {
    sections.push(
      `Kenaikan harga (${rises.length}):`,
      ...rises
        .slice(0, 10)
        .map(
          (p) =>
            `- ${p.ingredientName}: +${p.changePct}% (Rp ${p.oldPricePerDisplayUnit.toLocaleString("id-ID")} -> Rp ${p.newPricePerDisplayUnit.toLocaleString("id-ID")}/${p.displayUnit})`
        )
    );
  }

  if (input.marginBreaches.length > 0) {
    sections.push(
      `Margin di bawah target (${input.marginBreaches.length}):`,
      ...input.marginBreaches
        .slice(0, 10)
        .map((m) => `- ${m.name}: ${m.currentMarginPct}% (target ${m.targetMarginPct}%)`)
    );
  }

  if (sections.length === 1) {
    sections.push("Tidak ada alert. Stok aman, harga stabil, margin sehat.");
  } else {
    sections.push("Buka dashboard untuk membuat draft pesan ulang via WhatsApp.");
  }

  return sections.join("\n").slice(0, 3900); // batas aman Telegram (4096)
}