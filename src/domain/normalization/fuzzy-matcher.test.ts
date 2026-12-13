import { describe, expect, it } from "vitest";
import {
  matchSingleReceiptItem,
  type MasterIngredientCandidate,
} from "./fuzzy-matcher";

const SAMPLE_MASTER: MasterIngredientCandidate[] = [
  { id: "ing-ayam", name: "Ayam Broiler Potong", baseUnit: "pcs" },
  { id: "ing-cabai", name: "Cabai Rawit Merah", baseUnit: "g" },
  { id: "ing-bawang", name: "Bawang Putih Kating", baseUnit: "g" },
  { id: "ing-minyak", name: "Minyak Goreng Sawit", baseUnit: "ml" },
  { id: "ing-terigu", name: "Tepung Terigu Protein Tinggi", baseUnit: "g" },
  { id: "ing-gula", name: "Gula Pasir Putih", baseUnit: "g" },
];

describe("Fuzzy Ingredient Matcher (Pure Domain)", () => {
  it("memprioritaskan alias riwayat struk dengan skor 0.99", () => {
    const res = matchSingleReceiptItem("Teh Gopek", SAMPLE_MASTER, [
      {
        rawName: "Teh Gopek",
        normalizedName: "teh gopek",
        ingredientId: "ing-gula",
      },
    ]);
    expect(res.matchSource).toBe("ALIAS_EXACT");
    expect(res.matchScore).toBe(0.99);
  });

  it("mencocokkan singkatan khas nota pasar Indonesia ke master bahan", () => {
    const cabai = matchSingleReceiptItem("Cabe Rwt Mrh 2kg", SAMPLE_MASTER);
    expect(cabai.ingredientId).toBe("ing-cabai");
    expect(cabai.matchSource).toBe("FUZZY_LOCAL");

    const bawang = matchSingleReceiptItem("Bwg Pth Kating 1kg", SAMPLE_MASTER);
    expect(bawang.ingredientId).toBe("ing-bawang");

    const minyak = matchSingleReceiptItem("Minyakita 2L", SAMPLE_MASTER);
    expect(minyak.ingredientId).toBe("ing-minyak");

    const terigu = matchSingleReceiptItem("Trg Segitiga 1kg", SAMPLE_MASTER);
    expect(terigu.ingredientId).toBe("ing-terigu");
  });

  it("menandai UNMATCHED untuk item non-bahan baku yang tidak mirip apa pun", () => {
    const sabun = matchSingleReceiptItem("Sabun Cuci Piring Sunlight", SAMPLE_MASTER);
    expect(sabun.matchSource).toBe("UNMATCHED");
    expect(sabun.ingredientId).toBeNull();
  });
});
