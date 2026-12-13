async function verifyLiveServer() {
  const base = "http://localhost:3099";
  console.log("Memulai uji end-to-end server produksi HPPin di", base);

  // 1. Cek seluruh halaman publik render HTTP 200 & landmark HTML
  for (const route of ["/masuk", "/daftar", "/lupa-sandi", "/ketentuan", "/privasi", "/reset-sandi", "/verifikasi-email", "/terima-undangan"]) {
    const res = await fetch(`${base}${route}`);
    const html = await res.text();
    if (res.status !== 200 || !html.includes("<main")) {
      throw new Error(`Halaman ${route} gagal render: status=${res.status}`);
    }
    console.log(`PASS GET ${route} -> 200 OK (<main> ditemukan)`);
  }

  // 2. Uji Pendaftaran Mandiri (/api/auth/register) + Resend/Outbox + Cookie Sesi
  const uniqueEmail = `uji.saas.${Date.now()}@warungsoto.id`;
  const regRes = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      businessName: "Warung Soto Uji SaaS",
      outletName: "Cabang Malioboro",
      businessPreset: "WARUNG_NASI",
      ownerName: "Dewi Lestari",
      email: uniqueEmail,
      password: "sandibaru123",
    }),
  });
  const regJson = await regRes.json();
  const cookie = regRes.headers.get("set-cookie") ?? "";
  if (regRes.status !== 201 || !cookie.includes("hppin_session=")) {
    throw new Error(`Register gagal: ${JSON.stringify(regJson)}`);
  }
  console.log(`PASS POST /api/auth/register -> 201 (${regJson.user.tenantName}, email provider: ${regJson.emailDelivery.provider})`);

  // 3. Uji Verifikasi Email dari previewUrl (mode lokal) bila tersedia
  if (regJson.emailDelivery?.previewUrl) {
    const u = new URL(regJson.emailDelivery.previewUrl);
    const verToken = u.searchParams.get("token");
    const verRes = await fetch(`${base}/api/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: verToken }),
    });
    if (verRes.status !== 200) {
      throw new Error("Verifikasi email token gagal");
    }
    console.log("PASS POST /api/auth/verify-email -> 200 OK");
  }

  // 4. Uji Halaman Terproteksi & Pengaturan SaaS menggunakan cookie tenant baru
  for (const protectedPage of ["/", "/pengaturan", "/struk", "/struk/upload", "/bahan", "/menu", "/penjualan"]) {
    const pRes = await fetch(`${base}${protectedPage}`, {
      headers: { Cookie: cookie },
      redirect: "manual",
    });
    if (pRes.status !== 200) {
      throw new Error(`Halaman terproteksi ${protectedPage} gagal: status=${pRes.status}`);
    }
    console.log(`PASS GET ${protectedPage} (authenticated) -> 200 OK`);
  }

  const setRes = await fetch(`${base}/api/tenant/settings`, {
    headers: { Cookie: cookie },
  });
  const setJson = await setRes.json();
  if (setRes.status !== 200 || setJson.subscription.planTier !== "FREE_TRIAL") {
    throw new Error("GET /api/tenant/settings tidak mengembalikan FREE_TRIAL");
  }
  console.log(`PASS GET /api/tenant/settings -> plan=${setJson.subscription.planTier}, kuota=0/${setJson.usage.monthlyScanLimit}`);

  // 5. Uji Batas Cabang pada FREE_TRIAL (maxOutlets = 1 -> tambah cabang ke-2 harus ditolak)
  const blockedOutlet = await fetch(`${base}/api/tenant/outlets`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: "Cabang Kedua" }),
  });
  if (blockedOutlet.status === 201) {
    throw new Error("Seharusnya cabang ke-2 diblokir pada FREE_TRIAL!");
  }
  console.log("PASS POST /api/tenant/outlets (proteksi batas kuota cabang FREE_TRIAL bekerja)");

  // 6. Uji Checkout Upgrade ke PRO & Aktivasi Webhook
  const chkRes = await fetch(`${base}/api/billing/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ targetPlan: "PRO", paymentMethod: "QRIS" }),
  });
  const chkJson = await chkRes.json();
  if (chkRes.status !== 201) {
    throw new Error("Checkout tagihan gagal");
  }
  console.log(`PASS POST /api/billing/checkout -> ${chkJson.invoice.invoiceNumber} (${chkJson.invoice.amountRp})`);

  const payRes = await fetch(`${base}/api/billing/webhook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-webhook-secret": process.env.BILLING_WEBHOOK_SECRET || "hppin-dev-billing-webhook-secret",
      Cookie: cookie,
    },
    body: JSON.stringify({ invoiceId: chkJson.invoice.id }),
  });
  const payJson = await payRes.json();
  if (payRes.status !== 200 || payJson.subscription.planTier !== "PRO") {
    throw new Error(`Aktivasi paket gagal: ${JSON.stringify(payJson)}`);
  }
  console.log(`PASS POST /api/billing/webhook -> Paket aktif ${payJson.subscription.planTier} (kuota ${payJson.subscription.monthlyScanLimit} scan, ${payJson.subscription.maxOutlets} cabang)`);

  // 7. Sekarang cabang ke-2 berhasil dibuat pada paket PRO
  const okOutlet = await fetch(`${base}/api/tenant/outlets`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: "Cabang Kedua Malioboro" }),
  });
  if (okOutlet.status !== 201) {
    throw new Error("Tambah cabang pada paket PRO gagal");
  }
  console.log("PASS POST /api/tenant/outlets (cabang ke-2 berhasil pada paket PRO)");

  // 8. Uji Undang Staf & Terima Undangan
  const staffEmail = `staf.${Date.now()}@warungsoto.id`;
  const invRes = await fetch(`${base}/api/tenant/invitations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      fullName: "Rina Dapur",
      email: staffEmail,
      role: "STAFF",
    }),
  });
  const invJson = await invRes.json();
  if (invRes.status !== 201) {
    throw new Error(`Undang staf gagal: ${JSON.stringify(invJson)}`);
  }
  console.log("PASS POST /api/tenant/invitations -> 201 Created");

  if (invJson.emailDelivery?.previewUrl) {
    const invUrl = new URL(invJson.emailDelivery.previewUrl);
    const invToken = invUrl.searchParams.get("token");
    const acceptRes = await fetch(`${base}/api/auth/invitations/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: invToken, password: "stafpassword123" }),
    });
    if (acceptRes.status !== 201) {
      throw new Error("Penerimaan undangan staf gagal");
    }
    console.log("PASS POST /api/auth/invitations/accept -> Staf berhasil bergabung");
  }

  // 8b. Uji Upload Foto Nota (menguji Cloudflare R2 atau Local Storage sesuai .env)
  const minimalWebpBase64 =
    "UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=";
  const webpBytes = Buffer.from(minimalWebpBase64, "base64");
  const fd = new FormData();
  fd.append("file", new Blob([webpBytes], { type: "image/webp" }), "nota-uji.webp");
  fd.append(
    "ocrText",
    "TOKO SEMBAKO UJI\nTgl: 08/12/2026\nBeras Putih 5 kg x 15.000 = 75.000\nTOTAL BAYAR Rp 75.000"
  );
  const extRes = await fetch(`${base}/api/receipts/extract`, {
    method: "POST",
    headers: { Cookie: cookie },
    body: fd,
  });
  const extJson = await extRes.json();
  if (extRes.status !== 201) {
    throw new Error(`Ekstraksi nota gagal: ${JSON.stringify(extJson)}`);
  }
  const uploadedDriver = extJson.receipt.storageDriver;
  const uploadedPath = extJson.receipt.imagePath;
  console.log(`PASS POST /api/receipts/extract -> driver=${uploadedDriver}, provider=${extJson.receipt.ocrProvider}`);

  if (uploadedPath) {
    const fileRes = await fetch(
      `${base}/api/files/receipts/${uploadedPath}?driver=${uploadedDriver}`,
      { headers: { Cookie: cookie } }
    );
    if (fileRes.status !== 200) {
      throw new Error(`Gagal membaca kembali file struk dari ${uploadedDriver}: status=${fileRes.status}`);
    }
    console.log(`PASS GET /api/files/receipts/... (driver=${uploadedDriver}) -> 200 OK`);
  }

  // 9. Uji Login Super-Admin & Panel Backoffice (/api/superadmin/tenants & /superadmin)
  const adminLogin = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "owner@geprekbusari.id",
      password: "password123",
    }),
  });
  const adminCookie = adminLogin.headers.get("set-cookie") ?? "";
  const saPage = await fetch(`${base}/superadmin`, {
    headers: { Cookie: adminCookie },
  });
  const saApi = await fetch(`${base}/api/superadmin/tenants`, {
    headers: { Cookie: adminCookie },
  });
  const saJson = await saApi.json();
  if (saPage.status !== 200 || saApi.status !== 200 || saJson.metrics.totalTenants < 3) {
    throw new Error("Verifikasi Super-Admin gagal");
  }
  console.log(`PASS GET /superadmin & /api/superadmin/tenants -> ${saJson.metrics.totalTenants} usaha terpantau, MRR Rp${saJson.metrics.mrrRupiah}`);

  // 10. Uji Kalkulator Harga Ojol & Alert Ojol di Dashboard (Warung Ayam Geprek Bu Sari)
  const dashRes = await fetch(`${base}/api/dashboard/summary?days=30`, {
    headers: { Cookie: adminCookie },
  });
  const dashJson = await dashRes.json();
  if (dashRes.status !== 200 || !Array.isArray(dashJson.ojolChannelAlerts) || dashJson.ojolChannelAlerts.length < 1) {
    throw new Error(`Alert Ojol di Dashboard tidak muncul: ${JSON.stringify(dashJson.ojolChannelAlerts)}`);
  }
  const targetMenuId = dashJson.ojolChannelAlerts[0].menuId;
  console.log(`PASS GET /api/dashboard/summary -> ${dashJson.ojolChannelAlerts.length} alert channel ojol terdeteksi`);

  const ojolGet = await fetch(`${base}/api/menus/${targetMenuId}/ojol-pricing`, {
    headers: { Cookie: adminCookie },
  });
  const ojolJson = await ojolGet.json();
  if (ojolGet.status !== 200 || ojolJson.channels?.length !== 3) {
    throw new Error("GET /api/menus/[id]/ojol-pricing gagal");
  }
  console.log(`PASS GET /api/menus/${targetMenuId}/ojol-pricing -> 3 channel (GoFood rekomendasi Rp${ojolJson.channels[0].evaluation.psychologicalListedPriceRp})`);

  const ojolPut = await fetch(`${base}/api/menus/${targetMenuId}/ojol-pricing`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: adminCookie },
    body: JSON.stringify({
      channels: [
        {
          channel: "GOFOOD",
          goalMode: "MATCH_DINE_IN_PROFIT",
          commissionPct: 20,
          taxOnCommissionPct: 0,
          fixedPlatformFeeRp: 1000,
          extraPackagingRp: 500,
          merchantPromoPct: 0,
          merchantPromoFixedRp: 0,
          activeListedPriceRp: 22000,
          isActive: true,
        },
      ],
    }),
  });
  const ojolPutJson = await ojolPut.json();
  if (ojolPut.status !== 200 || ojolPutJson.savedChannels[0].record.isChannelMarginAlert !== false) {
    throw new Error(`PUT ojol-pricing gagal memulihkan alert margin: ${JSON.stringify(ojolPutJson)}`);
  }
  console.log("PASS PUT /api/menus/[id]/ojol-pricing -> Harga GoFood Rp22.000 disimpan & status laba pulih sehat");

  console.log("\nSEMUA PENGUJIAN END-TO-END SERVER PRODUKSI LULUS!");
}

verifyLiveServer().catch((err) => {
  console.error("Verifikasi live gagal:", err);
  process.exit(1);
});
