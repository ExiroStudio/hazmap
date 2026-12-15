import { expect, test } from "@playwright/test";

test("full Hazmap e2e flow: QR -> /lapor (360px) -> /peta -> /laporan -> /darurat -> /dashboard -> /inspeksi -> /papan", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  // 1. Landing page (one-tap voice screen), runtime WORKSHOP_NAME, & Tentang K3
  await page.goto("/");
  await expect(page.getByText(/Ketuk untuk merekam laporan/i)).toBeVisible();
  await expect(page.getByText("Bengkel Uji E2E")).toBeVisible();
  await page.goto("/tentang");
  await expect(
    page.getByRole("heading", { name: /Tentang Hazmap & Acuan Materi K3/i })
  ).toBeVisible();

  // 2. Mobile 360px check on /z/lift-2 -> /rekam?zona=lift-2 -> link to /lapor?zona=lift-2
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/z/lift-2");
  await expect(page).toHaveURL(/\/rekam\?zona=lift-2/);
  await expect(page.getByText(/Lokasi:\s*Lift Hidrolik 2/i)).toBeVisible();
  await page.getByRole("link", { name: /Tulis laporan/i }).click();
  await expect(page).toHaveURL(/\/lapor\?zona=lift-2/);
  await expect(page.getByText("Terisi Otomatis dari QR")).toBeVisible();

  // Verify no horizontal overflow on 360px mobile viewport
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2
  );
  expect(hasHorizontalOverflow).toBe(false);

  // 3. Verify photo-required rule for kerusakan_alat_berat + real PNG upload -> sharp WebP
  const uniqueTitle = `E2E Test Lift 2 Rusak ${Date.now()}`;
  await page
    .getByLabel("Kronologi Kejadian (Wajib)")
    .fill("Selang hidrolik di tiang kanan Lift 2 retak dan bocor saat menaikkan kendaraan.");
  await page
    .getByLabel("Ringkasan Judul Laporan (Opsional, otomatis diisi bila kosong)")
    .fill(uniqueTitle);
  await page.getByLabel("Nama Pelapor (Wajib)").fill("Teknisi Uji E2E");
  await page.getByLabel("Tingkat Eskalasi & Batas Waktu").selectOption("kerusakan_alat_berat");
  await page.getByRole("button", { name: "Kirim Laporan K3" }).click();
  await expect(page.getByText(/mewajibkan minimal 1 foto/i)).toBeVisible();

  // Generate a valid 1x1 PNG buffer in memory and upload via file input
  const png1x1Base64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  await page.locator('input[type="file"]').setInputFiles({
    name: "bukti-lift2.png",
    mimeType: "image/png",
    buffer: Buffer.from(png1x1Base64, "base64"),
  });

  await page.getByRole("button", { name: "Kirim Laporan K3" }).click();
  await expect(page.getByText("Laporan Tercatat")).toBeVisible();
  await expect(page.getByText("Pengingat Tahap 2 Alur Resmi")).toBeVisible();

  // Capture created report URL from "Lihat Detail Laporan" link
  const detailHref = await page.getByRole("link", { name: "Lihat Detail Laporan" }).getAttribute("href");
  expect(detailHref).toMatch(/^\/laporan\//);

  // 3b. Offline localStorage outbox test -> go offline, submit, go online, verify flush
  await page.getByRole("button", { name: "Buat Laporan Lain" }).click();
  const offlineTitle = `E2E Offline Queue ${Date.now()}`;
  await page.context().setOffline(true);
  await page.getByLabel("Kronologi Kejadian (Wajib)").fill("Lantai kerja licin di area ganti oli (offline test).");
  await page.getByLabel("Ringkasan Judul Laporan (Opsional, otomatis diisi bila kosong)").fill(offlineTitle);
  await page.getByLabel("Nama Pelapor (Wajib)").fill("Teknisi Offline");
  await page.getByRole("button", { name: "Kirim Laporan K3" }).click();
  await expect(page.getByText(/disimpan ke antrean perangkat/i)).toBeVisible();
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText(/menunggu koneksi internet/i)).toHaveCount(0, { timeout: 10_000 });

  // 4. Desktop viewport for management views & role guard checks
  await page.setViewportSize({ width: 1280, height: 800 });

  // Verify Teknisi role cannot access /zona/qr or mutate privileged fields in PATCH report
  await page.goto("/masuk");
  await page.getByRole("button", { name: /Teknisi Bengkel/i }).click();
  await expect(page).toHaveURL(/\/peta/);

  const createdReportId = detailHref!.replace("/laporan/", "");
  const mixedPatchRes = await page.request.patch(`/api/reports/${createdReportId}`, {
    data: { comment: "Komentar tidak boleh tersimpan saat status ditolak", status: "selesai" },
  });
  expect(mixedPatchRes.status()).toBe(403);

  await page.goto("/zona/qr");
  await expect(page).toHaveURL(/\/masuk\?error=akses_ditolak/);

  // Login via DEMO_MODE as Petugas K3
  await page.getByRole("button", { name: /Petugas K3/i }).click();
  await expect(page).toHaveURL(/\/peta/);

  // 5. Denah Bengkel Hidup (/peta) + Overdue banner + Lift 2 drawer
  await expect(page.getByText(/Melewati Batas Waktu SLA/i)).toBeVisible();
  await page.getByRole("button", { name: /Lift Hidrolik 2/i }).click();
  await expect(page.getByText(uniqueTitle)).toBeVisible();

  // 6. Report Detail (/laporan/[id]): verify WebP attachment, manual 5-Whys, action & closing guard
  await page.goto(detailHref!);
  await expect(page.getByText("Komentar tidak boleh tersimpan saat status ditolak")).toHaveCount(0);
  const img = page.locator('img[alt="Bukti visual laporan"]').first();
  await expect(img).toBeVisible();
  const imgSrc = await img.getAttribute("src");
  const attRes = await page.request.get(imgSrc!);
  expect(attRes.status()).toBe(200);
  expect(attRes.headers()["content-type"]).toContain("image/webp");

  // Try completing investigation without rootCause -> expect 400
  const emptyCompleteRes = await page.request.post(`/api/reports/${createdReportId}/investigation`, {
    data: { complete: true },
  });
  expect(emptyCompleteRes.status()).toBe(400);

  // Try closing without any done action or close reason -> expect 400 error message
  await page.locator("#statusSelect").selectOption("selesai");
  await page.getByRole("button", { name: "Simpan Status" }).click();
  await expect(page.getByText(/minimal 1 tindak lanjut berstatus Selesai/i)).toBeVisible();

  // Record manual Evaluasi Alat + 5-Whys + Root Cause (AI-independent fallback)
  await page.getByLabel(/Evaluasi Alat/i).fill("Selang hidrolik perlu penggantian segera, cek berkala terakhir 2 bulan lalu.");
  await page.getByRole("button", { name: "Simpan Evaluasi Alat" }).click();
  await expect(page.getByText(/tersimpan/i)).toBeVisible();

  await page.locator("summary", { hasText: /Secara Manual/i }).click();
  await page.getByLabel("Pertanyaan Mengapa manual").fill("Mengapa selang bocor?");
  await page.getByLabel("Jawaban Mengapa manual").fill("Selang melewati batas usia pakai tanpa inspeksi rutin.");
  await page.locator("details").getByRole("button", { name: "Tambah" }).click();
  await page.getByLabel("Akar masalah sistemik manual").fill("Belum ada jadwal penggantian preventif selang hidrolik.");
  await page.getByRole("button", { name: "Selesaikan Investigasi" }).click();
  await expect(page.getByText("Akar Masalah Sistemik:")).toBeVisible();

  // Add Tindak Lanjut, mark as done, and close report cleanly
  await page.getByPlaceholder(/Deskripsi tindakan pengendalian bahaya/i).fill("Ganti selang hidrolik Lift 2 dengan unit baru bersertifikat");
  await page.locator("form").filter({ hasText: "Tambah Tindakan Perbaikan" }).getByRole("button", { name: "Tambah" }).click();
  await expect(
    page.getByText("Ganti selang hidrolik Lift 2 dengan unit baru bersertifikat", { exact: true })
  ).toBeVisible();
  await page.getByLabel("Ubah status tindak lanjut").first().selectOption("done");
  await page.waitForTimeout(300);
  await page.locator("#statusSelect").selectOption("selesai");
  await page.getByRole("button", { name: "Simpan Status" }).click();
  await expect(page.getByText("Status laporan berhasil diperbarui.")).toBeVisible();

  // 7. Buku Log K3 (/laporan) - verify both uploaded and offline-replayed reports exist
  await page.goto("/laporan");
  await expect(page.getByText(uniqueTitle).first()).toBeVisible();
  await expect(page.getByText(offlineTitle).first()).toBeVisible();

  // 8. Dashboard KPI (/dashboard)
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Kecelakaan Berat / Fatal" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Temuan Ditindaklanjuti" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Inspeksi Rutin Mingguan" })).toBeVisible();

  // 9. Inspeksi Mingguan (/inspeksi) & Papan Bahaya (/papan) & QR (/zona/qr)
  await page.goto("/inspeksi");
  await expect(page.getByText("Streak Kepatuhan Mingguan")).toBeVisible();

  await page.goto("/papan");
  await expect(page.getByText("Tempel Kartu Temuan Harian")).toBeVisible();

  await page.goto("/zona/qr");
  await expect(page.getByText("Siap Cetak A4")).toBeVisible();

  // 10. Mode Darurat (/darurat) Disnaker draft generation
  await page.goto("/darurat");
  await page.getByLabel("Nama Pelapor / Petugas").fill("Budi Hartono");
  await page
    .getByLabel("Kondisi Korban & Penanganan Medis")
    .fill("1 teknisi cedera tangan ringan saat uji darurat (simulasi)");
  await page
    .getByLabel("Ringkasan Singkat Kejadian (Siapa, Apa, Di Mana)")
    .fill("Simulasi pengujian draf laporan Disnaker di area Lift 2.");
  await page.getByRole("button", { name: /Buat Draf Laporan Resmi Disnaker/i }).click();

  await expect(page.getByText(/belum terkirim ke Disnaker/i)).toBeVisible();
  await expect(page.getByText("Naskah Telepon Singkat")).toBeVisible();

  // 11. Optional Network Map (/jaringan)
  await page.goto("/jaringan");
  await expect(page.getByText(/data contoh/i).first()).toBeVisible();

  // 12. Verify attachment endpoint rejects unauthenticated requests after logout
  await page.request.post("/api/auth/logout");
  const unauthAttRes = await page.request.get(imgSrc!);
  expect(unauthAttRes.status()).toBe(401);

  expect(pageErrors).toEqual([]);
  expect(
    consoleErrors.filter(
      (e) =>
        !e.includes("tile.openstreetmap.org") &&
        !e.includes("net::ERR_INTERNET_DISCONNECTED") &&
        !e.includes("status of 400") &&
        !e.includes("status of 401")
    )
  ).toEqual([]);
});
