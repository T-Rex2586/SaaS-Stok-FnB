import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AuthError } from "@/lib/auth/session";
import {
  loadReceiptImage,
  storeReceiptImage,
  validateReceiptImagePath,
} from "@/lib/storage/receipt-storage";

const TENANT = "11111111-1111-1111-1111-111111111111";
const OK_PATH = `receipts/${TENANT}/2026-12/abc-123.webp`;

describe("validateReceiptImagePath", () => {
  it("menerima path bawaan tenant", () => {
    expect(validateReceiptImagePath(TENANT, OK_PATH)).toEqual(
      OK_PATH.split("/")
    );
  });

  it("menolak traversal ../", () => {
    expect(() =>
      validateReceiptImagePath(TENANT, `receipts/${TENANT}/../../etc/passwd`)
    ).toThrow(AuthError);
  });

  it("menolak path tenant lain", () => {
    expect(() =>
      validateReceiptImagePath(TENANT, "receipts/tenant-lain/2026-12/x.png")
    ).toThrow(AuthError);
  });

  it("menolak path absolut dan backslash", () => {
    expect(() => validateReceiptImagePath(TENANT, "/etc/passwd")).toThrow(
      AuthError
    );
    expect(() => validateReceiptImagePath(TENANT, `receipts\\${TENANT}\\x`)).toThrow(
      AuthError
    );
  });

  it("menolak path kosong", () => {
    expect(() => validateReceiptImagePath(TENANT, "")).toThrow(AuthError);
  });
});

describe("storeReceiptImage + loadReceiptImage (LOCAL)", () => {
  let storageDir: string;

  beforeEach(async () => {
    // Driver harus deterministik: bersihkan konfigurasi cloud (bisa datang dari .env)
    delete process.env.R2_ACCOUNT_ID;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    delete process.env.R2_BUCKET_NAME;
    delete process.env.R2_ENDPOINT;
    delete process.env.AZURE_STORAGE_CONNECTION_STRING;
    storageDir = await mkdtemp(path.join(os.tmpdir(), "hppin-storage-"));
    process.env.STORAGE_DIR = storageDir;
  });

  afterEach(async () => {
    delete process.env.STORAGE_DIR;
    await rm(storageDir, { recursive: true, force: true });
  });

  it("menyimpan lalu memuat ulang file yang sama", async () => {
    const image = Buffer.from("fake-webp-bytes");
    const saved = await storeReceiptImage(TENANT, image, "image/webp");

    expect(saved.storageDriver).toBe("LOCAL");
    expect(saved.byteLength).toBe(image.byteLength);
    expect(saved.relativePath.startsWith(`receipts/${TENANT}/`)).toBe(true);

    const loaded = await loadReceiptImage(TENANT, saved.relativePath, "LOCAL");
    expect(loaded.buffer.equals(image)).toBe(true);
    expect(loaded.contentType).toBe("image/webp");
  });

  it("menolak mime tak dikenal (415) dan file > 8 MB (413)", async () => {
    await expect(
      storeReceiptImage(TENANT, Buffer.from("x"), "application/pdf")
    ).rejects.toMatchObject({ status: 415 });
    await expect(
      storeReceiptImage(TENANT, Buffer.alloc(9 * 1024 * 1024), "image/png")
    ).rejects.toMatchObject({ status: 413 });
  });

  it("404 saat file tidak ada dan 403 saat path tenant lain", async () => {
    await expect(loadReceiptImage(TENANT, OK_PATH, "LOCAL")).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      loadReceiptImage(TENANT, "receipts/tenant-lain/2026-12/x.png", "LOCAL")
    ).rejects.toMatchObject({ status: 403 });
  });
});
