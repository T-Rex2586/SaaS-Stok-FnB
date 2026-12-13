import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireSession } from "@/lib/auth/session";
import { loadReceiptImage } from "@/lib/storage/receipt-storage";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  try {
    const session = await requireSession();
    const { path: segments } = await context.params;
    const relativePath = segments.join("/");
    const driver = req.nextUrl.searchParams.get("driver");
    const { buffer, contentType } = await loadReceiptImage(
      session.tenantId,
      relativePath,
      driver
    );

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
