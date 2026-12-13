export type BaseUnitType = "g" | "ml" | "pcs";

export interface CustomUnitMapping {
  unitName: string;
  toBaseFactor: number;
}

interface BuiltinUnitDef {
  canonical: string;
  baseUnit: BaseUnitType;
  toBaseFactor: number;
}

const BUILTIN_UNITS: Record<string, BuiltinUnitDef> = {
  // Berat -> gram (g)
  g: { canonical: "g", baseUnit: "g", toBaseFactor: 1 },
  gr: { canonical: "g", baseUnit: "g", toBaseFactor: 1 },
  gram: { canonical: "g", baseUnit: "g", toBaseFactor: 1 },
  ons: { canonical: "ons", baseUnit: "g", toBaseFactor: 100 },
  on: { canonical: "ons", baseUnit: "g", toBaseFactor: 100 },
  hg: { canonical: "ons", baseUnit: "g", toBaseFactor: 100 },
  kg: { canonical: "kg", baseUnit: "g", toBaseFactor: 1000 },
  kilo: { canonical: "kg", baseUnit: "g", toBaseFactor: 1000 },
  kilogram: { canonical: "kg", baseUnit: "g", toBaseFactor: 1000 },
  kwintal: { canonical: "kwintal", baseUnit: "g", toBaseFactor: 100_000 },

  // Volume -> mililiter (ml)
  ml: { canonical: "ml", baseUnit: "ml", toBaseFactor: 1 },
  mililiter: { canonical: "ml", baseUnit: "ml", toBaseFactor: 1 },
  cc: { canonical: "ml", baseUnit: "ml", toBaseFactor: 1 },
  l: { canonical: "liter", baseUnit: "ml", toBaseFactor: 1000 },
  lt: { canonical: "liter", baseUnit: "ml", toBaseFactor: 1000 },
  ltr: { canonical: "liter", baseUnit: "ml", toBaseFactor: 1000 },
  liter: { canonical: "liter", baseUnit: "ml", toBaseFactor: 1000 },

  // Hitungan -> pcs
  pcs: { canonical: "pcs", baseUnit: "pcs", toBaseFactor: 1 },
  pc: { canonical: "pcs", baseUnit: "pcs", toBaseFactor: 1 },
  buah: { canonical: "pcs", baseUnit: "pcs", toBaseFactor: 1 },
  bh: { canonical: "pcs", baseUnit: "pcs", toBaseFactor: 1 },
  biji: { canonical: "pcs", baseUnit: "pcs", toBaseFactor: 1 },
  butir: { canonical: "butir", baseUnit: "pcs", toBaseFactor: 1 },
  btr: { canonical: "butir", baseUnit: "pcs", toBaseFactor: 1 },
  potong: { canonical: "potong", baseUnit: "pcs", toBaseFactor: 1 },
  ptg: { canonical: "potong", baseUnit: "pcs", toBaseFactor: 1 },
  lembar: { canonical: "lembar", baseUnit: "pcs", toBaseFactor: 1 },
  lbr: { canonical: "lembar", baseUnit: "pcs", toBaseFactor: 1 },
  lusin: { canonical: "lusin", baseUnit: "pcs", toBaseFactor: 12 },
  lsn: { canonical: "lusin", baseUnit: "pcs", toBaseFactor: 12 },
  kodi: { canonical: "kodi", baseUnit: "pcs", toBaseFactor: 20 },
};

/**
 * Daftar satuan kemasan umum F&B Indonesia yang sah muncul di nota suplier,
 * meskipun faktor konversinya bergantung pada masing-masing bahan (`ingredient_units`).
 */
const KNOWN_PACKAGING_UNITS = new Set([
  "pak",
  "pack",
  "bungkus",
  "bks",
  "ikat",
  "ikt",
  "papan",
  "ppn",
  "ekor",
  "ekr",
  "sak",
  "karung",
  "krg",
  "dus",
  "box",
  "karton",
  "krt",
  "bal",
  "ball",
  "botol",
  "btl",
  "kaleng",
  "klg",
  "jerigen",
  "jrg",
  "pouch",
  "galon",
  "renteng",
  "rtg",
  "slop",
  "sisir",
  "tabung",
  "tbg",
]);

export function normalizeUnitString(rawUnit: string): string {
  return rawUnit
    .trim()
    .toLowerCase()
    .replace(/[.,]/g, "")
    .replace(/\s+/g, "");
}

/**
 * Mengecek apakah satuan dari hasil OCR masuk akal untuk konteks belanja F&B Indonesia.
 * Mendukung pola komposit seperti `karung25kg`, `pouch2l`, `pak5kg`, `250gr`.
 */
export function isReasonableFnbUnit(rawUnit: string): boolean {
  const cleaned = normalizeUnitString(rawUnit);
  if (!cleaned || cleaned.length > 20) return false;
  if (/^\d+$/.test(cleaned)) return false;

  if (BUILTIN_UNITS[cleaned] || KNOWN_PACKAGING_UNITS.has(cleaned)) {
    return true;
  }

  // Pola kemasan terukur seperti "pouch2l", "karung25kg", "pak10", "500ml", "250g"
  if (/^([a-z]+)?\d+(g|gr|kg|ons|ml|l|lt|liter|pcs|btr)?$/.test(cleaned)) {
    return true;
  }

  return false;
}

/**
 * Mengekstrak faktor otomatis dari nama satuan komposit (misal "karung25kg" -> 25000 g, "pouch2l" -> 2000 ml).
 */
function parseEmbeddedMeasureFactor(
  cleanedUnit: string,
  targetBaseUnit: BaseUnitType
): number | null {
  const match = cleanedUnit.match(
    /^[a-z]*?(\d+(?:\.\d+)?)(kg|g|gr|ons|l|lt|liter|ml|pcs|btr)$/
  );
  if (!match) return null;

  const amount = Number(match[1]);
  const suffix = match[2];
  const suffixDef = BUILTIN_UNITS[suffix];

  if (!suffixDef || suffixDef.baseUnit !== targetBaseUnit || amount <= 0) {
    return null;
  }
  return amount * suffixDef.toBaseFactor;
}

export interface UnitConversionResult {
  baseQty: number;
  conversionFactor: number;
  matchedUnit: string;
}

/**
 * Mengonversi kuantitas dari satuan struk/resep ke `base_unit` bahan (`g`, `ml`, atau `pcs`).
 * Prioritas:
 * 1. Custom unit spesifik bahan (`ingredient_units`, misal 1 papan tempe = 400 g)
 * 2. Standar metrik bawaan jika dimensi cocok (`kg` -> `1000 g`, `liter` -> `1000 ml`)
 * 3. Satuan kemasan terukur (`pouch2l` -> `2000 ml`)
 */
export function convertToBaseUnit(
  qty: number,
  rawUnit: string,
  targetBaseUnit: BaseUnitType,
  customUnits: CustomUnitMapping[] = []
): UnitConversionResult | null {
  if (!Number.isFinite(qty) || qty < 0) {
    return null;
  }

  const cleaned = normalizeUnitString(rawUnit);

  // 1. Cek custom unit spesifik bahan terlebih dahulu
  for (const cu of customUnits) {
    if (normalizeUnitString(cu.unitName) === cleaned && cu.toBaseFactor > 0) {
      return {
        baseQty: Number((qty * cu.toBaseFactor).toFixed(3)),
        conversionFactor: cu.toBaseFactor,
        matchedUnit: cu.unitName,
      };
    }
  }

  // 2. Cek konversi metrik standar
  const builtin = BUILTIN_UNITS[cleaned];
  if (builtin && builtin.baseUnit === targetBaseUnit) {
    return {
      baseQty: Number((qty * builtin.toBaseFactor).toFixed(3)),
      conversionFactor: builtin.toBaseFactor,
      matchedUnit: builtin.canonical,
    };
  }

  // 3. Cek pola kemasan terukur seperti "karung25kg" atau "pouch2l"
  const embeddedFactor = parseEmbeddedMeasureFactor(cleaned, targetBaseUnit);
  if (embeddedFactor !== null) {
    return {
      baseQty: Number((qty * embeddedFactor).toFixed(3)),
      conversionFactor: embeddedFactor,
      matchedUnit: cleaned,
    };
  }

  return null;
}

/**
 * Menghitung biaya per base_unit dalam mili-Rupiah (BIGINT) agar bebas rounding drift.
 * Contoh: Beli 2 kg seharga total Rp150.000 -> baseQty = 2000 g ->
 * (150.000 * 1.000) / 2000 = 75.000 mili-Rp/g (setara Rp75/g).
 */
export function calculateCostPerBaseMilli(
  totalPriceRupiah: number,
  baseQty: number
): bigint {
  if (baseQty <= 0 || totalPriceRupiah < 0) {
    throw new Error("baseQty harus > 0 dan totalPriceRupiah tidak boleh negatif");
  }
  const milliTotal = Math.round(totalPriceRupiah * 1000);
  return BigInt(Math.round(milliTotal / baseQty));
}
