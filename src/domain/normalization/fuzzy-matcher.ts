export interface MasterIngredientCandidate {
  id: string;
  name: string;
  baseUnit: "g" | "ml" | "pcs";
}

export interface AliasCandidate {
  rawName: string;
  normalizedName: string;
  ingredientId: string;
  supplierId?: string | null;
}

export interface IngredientMatchSuggestion {
  ingredientId: string | null;
  ingredientName: string | null;
  matchScore: number; // 0.00 - 1.00
  matchSource: "ALIAS_EXACT" | "FUZZY_LOCAL" | "LLM_SUGGESTION" | "UNMATCHED";
  alternatives: Array<{
    ingredientId: string;
    ingredientName: string;
    score: number;
  }>;
}

const INDONESIAN_FNB_ABBREVIATIONS: Record<string, string> = {
  cabe: "cabai",
  cb: "cabai",
  rwt: "rawit",
  mrh: "merah",
  krg: "keriting",
  bwg: "bawang",
  bw: "bawang",
  pth: "putih",
  aym: "ayam",
  brlr: "broiler",
  ptg: "potong",
  dd: "dada",
  ph: "paha",
  myk: "minyak",
  mnk: "minyak",
  minyakita: "minyak goreng",
  grg: "goreng",
  trg: "tepung terigu",
  tpg: "tepung",
  mzn: "maizena",
  gl: "gula",
  gulaku: "gula pasir",
  psr: "pasir",
  brs: "beras",
  tlr: "telur",
  th: "tahu",
  tmp: "tempe",
};

/**
 * Menormalkan teks item struk (huruf kecil, hapus ukuran kemasan di akhir, ekspansi singkatan umum F&B).
 */
export function normalizeIngredientText(raw: string, expandAbbr = true): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b\d+(?:[.,]\d+)?\s*(kg|gr|g|ons|ml|liter|lt|l|pcs|pak|bks)\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!expandAbbr) return cleaned;

  return cleaned
    .split(" ")
    .filter(Boolean)
    .map((tok) => INDONESIAN_FNB_ABBREVIATIONS[tok] ?? tok)
    .join(" ");
}

function buildTrigrams(s: string): Set<string> {
  const padded = `  ${s} `;
  const set = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

/**
 * Menghitung skor kemiripan gabungan (Dice Trigram + Jaccard Token Overlap) dalam rentang 0..1.
 */
export function computeIngredientSimilarity(rawItemName: string, masterName: string): number {
  const normRaw = normalizeIngredientText(rawItemName, true);
  const normMaster = normalizeIngredientText(masterName, true);

  if (!normRaw || !normMaster) return 0;
  if (normRaw === normMaster) return 1;

  // Dice coefficient atas trigram karakter
  const triA = buildTrigrams(normRaw);
  const triB = buildTrigrams(normMaster);
  let intersection = 0;
  for (const t of triA) {
    if (triB.has(t)) intersection++;
  }
  const dice = (2 * intersection) / (triA.size + triB.size);

  // Token overlap (memberi bobot kuat jika kata kunci utama seperti "cabai rawit" cocok)
  const tokA = new Set(normRaw.split(" ").filter((w) => w.length > 1));
  const tokB = new Set(normMaster.split(" ").filter((w) => w.length > 1));
  let tokInter = 0;
  for (const w of tokA) {
    if (tokB.has(w)) tokInter++;
  }
  const tokUnion = new Set([...tokA, ...tokB]).size;
  const tokenScore = tokUnion > 0 ? tokInter / tokUnion : 0;

  return Number((dice * 0.55 + tokenScore * 0.45).toFixed(3));
}

/**
 * Mencocokkan satu nama item struk terhadap daftar alias historis dan master bahan baku.
 */
export function matchSingleReceiptItem(
  rawName: string,
  masterIngredients: MasterIngredientCandidate[],
  aliases: AliasCandidate[] = [],
  supplierId?: string | null,
  minFuzzyThreshold = 0.42
): IngredientMatchSuggestion {
  const rawExactKey = rawName.trim().toLowerCase().replace(/\s+/g, " ");
  const masterMap = new Map(masterIngredients.map((m) => [m.id, m]));

  // 1. Cek kecocokan persis di tabel alias suplier/tenant
  const exactAlias =
    aliases.find(
      (a) =>
        a.normalizedName === rawExactKey &&
        supplierId &&
        a.supplierId === supplierId
    ) ?? aliases.find((a) => a.normalizedName === rawExactKey);

  if (exactAlias) {
    const ing = masterMap.get(exactAlias.ingredientId);
    if (ing) {
      return {
        ingredientId: ing.id,
        ingredientName: ing.name,
        matchScore: 0.99,
        matchSource: "ALIAS_EXACT",
        alternatives: [],
      };
    }
  }

  // 2. Hitung skor fuzzy ke semua master bahan
  const ranked = masterIngredients
    .map((ing) => ({
      ingredientId: ing.id,
      ingredientName: ing.name,
      score: computeIngredientSimilarity(rawName, ing.name),
    }))
    .sort((a, b) => b.score - a.score);

  const top = ranked[0];
  const alternatives = ranked.slice(0, 3).filter((r) => r.score >= 0.25);

  if (top && top.score >= minFuzzyThreshold) {
    return {
      ingredientId: top.ingredientId,
      ingredientName: top.ingredientName,
      matchScore: top.score,
      matchSource: "FUZZY_LOCAL",
      alternatives,
    };
  }

  return {
    ingredientId: null,
    ingredientName: null,
    matchScore: top?.score ?? 0,
    matchSource: "UNMATCHED",
    alternatives,
  };
}
