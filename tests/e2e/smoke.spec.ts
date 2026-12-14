import { expect, test } from "@playwright/test";

test("QR scan to /lapor, submit report, then verify in /laporan and /peta", async ({ page }) => {
  // 1. Technician scans QR code for Lift 2 (/z/lift-2) -> redirects to /lapor?zona=lift-2
  await page.goto("/z/lift-2");
  await expect(page).toHaveURL(/\/lapor\?zona=lift-2/);
  await expect(page.getByText("Terisi Otomatis dari QR")).toBeVisible();

  const uniqueTitle = `E2E Test Oli Lift 2 ${Date.now()}`;

  // 2. Fill out quick report form (no login required)
  await page.getByLabel("Kronologi Kejadian (Wajib)").fill(
    "Oli menetes di bawah lengan kiri Lift 2 saat kendaraan diturunkan."
  );
  await page
    .getByLabel("Ringkasan Judul Laporan (Opsional, otomatis diisi bila kosong)")
    .fill(uniqueTitle);
  await page.getByLabel("Nama Pelapor (Wajib)").fill("Teknisi Uji E2E");

  await page.getByRole("button", { name: "Kirim Laporan K3" }).click();

  // 3. Receipt screen shows report code, SLA badge, and Stage 2 oral report reminder
  await expect(page.getByText("Laporan Tercatat")).toBeVisible();
  await expect(page.getByText("Pengingat Tahap 2 Alur Resmi")).toBeVisible();
  await expect(page.getByText(uniqueTitle)).toBeVisible();

  // 4. Login via DEMO_MODE as Kepala Bengkel to check Buku Log and Denah Hidup
  await page.goto("/masuk");
  await page.getByRole("button", { name: /Kepala Bengkel/i }).click();
  await expect(page).toHaveURL(/\/peta/);

  // 5. Verify report appears on /peta drawer when clicking Lift Hidrolik 2
  await page.getByRole("button", { name: /Lift Hidrolik 2/i }).click();
  await expect(page.getByText(uniqueTitle)).toBeVisible();

  // 6. Verify report appears in /laporan (Buku Log K3)
  await page.goto("/laporan");
  await expect(page.getByText(uniqueTitle).first()).toBeVisible();
});
