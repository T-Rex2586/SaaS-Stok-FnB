import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { AuthError } from "@/lib/auth/session";

/**
 * Penyimpanan foto struk. Prefix terisolasi per tenant:
 *   receipts/{tenantId}/{yyyy-mm}/{uuid}.{ext}
 * Driver R2 (Cloudflare, S3-compatible) bila env R2_* lengkap,
 * selain itu folder lokal STORAGE_DIR (default ./storage).
 */

export type StorageDriverType = "LOCAL" | "R2" | "AZURE";

const MAX_RECEIPT_BYTES = 8 * 1024 * 1024;
const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const EXT_CONTENT_TYPE: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export interface StoredReceiptImage {
  relativePath: string;
  storageDriver: StorageDriverType;
  byteLength: number;
}

interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

interface AzureBlobConfig {
  connectionString: string;
  container: string;
}

function resolveAzureBlobConfig(): AzureBlobConfig | null {
  const connectionString = process.env.AZURE_STORAGE_CONNECTION_STRING;
  if (!connectionString) return null;
  return {
    connectionString,
    container: process.env.AZURE_STORAGE_CONTAINER || "receipts",
  };
}

/** Prioritas driver cloud: R2 (Cloudflare) lalu Azure Blob, fallback lokal. */
function resolveCloudDriver(): StorageDriverType {
  if (resolveR2Config()) return "R2";
  if (resolveAzureBlobConfig()) return "AZURE";
  return "LOCAL";
}

function resolveR2Config(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

function getR2Client(config: R2Config): S3Client {
  // R2_ENDPOINT memungkinkan S3-compatible lain (mis. Azure Blob S3 Gateway
  // https://<account>.blob.core.windows.net). Path-style wajib utk keduanya.
  const endpoint =
    process.env.R2_ENDPOINT ||
    `https://${config.accountId}.r2.cloudflarestorage.com`;
  return new S3Client({
    // Azure S3 Gateway hanya menerima SigV4 klasik (region us-east-1);
    // Cloudflare R2 mengabaikan nilai region ("auto").
    region: process.env.R2_REGION || (process.env.R2_ENDPOINT ? "us-east-1" : "auto"),
    endpoint,
    forcePathStyle: true,
    // SDK v3 baru menambahkan checksum CRC32 (aws-chunked) yang TIDAK didukung
    // Azure Blob S3 Gateway -> wajib "WHEN_REQUIRED".
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

function localStorageDir(): string {
  return path.resolve(process.env.STORAGE_DIR || "./storage");
}

/**
 * Memvalidasi path relatif gambar struk yang dikirim client:
 * tolak traversal (`..`, `\`, NUL, segmen kosong) dan wajib di bawah
 * prefix tenant yang sedang login. Selalu baca pakai hasil fungsi ini.
 */
export function validateReceiptImagePath(
  tenantId: string,
  relativePath: string
): string[] {
  if (
    !relativePath ||
    relativePath.length > 512 ||
    tenantId.includes("/") ||
    tenantId.includes("..")
  ) {
    throw new AuthError("Path gambar struk tidak valid", 400);
  }
  const segments = relativePath.split("/");
  for (const seg of segments) {
    if (
      seg.length === 0 ||
      seg === "." ||
      seg === ".." ||
      seg.includes("\\") ||
      seg.includes("\0")
    ) {
      throw new AuthError("Path gambar struk tidak valid", 400);
    }
  }
  if (segments.length < 4 || segments[0] !== "receipts" || segments[1] !== tenantId) {
    throw new AuthError("Akses ke gambar struk ini tidak diizinkan", 403);
  }
  return segments;
}

export async function storeReceiptImage(
  tenantId: string,
  buffer: Buffer,
  mimeType: string
): Promise<StoredReceiptImage> {
  const ext = MIME_EXT[mimeType];
  if (!ext) {
    throw new AuthError("Format gambar harus JPG, PNG, atau WebP", 415);
  }
  if (!buffer || buffer.byteLength === 0) {
    throw new AuthError("File gambar kosong", 400);
  }
  if (buffer.byteLength > MAX_RECEIPT_BYTES) {
    throw new AuthError("Ukuran gambar maksimal 8 MB", 413);
  }

  // Bucket bulanan memakai tanggal WIB agar konsisten dengan domain lain.
  const month = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
  const relativePath = `receipts/${tenantId}/${month}/${randomUUID()}.${ext}`;
  const r2 = resolveR2Config();

  if (r2) {
    await getR2Client(r2).send(
      new PutObjectCommand({
        Bucket: r2.bucket,
        Key: relativePath,
        Body: buffer,
        ContentType: mimeType,
      })
    );
    return { relativePath, storageDriver: "R2", byteLength: buffer.byteLength };
  }

  const azure = resolveAzureBlobConfig();
  if (azure) {
    const { BlobServiceClient } = await import("@azure/storage-blob");
    const container = BlobServiceClient.fromConnectionString(
      azure.connectionString
    ).getContainerClient(azure.container);
    await container
      .getBlockBlobClient(relativePath)
      .upload(buffer, buffer.byteLength, {
        blobHTTPHeaders: { blobContentType: mimeType },
      });
    return { relativePath, storageDriver: "AZURE", byteLength: buffer.byteLength };
  }

  const abs = path.resolve(localStorageDir(), ...relativePath.split("/"));
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, buffer);
  return { relativePath, storageDriver: "LOCAL", byteLength: buffer.byteLength };
}

export async function loadReceiptImage(
  tenantId: string,
  relativePath: string,
  driver?: string | null
): Promise<{ buffer: Buffer; contentType: string }> {
  const segments = validateReceiptImagePath(tenantId, relativePath);
  const ext =
    segments[segments.length - 1].split(".").pop()?.toLowerCase() ?? "";
  const fallbackType = EXT_CONTENT_TYPE[ext] ?? "application/octet-stream";
  const resolvedDriver: StorageDriverType =
    driver === "R2" || driver === "AZURE" || driver === "LOCAL"
      ? driver
      : resolveCloudDriver();

  try {
    if (resolvedDriver === "R2") {
      const r2 = resolveR2Config();
      if (!r2) {
        throw new Error("Driver R2 dipakai tetapi konfigurasi R2_* belum lengkap");
      }
      const res = await getR2Client(r2).send(
        new GetObjectCommand({ Bucket: r2.bucket, Key: relativePath })
      );
      if (!res.Body) {
        throw new Error("R2 mengembalikan objek tanpa body");
      }
      const bytes = await res.Body.transformToByteArray();
      return {
        buffer: Buffer.from(bytes),
        contentType: res.ContentType ?? fallbackType,
      };
    }

    if (resolvedDriver === "AZURE") {
      const azure = resolveAzureBlobConfig();
      if (!azure) {
        throw new Error("Driver AZURE dipakai tetapi AZURE_STORAGE_CONNECTION_STRING kosong");
      }
      const { BlobServiceClient } = await import("@azure/storage-blob");
      const container = BlobServiceClient.fromConnectionString(
        azure.connectionString
      ).getContainerClient(azure.container);
      const blob = container.getBlockBlobClient(relativePath);
      const buffer = await blob.downloadToBuffer();
      return { buffer, contentType: fallbackType };
    }

    // Defence-in-depth: resolusi absolut tetap harus di dalam STORAGE_DIR.
    const base = localStorageDir();
    const abs = path.resolve(base, ...segments);
    if (!abs.startsWith(base + path.sep)) {
      throw new AuthError("Path gambar struk tidak valid", 400);
    }
    return { buffer: await readFile(abs), contentType: fallbackType };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    throw new AuthError("Gambar struk tidak ditemukan", 404);
  }
}
