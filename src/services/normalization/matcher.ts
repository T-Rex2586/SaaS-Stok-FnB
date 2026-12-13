import { GoogleGenAI, Type } from "@google/genai";
import { Prisma } from "@prisma/client";
import {
  IngredientMatchSuggestion,
  matchSingleReceiptItem,
} from "@/domain/normalization/fuzzy-matcher";
import { isGeminiConfigured } from "@/services/ai/gemini-extractor";

/**
 * Mencocokkan daftar nama item struk ke master bahan tenant:
 * 1. Exact alias historis (`ingredient_aliases`)
 * 2. Fuzzy trigram + ekspansi singkatan F&B Indonesia
 * 3. Saran semantik Gemini Flash untuk item yang belum cocok (bila GEMINI_API_KEY tersedia)
 */
export async function matchReceiptItemsForTenant(
  tx: Prisma.TransactionClient,
  rawItemNames: string[],
  supplierId?: string | null
): Promise<IngredientMatchSuggestion[]> {
  const [ingredients, aliases] = await Promise.all([
    tx.ingredient.findMany({
      select: { id: true, name: true, baseUnit: true },
      orderBy: { name: "asc" },
    }),
    tx.ingredientAlias.findMany({
      select: {
        rawName: true,
        normalizedName: true,
        ingredientId: true,
        supplierId: true,
      },
    }),
  ]);

  const initialMatches = rawItemNames.map((rawName) =>
    matchSingleReceiptItem(rawName, ingredients, aliases, supplierId)
  );

  // Cari indeks item yang masih UNMATCHED atau skor rendah (< 0.55) untuk dibantu Gemini
  const ambiguousIndices = initialMatches
    .map((m, idx) => (m.matchSource === "UNMATCHED" || m.matchScore < 0.55 ? idx : -1))
    .filter((idx) => idx !== -1);

  if (ambiguousIndices.length > 0 && ingredients.length > 0 && isGeminiConfigured()) {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
      const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

      const prompt = `Cocokkan nama item nota belanja berikut ke daftar Master Bahan Baku UMKM F&B.
Jika item jelas bukan bagian dari Master Bahan (misal sabun cuci atau barang pribadi), isi matchedIngredientId dengan null.

Master Bahan Baku:
${JSON.stringify(ingredients.map((i) => ({ id: i.id, name: i.name })))}

Item Nota yang perlu dicocokkan:
${JSON.stringify(ambiguousIndices.map((idx) => ({ index: idx, rawName: rawItemNames[idx] })))}`;

      const res = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                index: { type: Type.INTEGER },
                matchedIngredientId: { type: Type.STRING, nullable: true },
                confidence: { type: Type.NUMBER },
              },
              required: ["index", "matchedIngredientId", "confidence"],
            },
          },
        },
      });

      if (res.text) {
        const suggestions = JSON.parse(res.text) as Array<{
          index: number;
          matchedIngredientId: string | null;
          confidence: number;
        }>;
        const ingMap = new Map(ingredients.map((i) => [i.id, i]));

        for (const sug of suggestions) {
          if (
            sug.matchedIngredientId &&
            ingMap.has(sug.matchedIngredientId) &&
            sug.confidence >= 0.6 &&
            initialMatches[sug.index]
          ) {
            const matched = ingMap.get(sug.matchedIngredientId)!;
            initialMatches[sug.index] = {
              ingredientId: matched.id,
              ingredientName: matched.name,
              matchScore: Number(Math.min(0.95, sug.confidence).toFixed(2)),
              matchSource: "LLM_SUGGESTION",
              alternatives: initialMatches[sug.index].alternatives,
            };
          }
        }
      }
    } catch {
      // Abaikan kegagalan LLM saran tambahan; tetap gunakan hasil fuzzy lokal
    }
  }

  return initialMatches;
}
