import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Menjalankan operasi database di dalam transaksi dengan konteks PostgreSQL RLS
 * `app.current_tenant_id` yang terikat lokal ke transaksi (`SET LOCAL`).
 */
export async function withTenantRLS<T>(
  tenantId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { timeout?: number; maxWait?: number }
): Promise<T> {
  if (!UUID_REGEX.test(tenantId)) {
    throw new Error("Format tenantId tidak valid untuk konteks RLS");
  }

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
      return fn(tx);
    },
    {
      maxWait: options?.maxWait ?? 5000,
      timeout: options?.timeout ?? 15000,
    }
  );
}
