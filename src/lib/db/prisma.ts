import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  adminPrisma?: PrismaClient;
};

/**
 * Client utama aplikasi (terhubung sebagai role `hppin_app` dengan RLS aktif).
 * Selalu gunakan melalui `withTenantRLS(tenantId, tx => ...)` untuk operasi data usaha.
 */
export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: {
      db: { url: process.env.DATABASE_URL },
    },
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

/**
 * Client khusus autentikasi awal (login/registrasi tenant baru sebelum tenant_id diketahui).
 * Dilarang dipakai di modul fitur bisnis.
 */
export const adminPrisma =
  globalForPrisma.adminPrisma ??
  new PrismaClient({
    datasources: {
      db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL },
    },
    log: ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.adminPrisma = adminPrisma;
}
