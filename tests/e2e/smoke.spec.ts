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

  // 1. Landing page & Tentang K3
  await page.goto("/");
  await expect(page.getByText("Peta Bengkel Hidup")).toBeVisible();
  await page.goto("/tentang");
  await expect(
    page.getByRole("heading", { name: /Tentang Hazmap & Acuan Materi K3/i })
  ).toBeVisible();

  // 2. Mobile 360px check on /z/lift-2 -> /lapor?zona=lift-2
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/z/lift-2");
  await expect(page).toHaveURL(/\/lapor\?zona=lift-2/);
  await expect(page.getByText("Terisi Otomatis dari QR")).toBeVisible();

  // Verify no horizontal overflow on 360px mobile viewport
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2
  );
  expect(hasHorizontalOverflow).toBe(false);
  await page.screenshot({ path: "docs/screenshots/lapor-mobile.png", fullPage: false });

  // 3. Submit report as technician (no login required)
  const uniqueTitle = `E2E Test Oli Lift 2 ${Date.now()}`;
  await page
    .getByLabel("Kronologi Kejadian (Wajib)")
    .fill("Oli menetes di bawah lengan kiri Lift 2 saat kendaraan diturunkan.");
  await page
    .getByLabel("Ringkasan Judul Laporan (Opsional, otomatis diisi bila kosong)")
    .fill(uniqueTitle);
  await page.getByLabel("Nama Pelapor (Wajib)").fill("Teknisi Uji E2E");
  await page.getByRole("button", { name: "Kirim Laporan K3" }).click();

  await expect(page.getByText("Laporan Tercatat")).toBeVisible();
  await expect(page.getByText("Pengingat Tahap 2 Alur Resmi")).toBeVisible();

  // 4. Desktop viewport for management views
  await page.setViewportSize({ width: 1280, height: 800 });

  // Login via DEMO_MODE as Kepala Bengkel
  await page.goto("/masuk");
  await page.getByRole("button", { name: /Kepala Bengkel/i }).click();
  await expect(page).toHaveURL(/\/peta/);

  // 5. Denah Bengkel Hidup (/peta) + Overdue banner + Lift 2 drawer
  await expect(page.getByText(/Melewati Batas Waktu SLA/i)).toBeVisible();
  await page.getByRole("button", { name: /Lift Hidrolik 2/i }).click();
  await expect(page.getByText(uniqueTitle)).toBeVisible();
  await page.screenshot({ path: "docs/screenshots/peta-bengkel.png", fullPage: false });

  // 6. Buku Log K3 (/laporan)
  await page.goto("/laporan");
  await expect(page.getByText(uniqueTitle).first()).toBeVisible();

  // 7. Dashboard KPI (/dashboard)
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Kecelakaan Berat / Fatal" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Temuan Ditindaklanjuti" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Inspeksi Rutin Mingguan" })).toBeVisible();
  await page.screenshot({ path: "docs/screenshots/dashboard-kpi.png", fullPage: false });

  // 8. Inspeksi Mingguan (/inspeksi) & Papan Bahaya (/papan) & QR (/zona/qr)
  await page.goto("/inspeksi");
  await expect(page.getByText("Streak Kepatuhan Mingguan")).toBeVisible();

  await page.goto("/papan");
  await expect(page.getByText("Tempel Kartu Temuan Harian")).toBeVisible();

  await page.goto("/zona/qr");
  await expect(page.getByText("Siap Cetak A4")).toBeVisible();

  // 9. Mode Darurat (/darurat) Disnaker draft generation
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
  await page.screenshot({ path: "docs/screenshots/darurat-disnaker.png", fullPage: false });

  // 10. Optional Network Map (/jaringan)
  await page.goto("/jaringan");
  await expect(page.getByText(/data contoh/i).first()).toBeVisible();

  expect(pageErrors).toEqual([]);
  expect(consoleErrors.filter((e) => !e.includes("tile.openstreetmap.org"))).toEqual([]);
});
