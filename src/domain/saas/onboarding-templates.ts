export type BusinessPresetKey =
  | "WARUNG_AYAM"
  | "KEDAI_KOPI"
  | "WARUNG_NASI"
  | "KOSONG";

export interface PresetIngredientDef {
  name: string;
  category: string;
  baseUnit: "g" | "ml" | "pcs";
  minStock: number;
  units: Array<{ unitName: string; toBaseFactor: number }>;
}

export const BUSINESS_PRESETS: Record<
  BusinessPresetKey,
  { label: string; description: string; ingredients: PresetIngredientDef[] }
> = {
  WARUNG_AYAM: {
    label: "Warung Ayam / Geprek / Penyetan",
    description: "Memuat bahan dasar ayam potong, cabai, bawang, minyak, tepung, dan beras.",
    ingredients: [
      {
        name: "Ayam Broiler Potong",
        category: "Protein",
        baseUnit: "pcs",
        minStock: 30,
        units: [{ unitName: "ekor", toBaseFactor: 8 }],
      },
      {
        name: "Cabai Rawit Merah",
        category: "Bumbu",
        baseUnit: "g",
        minStock: 1000,
        units: [
          { unitName: "kg", toBaseFactor: 1000 },
          { unitName: "ons", toBaseFactor: 100 },
        ],
      },
      {
        name: "Bawang Putih",
        category: "Bumbu",
        baseUnit: "g",
        minStock: 500,
        units: [{ unitName: "kg", toBaseFactor: 1000 }],
      },
      {
        name: "Minyak Goreng",
        category: "Sembako",
        baseUnit: "ml",
        minStock: 3000,
        units: [
          { unitName: "liter", toBaseFactor: 1000 },
          { unitName: "pouch2l", toBaseFactor: 2000 },
        ],
      },
      {
        name: "Tepung Terigu",
        category: "Sembako",
        baseUnit: "g",
        minStock: 2000,
        units: [{ unitName: "kg", toBaseFactor: 1000 }],
      },
      {
        name: "Beras Putih",
        category: "Sembako",
        baseUnit: "g",
        minStock: 5000,
        units: [
          { unitName: "kg", toBaseFactor: 1000 },
          { unitName: "karung25kg", toBaseFactor: 25000 },
        ],
      },
    ],
  },
  KEDAI_KOPI: {
    label: "Kedai Kopi & Minuman",
    description: "Memuat biji kopi, susu cair, gula aren, krimer, cup, dan es kristal.",
    ingredients: [
      {
        name: "Biji Kopi House Blend",
        category: "Kopi",
        baseUnit: "g",
        minStock: 1000,
        units: [{ unitName: "kg", toBaseFactor: 1000 }],
      },
      {
        name: "Susu UHT Full Cream",
        category: "Susu",
        baseUnit: "ml",
        minStock: 4000,
        units: [{ unitName: "liter", toBaseFactor: 1000 }],
      },
      {
        name: "Gula Aren Cair",
        category: "Pemanis",
        baseUnit: "ml",
        minStock: 1000,
        units: [{ unitName: "liter", toBaseFactor: 1000 }],
      },
      {
        name: "Es Batu Kristal",
        category: "Minuman",
        baseUnit: "g",
        minStock: 5000,
        units: [{ unitName: "pak5kg", toBaseFactor: 5000 }],
      },
    ],
  },
  WARUNG_NASI: {
    label: "Warung Makan / Katering Harian",
    description: "Memuat beras, telur ayam, minyak goreng, cabai merah, bawang merah, dan gula.",
    ingredients: [
      {
        name: "Beras Putih",
        category: "Sembako",
        baseUnit: "g",
        minStock: 10000,
        units: [
          { unitName: "kg", toBaseFactor: 1000 },
          { unitName: "karung25kg", toBaseFactor: 25000 },
        ],
      },
      {
        name: "Telur Ayam Negeri",
        category: "Protein",
        baseUnit: "pcs",
        minStock: 30,
        units: [{ unitName: "tray", toBaseFactor: 30 }],
      },
      {
        name: "Minyak Goreng",
        category: "Sembako",
        baseUnit: "ml",
        minStock: 4000,
        units: [{ unitName: "liter", toBaseFactor: 1000 }],
      },
      {
        name: "Bawang Merah",
        category: "Bumbu",
        baseUnit: "g",
        minStock: 1000,
        units: [{ unitName: "kg", toBaseFactor: 1000 }],
      },
    ],
  },
  KOSONG: {
    label: "Mulai dari Kosong",
    description: "Tanpa bahan awal, isi sendiri sesuai kebutuhan dapur Anda.",
    ingredients: [],
  },
};
