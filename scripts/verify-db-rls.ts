import { adminPrisma, prisma } from "../src/lib/db/prisma";
import { withTenantRLS } from "../src/lib/db/rls";

async function verify() {
  console.log("🔍 Menguji skema database, seed data, dan isolasi PostgreSQL RLS...\n");

  const tenants = await adminPrisma.tenant.findMany({
    orderBy: { createdAt: "asc" },
  });

  if (tenants.length < 2) {
    throw new Error("Seed belum menghasilkan minimal 2 tenant untuk uji RLS!");
  }

  const [warungGeprek, kedaiKopi] = tenants;

  // 1. Uji akses tanpa konteks tenant (harus 0 baris karena RLS memblokir)
  const unauthenticatedIngredients = await prisma.ingredient.findMany();
  console.log(
    `1. Query tanpa konteks tenant (hppin_app): ${unauthenticatedIngredients.length} bahan ditemukan (ekspektasi: 0)`
  );
  if (unauthenticatedIngredients.length !== 0) {
    throw new Error("GAGAL RLS: Data bocor saat konteks tenant kosong!");
  }

  // 2. Uji akses sebagai Tenant 1 (Warung Ayam Geprek Bu Sari)
  const geprekSummary = await withTenantRLS(warungGeprek.id, async (tx) => {
    const ingredients = await tx.ingredient.findMany();
    const menus = await tx.menu.findMany({
      include: { recipe: { include: { items: true } }, overheadCosts: true },
    });
    const alertMenus = menus.filter((m) => m.isMarginAlert);
    const receipts = await tx.receipt.findMany({ include: { items: true } });
    return { ingredients, menus, alertMenus, receipts };
  });

  console.log(`2. Konteks [${warungGeprek.name}]:`);
  console.log(`   - Bahan baku terlihat : ${geprekSummary.ingredients.length} item`);
  console.log(`   - Menu aktif          : ${geprekSummary.menus.length} menu`);
  console.log(`   - Menu alert margin   : ${geprekSummary.alertMenus.length} menu`);
  console.log(`   - Struk tercatat      : ${geprekSummary.receipts.length} nota`);

  const leakedKopi = geprekSummary.ingredients.find((i) =>
    i.name.toLowerCase().includes("arabika")
  );
  if (leakedKopi) {
    throw new Error("GAGAL RLS: Bahan Kedai Kopi bocor ke Warung Ayam Geprek!");
  }

  // 3. Uji akses sebagai Tenant 2 (Kedai Kopi Senja)
  const kopiIngredients = await withTenantRLS(kedaiKopi.id, (tx) =>
    tx.ingredient.findMany()
  );
  console.log(`3. Konteks [${kedaiKopi.name}]:`);
  console.log(`   - Bahan baku terlihat : ${kopiIngredients.length} item (${kopiIngredients.map((i) => i.name).join(", ")})`);

  if (kopiIngredients.length !== 1) {
    throw new Error("GAGAL RLS: Jumlah bahan Tenant 2 tidak sesuai!");
  }

  // 4. Uji proteksi lintas-tenant saat INSERT (harus ditolak oleh WITH CHECK RLS)
  let crossTenantBlocked = false;
  try {
    await withTenantRLS(warungGeprek.id, (tx) =>
      tx.supplier.create({
        data: {
          tenantId: kedaiKopi.id, // Mencoba menyuntikkan data ke tenant lain!
          name: "Suplier Ilegal Lintas Tenant",
        },
      })
    );
  } catch {
    crossTenantBlocked = true;
  }

  console.log(
    `4. Proteksi INSERT lintas-tenant (WITH CHECK): ${crossTenantBlocked ? "BERHASIL DIBLOKIR" : "GAGAL"}`
  );
  if (!crossTenantBlocked) {
    throw new Error("GAGAL RLS: Insert lintas-tenant tidak terblokir!");
  }

  console.log("\n✅ Semua pengujian database & PostgreSQL RLS LULUS 100%!");
}

verify()
  .catch((err) => {
    console.error("❌ Verifikasi gagal:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await adminPrisma.$disconnect();
  });
