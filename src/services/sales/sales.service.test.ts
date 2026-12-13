import { describe, expect, it } from "vitest";
import { parseSalesCsvText } from "./sales.service";

describe("Sales CSV Parser", () => {
  it("mem-parsing CSV dengan header lengkap dan pemisah koma", () => {
    const csv = `tanggal,nama_menu,qty,harga_satuan
2026-12-03,Paket Ayam Geprek + Nasi,42,16000
2026-12-03,Es Teh Manis Jumbo,60,5000`;

    const rows = parseSalesCsvText(csv);
    expect(rows).toEqual([
      {
        saleDate: "2026-12-03",
        menuName: "Paket Ayam Geprek + Nasi",
        qtySold: 42,
        unitPrice: 16000,
      },
      {
        saleDate: "2026-12-03",
        menuName: "Es Teh Manis Jumbo",
        qtySold: 60,
        unitPrice: 5000,
      },
    ]);
  });

  it("mendukung pemisah titik koma (Excel Indonesia) tanpa header tanggal", () => {
    const csv = `menu;jumlah
Ayam Geprek Tanpa Nasi;15
Paket Tahu Tempe Penyet + Nasi;8`;

    const rows = parseSalesCsvText(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ menuName: "Ayam Geprek Tanpa Nasi", qtySold: 15 });
    expect(rows[1]).toMatchObject({ qtySold: 8 });
  });
});
