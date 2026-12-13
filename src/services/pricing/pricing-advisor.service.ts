import { GoogleGenAI } from "@google/genai";
import {
  calculatePriceRecommendation,
  PriceRecommendationResult,
} from "@/domain/pricing/recommender";
import { formatRupiah } from "@/lib/formatters";
import { isGeminiConfigured } from "@/services/ai/gemini-extractor";

export function buildFallbackPricingExplanation(
  menuName: string,
  rec: PriceRecommendationResult
): string {
  const diff = rec.psychologicalPrice - rec.currentSellingPrice;
  const parts: string[] = [];

  if (rec.currentMarginPct < rec.targetMarginPct) {
    parts.push(
      `Margin "${menuName}" saat ini (${rec.currentMarginPct}%) berada di bawah target ${rec.targetMarginPct}% dengan HPP ${formatRupiah(rec.hppPerPortion)}/porsi.`
    );
  } else {
    parts.push(
      `Margin "${menuName}" saat ini sudah sehat di ${rec.currentMarginPct}% (HPP ${formatRupiah(rec.hppPerPortion)}/porsi).`
    );
  }

  if (diff > 0) {
    parts.push(
      `Disarankan menyesuaikan harga ke ${formatRupiah(rec.psychologicalPrice)} (naik ${formatRupiah(diff)}) untuk mengunci margin aktual ${rec.actualMarginPct}% atau kurangi porsi bahan termahal.`
    );
  } else {
    parts.push(
      `Harga psikologis ${formatRupiah(rec.psychologicalPrice)} menjaga laba kotor ${formatRupiah(rec.profitPerPortion)}/porsi.`
    );
  }

  if (rec.competitorPrice) {
    if (rec.competitorPosition === "ABOVE_COMPETITOR") {
      parts.push(
        `Karena ${formatRupiah(Math.abs(rec.competitorDiffRp ?? 0))} di atas kompetitor (${formatRupiah(rec.competitorPrice)}), tonjolkan porsi sambal/paket bundling Es Teh.`
      );
    } else {
      parts.push(
        `Masih kompetitif terhadap harga pasar sekitar (${formatRupiah(rec.competitorPrice)}).`
      );
    }
  }

  return parts.join(" ");
}

/**
 * Menghasilkan penjelasan strategi harga ringkas berbahasa Indonesia via Gemini Flash
 * (otomatis fallback ke analisis rule-based apabila GEMINI_API_KEY kosong/offline).
 */
export async function generatePricingExplanation(
  menuName: string,
  rec: PriceRecommendationResult
): Promise<string> {
  if (!isGeminiConfigured()) {
    return buildFallbackPricingExplanation(menuName, rec);
  }

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
    const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

    const prompt = `Kamu adalah konsultan bisnis kuliner UMKM Indonesia. Berikan penjelasan singkat (maksimal 3 kalimat padat, Bahasa Indonesia praktis untuk pemilik warung/kafe) atas rekomendasi harga berikut:
- Menu: ${menuName}
- HPP per porsi saat ini: Rp${rec.hppPerPortion}
- Harga jual sekarang: Rp${rec.currentSellingPrice} (Margin: ${rec.currentMarginPct}%)
- Target margin: ${rec.targetMarginPct}%
- Rekomendasi harga psikologis: Rp${rec.psychologicalPrice} (Margin aktual: ${rec.actualMarginPct}%, Laba kotor: Rp${rec.profitPerPortion}/porsi)
- Harga kompetitor sekitar: ${rec.competitorPrice ? `Rp${rec.competitorPrice}` : "tidak diisi"}
- Break-even bulanan: ${rec.breakEvenMonthlyPortions ? `${rec.breakEvenMonthlyPortions} porsi/bulan` : "tidak diisi"}`;

    const response = await ai.models.generateContent({
      model: modelName,
      contents: prompt,
      config: { temperature: 0.3 },
    });

    const text = response.text?.trim();
    return text && text.length > 15
      ? text
      : buildFallbackPricingExplanation(menuName, rec);
  } catch {
    return buildFallbackPricingExplanation(menuName, rec);
  }
}

export { calculatePriceRecommendation };
