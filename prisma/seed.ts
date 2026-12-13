import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
    },
  },
});

function daysAgo(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
}

async function main() {
  console.log("🌱 Memulai seed database HPPin (UMKM F&B Indonesia)...");

  // Bersihkan data lama secara berurutan
  await prisma.menuChannelPrice.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.usageCounter.deleteMany();
  await prisma.billingInvoice.deleteMany();
  await prisma.subscription.deleteMany();
  await prisma.staffInvitation.deleteMany();
  await prisma.authToken.deleteMany();
  await prisma.saleItem.deleteMany();
  await prisma.sale.deleteMany();
  await prisma.menuHppSnapshot.deleteMany();
  await prisma.priceRecommendation.deleteMany();
  await prisma.overheadCost.deleteMany();
  await prisma.recipeItem.deleteMany();
  await prisma.recipe.deleteMany();
  await prisma.menu.deleteMany();
  await prisma.stockMovement.deleteMany();
  await prisma.priceHistory.deleteMany();
  await prisma.receiptItem.deleteMany();
  await prisma.receipt.deleteMany();
  await prisma.ingredientAlias.deleteMany();
  await prisma.ingredientUnit.deleteMany();
  await prisma.ingredient.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.user.deleteMany();
  await prisma.outlet.deleteMany();
  await prisma.tenant.deleteMany();

  const passwordHash = await bcrypt.hash("password123", 10);

  // =========================================================================
  // TENANT 1: WARUNG AYAM GEPREK BU SARI (Data Utama Demo)
  // =========================================================================
  const tenant1 = await prisma.tenant.create({
    data: {
      name: "Warung Ayam Geprek Bu Sari",
      defaultCostingMethod: "WEIGHTED_AVG",
      timezone: "Asia/Jakarta",
    },
  });

  const outletUtama = await prisma.outlet.create({
    data: {
      tenantId: tenant1.id,
      name: "Cabang Condongcatur (Utama)",
      address: "Jl. Kaliurang KM 7.5, Sleman, Yogyakarta",
      isDefault: true,
    },
  });

  await prisma.outlet.create({
    data: {
      tenantId: tenant1.id,
      name: "Cabang Gejayan",
      address: "Jl. Affandi No. 42, Yogyakarta",
      isDefault: false,
    },
  });

  const ownerUser = await prisma.user.create({
    data: {
      tenantId: tenant1.id,
      defaultOutletId: outletUtama.id,
      fullName: "Bu Sari Rahmawati",
      email: "owner@geprekbusari.id",
      passwordHash,
      role: "OWNER",
      isSuperAdmin: true,
      emailVerifiedAt: new Date(),
    },
  });

  const periodEnd1 = new Date();
  periodEnd1.setDate(periodEnd1.getDate() + 30);
  await prisma.subscription.create({
    data: {
      tenantId: tenant1.id,
      planTier: "PRO",
      status: "ACTIVE",
      monthlyScanLimit: 500,
      maxOutlets: 5,
      maxStaffUsers: 15,
      priceMonthlyRp: 129000,
      currentPeriodEnd: periodEnd1,
    },
  });

  await prisma.user.create({
    data: {
      tenantId: tenant1.id,
      defaultOutletId: outletUtama.id,
      fullName: "Budi Santoso (Dapur)",
      email: "staff@geprekbusari.id",
      passwordHash,
      role: "STAFF",
    },
  });

  // Suplier
  const supUnggas = await prisma.supplier.create({
    data: {
      tenantId: tenant1.id,
      name: "UD Berkah Unggas Segar",
      phone: "0812-3456-7890",
      address: "Pasar Kolombo Blok B-12",
    },
  });

  const supSembako = await prisma.supplier.create({
    data: {
      tenantId: tenant1.id,
      name: "Toko Sembako Sumber Makmur",
      phone: "0813-9876-5432",
      address: "Jl. Pasar Stan No. 8",
    },
  });

  const supSayur = await prisma.supplier.create({
    data: {
      tenantId: tenant1.id,
      name: "Lapak Sayur & Cabai Pak Slamet",
      phone: "0857-1122-3344",
      address: "Pasar Giwangan Los C",
    },
  });

  // Master Bahan Baku
  const ayam = await prisma.ingredient.create({
    data: {
      tenantId: tenant1.id,
      name: "Ayam Broiler Potong",
      category: "Protein Utama",
      baseUnit: "pcs",
      currentStock: 120,
      minStock: 40,
      avgCostMilli: 4_450_000n, // Rp4.450 / potong
      lastCostMilli: 4_600_000n,
    },
  });

  const cabaiRawit = await prisma.ingredient.create({
    data: {
      tenantId: tenant1.id,
      name: "Cabai Rawit Merah",
      category: "Bumbu & Rempah",
      baseUnit: "g",
      currentStock: 1650, // Di bawah minStock 2000g -> alert stok tipis!
      minStock: 2000,
      avgCostMilli: 68_000n, // Rp68 / g (Rp68.000/kg)
      lastCostMilli: 75_000n, // Rp75 / g (Rp75.000/kg)
    },
  });

  const bawangPutih = await prisma.ingredient.create({
    data: {
      tenantId: tenant1.id,
      name: "Bawang Putih Kating",
      category: "Bumbu & Rempah",
      baseUnit: "g",
      currentStock: 2500,
      minStock: 1000,
      avgCostMilli: 42_000n, // Rp42.000/kg
      lastCostMilli: 44_000n,
    },
  });

  const minyakGoreng = await prisma.ingredient.create({
    data: {
      tenantId: tenant1.id,
      name: "Minyak Goreng Sawit",
      category: "Sembako",
      baseUnit: "ml",
      currentStock: 8500,
      minStock: 5000,
      avgCostMilli: 17_500n, // Rp17.500/L
      lastCostMilli: 18_000n,
    },
  });

  const tepungTerigu = await prisma.ingredient.create({
    data: {
      tenantId: tenant1.id,
      name: "Tepung Terigu Protein Tinggi",
      category: "Sembako",
      baseUnit: "g",
      currentStock: 10000,
      minStock: 3000,
      avgCostMilli: 13_000n, // Rp13.000/kg
      lastCostMilli: 13_000n,
    },
  });

  const tepungMaizena = await prisma.ingredient.create({
    data: {
      tenantId: tenant1.id,
      name: "Tepung Maizena Crispy",
      category: "Sembako",
      baseUnit: "g",
      currentStock: 4000,
      minStock: 1500,
      avgCostMilli: 18_000n, // Rp18.000/kg
      lastCostMilli: 18_500n,
    },
  });

  const berasPutih = await prisma.ingredient.create({
    data: {
      tenantId: tenant1.id,
      name: "Beras Putih Pulen",
      category: "Sembako",
      baseUnit: "g",
      currentStock: 22000,
      minStock: 10000,
      avgCostMilli: 14_800n, // Rp14.800/kg
      lastCostMilli: 15_000n,
    },
  });

  const tehTubruk = await prisma.ingredient.create({
    data: {
      tenantId: tenant1.id,
      name: "Teh Tubruk Melati",
      category: "Minuman",
      baseUnit: "g",
      currentStock: 600,
      minStock: 300,
      avgCostMilli: 60_000n, // Rp60.000/kg (Rp6.000 / pak 100g)
      lastCostMilli: 60_000n,
    },
  });

  const gulaPasir = await prisma.ingredient.create({
    data: {
      tenantId: tenant1.id,
      name: "Gula Pasir Putih",
      category: "Minuman",
      baseUnit: "g",
      currentStock: 6000,
      minStock: 2000,
      avgCostMilli: 17_500n, // Rp17.500/kg
      lastCostMilli: 17_500n,
    },
  });

  const esBatu = await prisma.ingredient.create({
    data: {
      tenantId: tenant1.id,
      name: "Es Batu Kristal",
      category: "Minuman",
      baseUnit: "g",
      currentStock: 15000,
      minStock: 5000,
      avgCostMilli: 2_000n, // Rp10.000 / pak 5kg
      lastCostMilli: 2_000n,
    },
  });

  const tahuPutih = await prisma.ingredient.create({
    data: {
      tenantId: tenant1.id,
      name: "Tahu Putih Segar",
      category: "Lauk Pendamping",
      baseUnit: "pcs",
      currentStock: 25, // Di bawah minStock 30 -> alert stok tipis!
      minStock: 30,
      avgCostMilli: 700_000n, // Rp700 / pcs
      lastCostMilli: 700_000n,
    },
  });

  const tempePapan = await prisma.ingredient.create({
    data: {
      tenantId: tenant1.id,
      name: "Tempe Kedelai",
      category: "Lauk Pendamping",
      baseUnit: "g",
      currentStock: 2000,
      minStock: 1200,
      avgCostMilli: 15_000n, // Rp6.000 / papan 400g = Rp15/g
      lastCostMilli: 15_000n,
    },
  });

  // Konversi Satuan Bahan (ingredient_units)
  await prisma.ingredientUnit.createMany({
    data: [
      { tenantId: tenant1.id, ingredientId: ayam.id, unitName: "ekor", toBaseFactor: 8 },
      { tenantId: tenant1.id, ingredientId: ayam.id, unitName: "potong", toBaseFactor: 1 },
      { tenantId: tenant1.id, ingredientId: cabaiRawit.id, unitName: "kg", toBaseFactor: 1000 },
      { tenantId: tenant1.id, ingredientId: cabaiRawit.id, unitName: "ons", toBaseFactor: 100 },
      { tenantId: tenant1.id, ingredientId: bawangPutih.id, unitName: "kg", toBaseFactor: 1000 },
      { tenantId: tenant1.id, ingredientId: bawangPutih.id, unitName: "ons", toBaseFactor: 100 },
      { tenantId: tenant1.id, ingredientId: minyakGoreng.id, unitName: "liter", toBaseFactor: 1000 },
      { tenantId: tenant1.id, ingredientId: minyakGoreng.id, unitName: "pouch2l", toBaseFactor: 2000 },
      { tenantId: tenant1.id, ingredientId: minyakGoreng.id, unitName: "jerigen5l", toBaseFactor: 5000 },
      { tenantId: tenant1.id, ingredientId: tepungTerigu.id, unitName: "kg", toBaseFactor: 1000 },
      { tenantId: tenant1.id, ingredientId: tepungTerigu.id, unitName: "sak25kg", toBaseFactor: 25000 },
      { tenantId: tenant1.id, ingredientId: tepungMaizena.id, unitName: "kg", toBaseFactor: 1000 },
      { tenantId: tenant1.id, ingredientId: berasPutih.id, unitName: "kg", toBaseFactor: 1000 },
      { tenantId: tenant1.id, ingredientId: berasPutih.id, unitName: "karung25kg", toBaseFactor: 25000 },
      { tenantId: tenant1.id, ingredientId: tehTubruk.id, unitName: "pak", toBaseFactor: 100 },
      { tenantId: tenant1.id, ingredientId: tehTubruk.id, unitName: "bal", toBaseFactor: 1000 },
      { tenantId: tenant1.id, ingredientId: gulaPasir.id, unitName: "kg", toBaseFactor: 1000 },
      { tenantId: tenant1.id, ingredientId: esBatu.id, unitName: "pak5kg", toBaseFactor: 5000 },
      { tenantId: tenant1.id, ingredientId: tahuPutih.id, unitName: "pak10", toBaseFactor: 10 },
      { tenantId: tenant1.id, ingredientId: tempePapan.id, unitName: "papan", toBaseFactor: 400 },
    ],
  });

  // Alias Nama Struk Suplier (ingredient_aliases)
  await prisma.ingredientAlias.createMany({
    data: [
      { tenantId: tenant1.id, ingredientId: ayam.id, supplierId: supUnggas.id, rawName: "Ayam Brlr Ptg 8", normalizedName: "ayam brlr ptg 8" },
      { tenantId: tenant1.id, ingredientId: cabaiRawit.id, supplierId: supSayur.id, rawName: "Cabe Rwt Mrh Setan", normalizedName: "cabe rwt mrh setan" },
      { tenantId: tenant1.id, ingredientId: bawangPutih.id, supplierId: supSayur.id, rawName: "Bwg Pth Kating", normalizedName: "bwg pth kating" },
      { tenantId: tenant1.id, ingredientId: minyakGoreng.id, supplierId: supSembako.id, rawName: "Minyakita 2L", normalizedName: "minyakita 2l" },
      { tenantId: tenant1.id, ingredientId: berasPutih.id, supplierId: supSembako.id, rawName: "Beras Rojolele 25kg", normalizedName: "beras rojolele 25kg" },
      { tenantId: tenant1.id, ingredientId: tehTubruk.id, supplierId: supSembako.id, rawName: "Teh Gopek Melati", normalizedName: "teh gopek melati" },
      { tenantId: tenant1.id, ingredientId: gulaPasir.id, supplierId: supSembako.id, rawName: "Gulaku Putih 1Kg", normalizedName: "gulaku putih 1kg" },
    ],
  });

  // Contoh Struk Belanja yang Sudah Dikonfirmasi + Riwayat Kenaikan Harga
  const receiptOld = await prisma.receipt.create({
    data: {
      tenantId: tenant1.id,
      outletId: outletUtama.id,
      supplierId: supSayur.id,
      uploadedById: ownerUser.id,
      supplierNameRaw: "Lapak Sayur Pak Slamet",
      receiptNumber: "NOTA-089",
      receiptDate: daysAgo(28),
      totalAmount: 174000,
      status: "CONFIRMED",
      ocrProvider: "GEMINI",
      confirmedAt: daysAgo(28),
      items: {
        create: [
          {
            tenantId: tenant1.id,
            ingredientId: cabaiRawit.id,
            rawName: "Cabe Rwt Mrh Setan",
            qty: 2,
            rawUnit: "kg",
            conversionFactor: 1000,
            baseQty: 2000,
            unitPrice: 45000,
            totalPrice: 90000,
            confidenceScore: 0.96,
          },
          {
            tenantId: tenant1.id,
            ingredientId: bawangPutih.id,
            rawName: "Bwg Pth Kating",
            qty: 2,
            rawUnit: "kg",
            conversionFactor: 1000,
            baseQty: 2000,
            unitPrice: 42000,
            totalPrice: 84000,
            confidenceScore: 0.95,
          },
        ],
      },
    },
  });

  const receiptRecent = await prisma.receipt.create({
    data: {
      tenantId: tenant1.id,
      outletId: outletUtama.id,
      supplierId: supSayur.id,
      uploadedById: ownerUser.id,
      supplierNameRaw: "Lapak Sayur Pak Slamet",
      receiptNumber: "NOTA-142",
      receiptDate: daysAgo(2),
      totalAmount: 194000,
      status: "CONFIRMED",
      ocrProvider: "GEMINI",
      confirmedAt: daysAgo(2),
      items: {
        create: [
          {
            tenantId: tenant1.id,
            ingredientId: cabaiRawit.id,
            rawName: "Cabe Rwt Mrh Setan",
            qty: 2,
            rawUnit: "kg",
            conversionFactor: 1000,
            baseQty: 2000,
            unitPrice: 75000,
            totalPrice: 150000,
            confidenceScore: 0.94,
          },
          {
            tenantId: tenant1.id,
            ingredientId: bawangPutih.id,
            rawName: "Bwg Pth Kating",
            qty: 1,
            rawUnit: "kg",
            conversionFactor: 1000,
            baseQty: 1000,
            unitPrice: 44000,
            totalPrice: 44000,
            confidenceScore: 0.97,
          },
        ],
      },
    },
  });

  // Riwayat Harga (30-60 hari untuk analisis kenaikan bahan terbesar)
  await prisma.priceHistory.createMany({
    data: [
      // Cabai Rawit melonjak +66.7% dalam sebulan (Rp45rb -> Rp60rb -> Rp75rb/kg)
      { tenantId: tenant1.id, ingredientId: cabaiRawit.id, supplierId: supSayur.id, costPerBaseMilli: 45_000n, purchaseUnitPrice: 45000, purchaseQty: 2, purchaseUnit: "kg", recordedAt: daysAgo(28) },
      { tenantId: tenant1.id, ingredientId: cabaiRawit.id, supplierId: supSayur.id, costPerBaseMilli: 60_000n, purchaseUnitPrice: 60000, purchaseQty: 2, purchaseUnit: "kg", recordedAt: daysAgo(14) },
      { tenantId: tenant1.id, ingredientId: cabaiRawit.id, supplierId: supSayur.id, costPerBaseMilli: 75_000n, purchaseUnitPrice: 75000, purchaseQty: 2, purchaseUnit: "kg", recordedAt: daysAgo(2) },
      // Ayam Broiler naik +9.5% (Rp4.200 -> Rp4.600/potong)
      { tenantId: tenant1.id, ingredientId: ayam.id, supplierId: supUnggas.id, costPerBaseMilli: 4_200_000n, purchaseUnitPrice: 33600, purchaseQty: 10, purchaseUnit: "ekor", recordedAt: daysAgo(25) },
      { tenantId: tenant1.id, ingredientId: ayam.id, supplierId: supUnggas.id, costPerBaseMilli: 4_600_000n, purchaseUnitPrice: 36800, purchaseQty: 15, purchaseUnit: "ekor", recordedAt: daysAgo(3) },
      // Bawang putih naik +4.8%
      { tenantId: tenant1.id, ingredientId: bawangPutih.id, supplierId: supSayur.id, costPerBaseMilli: 42_000n, purchaseUnitPrice: 42000, purchaseQty: 2, purchaseUnit: "kg", recordedAt: daysAgo(28) },
      { tenantId: tenant1.id, ingredientId: bawangPutih.id, supplierId: supSayur.id, costPerBaseMilli: 44_000n, purchaseUnitPrice: 44000, purchaseQty: 1, purchaseUnit: "kg", recordedAt: daysAgo(2) },
      // Minyak goreng naik +5.9%
      { tenantId: tenant1.id, ingredientId: minyakGoreng.id, supplierId: supSembako.id, costPerBaseMilli: 17_000n, purchaseUnitPrice: 34000, purchaseQty: 5, purchaseUnit: "pouch2l", recordedAt: daysAgo(30) },
      { tenantId: tenant1.id, ingredientId: minyakGoreng.id, supplierId: supSembako.id, costPerBaseMilli: 18_000n, purchaseUnitPrice: 36000, purchaseQty: 5, purchaseUnit: "pouch2l", recordedAt: daysAgo(4) },
    ],
  });

  // Mutasi Stok Contoh (Pembelian, Waste Cabai Busuk, Penjualan)
  await prisma.stockMovement.createMany({
    data: [
      {
        tenantId: tenant1.id,
        outletId: outletUtama.id,
        ingredientId: cabaiRawit.id,
        movementType: "IN_PURCHASE",
        qtyChange: 2000,
        balanceAfter: 2500,
        unitCostMilli: 75_000n,
        referenceType: "RECEIPT",
        referenceId: receiptRecent.id,
        notes: "Stok masuk Nota #NOTA-142",
        createdAt: daysAgo(2),
      },
      {
        tenantId: tenant1.id,
        outletId: outletUtama.id,
        ingredientId: cabaiRawit.id,
        movementType: "OUT_WASTE",
        qtyChange: -150,
        balanceAfter: 2350,
        unitCostMilli: 68_000n,
        referenceType: "MANUAL",
        notes: "Cabai busuk/lembab karena hujan",
        createdAt: daysAgo(1),
      },
      {
        tenantId: tenant1.id,
        outletId: outletUtama.id,
        ingredientId: cabaiRawit.id,
        movementType: "OUT_SALE",
        qtyChange: -700,
        balanceAfter: 1650,
        unitCostMilli: 68_000n,
        referenceType: "SALE",
        notes: "Pemakaian penjualan harian",
        createdAt: daysAgo(0),
      },
    ],
  });

  // =========================================================================
  // MENU, RESEP, OVERHEAD, DAN KALKULASI HPP AWAL
  // =========================================================================

  // 1. Paket Ayam Geprek + Nasi (Margin bocor di bawah target akibat cabai & ayam naik!)
  const menuGeprekNasi = await prisma.menu.create({
    data: {
      tenantId: tenant1.id,
      name: "Paket Ayam Geprek + Nasi",
      category: "Makanan Utama",
      currentSellingPrice: 16000,
      targetMarginPct: 40.0,
      cachedHpp: 10824,
      currentMarginPct: 32.35,
      isMarginAlert: true,
    },
  });

  await prisma.recipe.create({
    data: {
      tenantId: tenant1.id,
      menuId: menuGeprekNasi.id,
      portionYield: 1,
      notes: "1 potong ayam crispy digeprek sambal bawang dadakan + nasi putih 1 porsi",
      items: {
        create: [
          { tenantId: tenant1.id, ingredientId: ayam.id, qtyNeeded: 1, displayQty: 1, displayUnit: "pcs", yieldPct: 100 },
          { tenantId: tenant1.id, ingredientId: tepungTerigu.id, qtyNeeded: 35, displayQty: 35, displayUnit: "g", yieldPct: 100 },
          { tenantId: tenant1.id, ingredientId: tepungMaizena.id, qtyNeeded: 10, displayQty: 10, displayUnit: "g", yieldPct: 100 },
          { tenantId: tenant1.id, ingredientId: minyakGoreng.id, qtyNeeded: 45, displayQty: 45, displayUnit: "ml", yieldPct: 100 },
          { tenantId: tenant1.id, ingredientId: cabaiRawit.id, qtyNeeded: 25, displayQty: 25, displayUnit: "g", yieldPct: 90 },
          { tenantId: tenant1.id, ingredientId: bawangPutih.id, qtyNeeded: 8, displayQty: 8, displayUnit: "g", yieldPct: 88 },
          { tenantId: tenant1.id, ingredientId: berasPutih.id, qtyNeeded: 100, displayQty: 100, displayUnit: "g", yieldPct: 100 },
        ],
      },
    },
  });

  await prisma.overheadCost.createMany({
    data: [
      { tenantId: tenant1.id, menuId: menuGeprekNasi.id, name: "Gas LPG & Listrik", amountPerPortion: 350 },
      { tenantId: tenant1.id, menuId: menuGeprekNasi.id, name: "Box Lunch / Kertas Nasi", amountPerPortion: 500 },
      { tenantId: tenant1.id, menuId: menuGeprekNasi.id, name: "Tenaga Kerja Dapur", amountPerPortion: 350 },
    ],
  });

  // 2. Ayam Geprek Ala Carte (Tanpa Nasi)
  const menuGeprekAlaCarte = await prisma.menu.create({
    data: {
      tenantId: tenant1.id,
      name: "Ayam Geprek Tanpa Nasi",
      category: "Makanan Utama",
      currentSellingPrice: 13000,
      targetMarginPct: 40.0,
      cachedHpp: 8856,
      currentMarginPct: 31.88,
      isMarginAlert: true,
    },
  });

  await prisma.recipe.create({
    data: {
      tenantId: tenant1.id,
      menuId: menuGeprekAlaCarte.id,
      portionYield: 1,
      notes: "Ayam geprek sambal bawang tanpa nasi",
      items: {
        create: [
          { tenantId: tenant1.id, ingredientId: ayam.id, qtyNeeded: 1, displayQty: 1, displayUnit: "pcs", yieldPct: 100 },
          { tenantId: tenant1.id, ingredientId: tepungTerigu.id, qtyNeeded: 35, displayQty: 35, displayUnit: "g", yieldPct: 100 },
          { tenantId: tenant1.id, ingredientId: tepungMaizena.id, qtyNeeded: 10, displayQty: 10, displayUnit: "g", yieldPct: 100 },
          { tenantId: tenant1.id, ingredientId: minyakGoreng.id, qtyNeeded: 40, displayQty: 40, displayUnit: "ml", yieldPct: 100 },
          { tenantId: tenant1.id, ingredientId: cabaiRawit.id, qtyNeeded: 25, displayQty: 25, displayUnit: "g", yieldPct: 90 },
          { tenantId: tenant1.id, ingredientId: bawangPutih.id, qtyNeeded: 8, displayQty: 8, displayUnit: "g", yieldPct: 88 },
        ],
      },
    },
  });

  await prisma.overheadCost.createMany({
    data: [
      { tenantId: tenant1.id, menuId: menuGeprekAlaCarte.id, name: "Gas LPG", amountPerPortion: 350 },
      { tenantId: tenant1.id, menuId: menuGeprekAlaCarte.id, name: "Kertas Bungkus Laminasi", amountPerPortion: 450 },
    ],
  });

  // 3. Es Teh Manis Jumbo (Margin tertinggi & sehat!)
  const menuEsTeh = await prisma.menu.create({
    data: {
      tenantId: tenant1.id,
      name: "Es Teh Manis Jumbo",
      category: "Minuman",
      currentSellingPrice: 5000,
      targetMarginPct: 65.0,
      cachedHpp: 1676,
      currentMarginPct: 66.48,
      isMarginAlert: false,
    },
  });

  await prisma.recipe.create({
    data: {
      tenantId: tenant1.id,
      menuId: menuEsTeh.id,
      portionYield: 10,
      notes: "1 teko biang teh manis untuk 10 cup jumbo 22 oz",
      items: {
        create: [
          { tenantId: tenant1.id, ingredientId: tehTubruk.id, qtyNeeded: 30, displayQty: 30, displayUnit: "g", yieldPct: 100 },
          { tenantId: tenant1.id, ingredientId: gulaPasir.id, qtyNeeded: 300, displayQty: 300, displayUnit: "g", yieldPct: 100 },
          { tenantId: tenant1.id, ingredientId: esBatu.id, qtyNeeded: 2000, displayQty: 2000, displayUnit: "g", yieldPct: 95 },
        ],
      },
    },
  });

  await prisma.overheadCost.createMany({
    data: [
      { tenantId: tenant1.id, menuId: menuEsTeh.id, name: "Cup 22oz + Lid Sealer + Sedotan", amountPerPortion: 550 },
    ],
  });

  // Harga Tayang Ojol Contoh: Paket Ayam Geprek dipasang Rp18.500 di GoFood & ikut promo diskon 10% di ShopeeFood -> Laba bocor!
  await prisma.menuChannelPrice.createMany({
    data: [
      {
        tenantId: tenant1.id,
        menuId: menuGeprekNasi.id,
        channel: "GOFOOD",
        goalMode: "MATCH_DINE_IN_PROFIT",
        commissionPct: 20,
        taxOnCommissionPct: 0,
        fixedPlatformFeeRp: 1000,
        extraPackagingRp: 500,
        merchantPromoPct: 0,
        merchantPromoFixedRp: 0,
        activeListedPriceRp: 18500,
        recommendedPriceRp: 22000,
        netPayoutRp: 13800,
        netProfitRp: 2476,
        isChannelMarginAlert: true,
      },
      {
        tenantId: tenant1.id,
        menuId: menuGeprekNasi.id,
        channel: "SHOPEEFOOD",
        goalMode: "MATCH_DINE_IN_PROFIT",
        commissionPct: 20,
        taxOnCommissionPct: 11,
        fixedPlatformFeeRp: 0,
        extraPackagingRp: 500,
        merchantPromoPct: 10,
        merchantPromoFixedRp: 0,
        activeListedPriceRp: 19000,
        recommendedPriceRp: 25000,
        netPayoutRp: 12882,
        netProfitRp: 1558,
        isChannelMarginAlert: true,
      },
      {
        tenantId: tenant1.id,
        menuId: menuEsTeh.id,
        channel: "GOFOOD",
        goalMode: "MATCH_DINE_IN_PROFIT",
        commissionPct: 20,
        taxOnCommissionPct: 0,
        fixedPlatformFeeRp: 1000,
        extraPackagingRp: 0,
        merchantPromoPct: 0,
        merchantPromoFixedRp: 0,
        activeListedPriceRp: 8000,
        recommendedPriceRp: 7500,
        netPayoutRp: 5400,
        netProfitRp: 3724,
        isChannelMarginAlert: false,
      },
    ],
  });

  // 4. Paket Tahu Tempe Penyet + Nasi
  const menuTahuTempe = await prisma.menu.create({
    data: {
      tenantId: tenant1.id,
      name: "Paket Tahu Tempe Penyet + Nasi",
      category: "Makanan Hemat",
      currentSellingPrice: 12000,
      targetMarginPct: 45.0,
      cachedHpp: 6777,
      currentMarginPct: 43.53,
      isMarginAlert: true,
    },
  });

  await prisma.recipe.create({
    data: {
      tenantId: tenant1.id,
      menuId: menuTahuTempe.id,
      portionYield: 1,
      notes: "2 tahu putih + 2 potong tempe + sambal bawang + nasi putih",
      items: {
        create: [
          { tenantId: tenant1.id, ingredientId: tahuPutih.id, qtyNeeded: 2, displayQty: 2, displayUnit: "pcs", yieldPct: 100 },
          { tenantId: tenant1.id, ingredientId: tempePapan.id, qtyNeeded: 80, displayQty: 80, displayUnit: "g", yieldPct: 100 },
          { tenantId: tenant1.id, ingredientId: cabaiRawit.id, qtyNeeded: 15, displayQty: 15, displayUnit: "g", yieldPct: 90 },
          { tenantId: tenant1.id, ingredientId: bawangPutih.id, qtyNeeded: 5, displayQty: 5, displayUnit: "g", yieldPct: 88 },
          { tenantId: tenant1.id, ingredientId: minyakGoreng.id, qtyNeeded: 30, displayQty: 30, displayUnit: "ml", yieldPct: 100 },
          { tenantId: tenant1.id, ingredientId: berasPutih.id, qtyNeeded: 100, displayQty: 100, displayUnit: "g", yieldPct: 100 },
        ],
      },
    },
  });

  await prisma.overheadCost.createMany({
    data: [
      { tenantId: tenant1.id, menuId: menuTahuTempe.id, name: "Gas & Kertas Nasi", amountPerPortion: 800 },
    ],
  });

  // Rekomendasi Harga Awal
  await prisma.priceRecommendation.createMany({
    data: [
      {
        tenantId: tenant1.id,
        menuId: menuGeprekNasi.id,
        hppSnapshot: 10824,
        targetMarginPct: 40.0,
        competitorPrice: 17500,
        rawRecommendedPrice: 18040,
        psychologicalPrice: 18000,
        actualMarginPct: 39.87,
        breakEvenPrice: 10824,
        fixedMonthlyCost: 3500000,
        breakEvenMonthlyPortions: 488,
        explanation:
          "Kenaikan cabai rawit ke Rp75.000/kg menggerus margin Paket Ayam Geprek ke 32,4%. Menaikkan harga ke Rp18.000 (atau membuat varian sambal ekstra berbayar Rp2.000) memulihkan margin ke ~40% dan masih kompetitif dibanding kompetitor sekitar (Rp17.500).",
      },
      {
        tenantId: tenant1.id,
        menuId: menuEsTeh.id,
        hppSnapshot: 1676,
        targetMarginPct: 65.0,
        competitorPrice: 5000,
        rawRecommendedPrice: 4789,
        psychologicalPrice: 5000,
        actualMarginPct: 66.48,
        breakEvenPrice: 1676,
        explanation:
          "Margin Es Teh Manis Jumbo sangat sehat di 66,5% pada harga Rp5.000. Pertahankan harga dan jadikan menu bundling dengan Paket Ayam Geprek untuk subsidi silang margin.",
      },
    ],
  });

  // Snapshot Tren HPP 90 Hari (untuk grafik tren 30/90 hari di Dashboard)
  const snapshotDays = [85, 70, 55, 40, 28, 21, 14, 7, 2, 0];
  const geprekTrend = [9350, 9400, 9520, 9600, 9780, 10120, 10390, 10580, 10824, 10824];
  const esTehTrend = [1610, 1610, 1630, 1640, 1650, 1650, 1665, 1676, 1676, 1676];

  for (let i = 0; i < snapshotDays.length; i++) {
    const d = daysAgo(snapshotDays[i]);
    d.setHours(0, 0, 0, 0);
    await prisma.menuHppSnapshot.createMany({
      data: [
        { tenantId: tenant1.id, menuId: menuGeprekNasi.id, hppAmount: geprekTrend[i], recordedDate: d },
        { tenantId: tenant1.id, menuId: menuEsTeh.id, hppAmount: esTehTrend[i], recordedDate: d },
      ],
    });
  }

  // Contoh Penjualan Harian
  await prisma.sale.create({
    data: {
      tenantId: tenant1.id,
      outletId: outletUtama.id,
      saleDate: daysAgo(1),
      source: "MANUAL",
      totalRevenue: 835000,
      totalCogs: 476920,
      notes: "Penjualan shift siang & malam",
      items: {
        create: [
          {
            tenantId: tenant1.id,
            menuId: menuGeprekNasi.id,
            qtySold: 35,
            unitSellingPrice: 16000,
            unitHppSnapshot: 10824,
          },
          {
            tenantId: tenant1.id,
            menuId: menuEsTeh.id,
            qtySold: 55,
            unitSellingPrice: 5000,
            unitHppSnapshot: 1676,
          },
        ],
      },
    },
  });

  // Draft Struk Menunggu Review (untuk demo langsung layar Review Struk!)
  await prisma.receipt.create({
    data: {
      tenantId: tenant1.id,
      outletId: outletUtama.id,
      supplierId: supSembako.id,
      uploadedById: ownerUser.id,
      supplierNameRaw: "TK. SEMBAKO SUMBER MAKMUR",
      receiptNumber: "SM-2026-881",
      receiptDate: daysAgo(0),
      totalAmount: 109500,
      status: "DRAFT_REVIEW",
      ocrProvider: "GEMINI",
      items: {
        create: [
          {
            tenantId: tenant1.id,
            ingredientId: minyakGoreng.id,
            rawName: "Minyakita 2L",
            qty: 2,
            rawUnit: "pouch2l",
            conversionFactor: 2000,
            baseQty: 4000,
            unitPrice: 36000,
            totalPrice: 72000,
            confidenceScore: 0.96,
            isLowConfidence: false,
            validationFlags: [],
          },
          {
            tenantId: tenant1.id,
            ingredientId: gulaPasir.id,
            rawName: "Gulaku Putih 1Kg",
            qty: 1,
            rawUnit: "kg",
            conversionFactor: 1000,
            baseQty: 1000,
            unitPrice: 18000,
            totalPrice: 18000,
            confidenceScore: 0.93,
            isLowConfidence: false,
            validationFlags: [],
          },
          {
            tenantId: tenant1.id,
            ingredientId: tepungTerigu.id,
            rawName: "Trg Segitiga 1kg (tulisan buram)",
            qty: 1.5,
            rawUnit: "kg",
            conversionFactor: 1000,
            baseQty: 1500,
            unitPrice: 13000,
            totalPrice: 19500,
            confidenceScore: 0.64,
            isLowConfidence: true,
            validationFlags: ["LOW_CONFIDENCE"],
          },
        ],
      },
    },
  });

  // =========================================================================
  // TENANT 2: KEDAI KOPI SENJA (Untuk Uji Isolasi Multi-Tenant RLS)
  // =========================================================================
  const tenant2 = await prisma.tenant.create({
    data: {
      name: "Kedai Kopi Senja Nusantara",
      defaultCostingMethod: "LAST_PRICE",
      timezone: "Asia/Jakarta",
    },
  });

  const outletKopi = await prisma.outlet.create({
    data: {
      tenantId: tenant2.id,
      name: "Outlet Prawirotaman",
      address: "Jl. Prawirotaman No. 19, Yogyakarta",
      isDefault: true,
    },
  });

  await prisma.user.create({
    data: {
      tenantId: tenant2.id,
      defaultOutletId: outletKopi.id,
      fullName: "Raka Pradipta",
      email: "owner@kopisenja.id",
      passwordHash,
      role: "OWNER",
      emailVerifiedAt: new Date(),
    },
  });

  const periodEnd2 = new Date();
  periodEnd2.setDate(periodEnd2.getDate() + 14);
  await prisma.subscription.create({
    data: {
      tenantId: tenant2.id,
      planTier: "FREE_TRIAL",
      status: "TRIALING",
      monthlyScanLimit: 15,
      maxOutlets: 1,
      maxStaffUsers: 2,
      priceMonthlyRp: 0,
      currentPeriodEnd: periodEnd2,
    },
  });

  await prisma.ingredient.create({
    data: {
      tenantId: tenant2.id,
      name: "Biji Kopi Arabika Gayo",
      category: "Kopi",
      baseUnit: "g",
      currentStock: 3000,
      minStock: 1000,
      avgCostMilli: 240_000n,
      lastCostMilli: 240_000n,
    },
  });

  console.log("✅ Seed selesai!");
  console.log(`   - Tenant 1: ${tenant1.name} (${tenant1.id})`);
  console.log(`     Login Owner : owner@geprekbusari.id / password123`);
  console.log(`     Login Staff : staff@geprekbusari.id / password123`);
  console.log(`   - Tenant 2: ${tenant2.name} (${tenant2.id})`);
  console.log(`     Login Owner : owner@kopisenja.id / password123`);
}

main()
  .catch((e) => {
    console.error("❌ Gagal menjalankan seed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
