import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { toJsonSafe } from "@/lib/formatters";
import { processAndCreateDraftReceipt } from "@/services/receipts/receipt-pipeline.service";

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(["OWNER", "STAFF"]);
    const contentType = req.headers.get("content-type") || "";

    let imageBuffer: Buffer | undefined;
    let mimeType: string | undefined;
    let ocrText: string | undefined;
    let outletId = session.outletId;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      const textField = formData.get("ocrText");
      const outletField = formData.get("outletId");

      if (typeof outletField === "string" && outletField.trim()) {
        outletId = outletField.trim();
      }
      if (typeof textField === "string" && textField.trim()) {
        ocrText = textField.trim();
      }
      if (file instanceof File && file.size > 0) {
        const arrayBuf = await file.arrayBuffer();
        imageBuffer = Buffer.from(arrayBuf);
        mimeType = file.type || "image/jpeg";
      }
    } else {
      const body = (await req.json()) as {
        ocrText?: string;
        outletId?: string;
      };
      ocrText = body.ocrText;
      if (body.outletId) outletId = body.outletId;
    }

    const result = await processAndCreateDraftReceipt({
      tenantId: session.tenantId,
      outletId,
      uploadedById: session.userId,
      imageBuffer,
      mimeType,
      ocrText,
    });

    return NextResponse.json(toJsonSafe(result), { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
