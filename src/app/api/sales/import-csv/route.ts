import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { withTenantRLS } from "@/lib/db/rls";
import { toJsonSafe } from "@/lib/formatters";
import {
  parseSalesCsvText,
  recordSaleAndDeductStock,
} from "@/services/sales/sales.service";

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(["OWNER", "STAFF"]);
    const contentType = req.headers.get("content-type") || "";

    let csvText = "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (file instanceof File) {
        csvText = await file.text();
      } else if (typeof formData.get("csvText") === "string") {
        csvText = String(formData.get("csvText"));
      }
    } else {
      const body = (await req.json()) as { csvText?: string };
      csvText = body.csvText ?? "";
    }

    const parsedRows = parseSalesCsvText(csvText);
    if (parsedRows.length === 0) {
      return NextResponse.json(
        { error: "Tidak ada baris penjualan valid di CSV. Gunakan kolom: menu,qty" },
        { status: 400 }
      );
    }

    const menus = await withTenantRLS(session.tenantId, (tx) =>
      tx.menu.findMany({ select: { id: true, name: true } })
    );

    const unmatchedNames: string[] = [];
    const matchedItems: Array<{
      menuId: string;
      qtySold: number;
      unitSellingPriceOverride?: number;
      saleDate: string | null;
    }> = [];

    for (const row of parsedRows) {
      const lower = row.menuName.toLowerCase();
      const menu = menus.find(
        (m) =>
          m.name.toLowerCase() === lower ||
          m.name.toLowerCase().includes(lower) ||
          lower.includes(m.name.toLowerCase())
      );

      if (!menu) {
        unmatchedNames.push(row.menuName);
        continue;
      }

      matchedItems.push({
        menuId: menu.id,
        qtySold: row.qtySold,
        unitSellingPriceOverride: row.unitPrice,
        saleDate: row.saleDate,
      });
    }

    if (matchedItems.length === 0) {
      return NextResponse.json(
        {
          error: `Nama menu di CSV tidak cocok dengan master menu: ${unmatchedNames.join(", ")}`,
        },
        { status: 400 }
      );
    }

    const saleDate = matchedItems.find((m) => m.saleDate)?.saleDate ?? undefined;

    const result = await recordSaleAndDeductStock({
      tenantId: session.tenantId,
      outletId: session.outletId,
      saleDate,
      source: "CSV_IMPORT",
      notes: `Import CSV (${matchedItems.length} baris)`,
      items: matchedItems.map((m) => ({
        menuId: m.menuId,
        qtySold: m.qtySold,
        unitSellingPriceOverride: m.unitSellingPriceOverride,
      })),
    });

    return NextResponse.json(
      toJsonSafe({
        ...result,
        importedRows: matchedItems.length,
        unmatchedNames,
      }),
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
