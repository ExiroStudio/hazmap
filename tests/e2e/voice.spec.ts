import path from "path";
import { expect, test } from "@playwright/test";

const SAMPLE_WAV_PATH = path.resolve(__dirname, "fixtures/sample-voice.wav");

test.use({
  permissions: ["microphone"],
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-audio-capture=${SAMPLE_WAV_PATH}`,
    ],
  },
});

test("voice reporting E2E: 360px/390px viewports, one-time identity, remembered one-tap, /cek/[kode], staff playback & verify, and offline flush", async ({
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

  // 1. Check 360x640 and 390x844 mobile viewports & giant record button >= 176px
  for (const vp of [
    { width: 360, height: 640 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(vp);
    await page.goto("/z/lift-2");
    await expect(page).toHaveURL(/\/rekam\?zona=lift-2/);
    await expect(page.getByText(/Lokasi:\s*Lift Hidrolik 2/i)).toBeVisible();

    const recordBtn = page.getByRole("button", { name: "Mulai rekam laporan suara" });
    await expect(recordBtn).toBeVisible();
    const box = await recordBtn.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(176);
    expect(box!.height).toBeGreaterThanOrEqual(176);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(overflow).toBe(false);
  }

  await page.setViewportSize({ width: 360, height: 640 });
  await page.screenshot({ path: "docs/screenshots/rekam-mobile.png" });

  // 2. First-time voice record -> review -> identity sheet -> submit
  await page.getByRole("button", { name: "Mulai rekam laporan suara" }).click();
  await expect(page.getByRole("button", { name: "Hentikan rekaman laporan suara" })).toBeVisible();
  await page.waitForTimeout(1400);
  await page.getByRole("button", { name: "Hentikan rekaman laporan suara" }).click();

  await expect(page.getByRole("heading", { name: "Tinjau Rekaman" })).toBeVisible();
  await expect(page.locator('audio[aria-label="Pemutar pratinjau rekaman suara"]')).toBeVisible();

  await page.getByLabel("Nama Lengkap (Wajib)").fill("Budi Santoso Suara");
  await page.getByRole("button", { name: "Teknisi", exact: true }).click();
  await page.getByLabel(/No\. HP \/ WhatsApp/i).fill("081299887766");
  await page.getByRole("button", { name: /Simpan Identitas & Lanjutkan/i }).click();

  await page.getByRole("button", { name: /KIRIM LAPORAN/i }).click();
  await expect(page.getByText("Laporan Anda Diterima")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Pengingat Tahap 2/i)).toBeVisible();

  const trackHref = await page
    .getByRole("link", { name: /Pantau Status Laporan/i })
    .getAttribute("href");
  expect(trackHref).toMatch(/^\/cek\/[2-9A-Z]{10,12}$/);
  const publicCode = trackHref!.replace("/cek/", "");

  // 3. Public tracking page /cek/[kode] must not expose reporter identity or contact
  await page.goto(trackHref!);
  await expect(page.getByText(publicCode)).toBeVisible();
  await expect(page.getByText(/Sedang diperiksa petugas/i)).toBeVisible();
  await expect(page.getByText("Budi Santoso Suara")).toHaveCount(0);
  await expect(page.getByText("081299887766")).toHaveCount(0);

  // 4. Second voice submission uses remembered identity (one tap after recording)
  await page.goto("/rekam?zona=area-ganti-oli");
  await expect(page.getByText(/Pelapor:\s*Budi Santoso Suara/i)).toBeVisible();
  await page.getByRole("button", { name: "Mulai rekam laporan suara" }).click();
  await page.waitForTimeout(2300);
  await page.getByRole("button", { name: "Hentikan rekaman laporan suara" }).click();

  await expect(page.getByLabel("Nama Lengkap (Wajib)")).toHaveCount(0);
  await page.getByRole("button", { name: /KIRIM LAPORAN/i }).click();
  await expect(page.getByText("Laporan Anda Diterima")).toBeVisible({ timeout: 15_000 });

  // 5. Offline queue scenario: record offline -> queue -> back online -> auto flush
  await page.goto("/rekam?zona=ruang-las");
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Mulai rekam laporan suara" }).click();
  await page.waitForTimeout(1800);
  await page.getByRole("button", { name: "Hentikan rekaman laporan suara" }).click();
  await page.getByRole("button", { name: /KIRIM LAPORAN/i }).click();
  await expect(page.getByText(/Tersimpan di HP, Akan Dikirim Saat Ada Sinyal/i)).toBeVisible({
    timeout: 10_000,
  });

  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText(/laporan suara offline berhasil dikirim/i)).toBeVisible({
    timeout: 15_000,
  });

  // 6. Staff login (Petugas K3) -> view Buku Log -> inspect voice report, play audio, confirm identity & verify
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/masuk");
  await page.getByRole("button", { name: /Petugas K3/i }).click();
  await expect(page).toHaveURL(/\/peta/);

  await page.goto("/laporan");
  const reportLink = page
    .locator("tbody tr")
    .filter({ hasText: "Budi Santoso Suara" })
    .first()
    .locator("a")
    .first();
  await expect(reportLink).toBeVisible();
  const detailPath = await reportLink.getAttribute("href");
  expect(detailPath).toMatch(/^\/laporan\//);

  await page.goto(detailPath!);
  await expect(page.getByText("Budi Santoso Suara")).toBeVisible();
  await expect(page.getByText("081299887766")).toBeVisible();
  await expect(page.getByText("Dinyatakan Sendiri")).toBeVisible();

  const audioEl = page.locator('audio[src^="/api/lampiran/"]').first();
  await expect(audioEl).toBeVisible();
  const audioSrc = await audioEl.getAttribute("src");
  const audioRes = await page.request.get(audioSrc!, {
    headers: { Range: "bytes=0-127" },
  });
  expect([200, 206]).toContain(audioRes.status());
  expect(audioRes.headers()["content-type"]).toContain("audio/mpeg");

  // Perform field verification + confirm identity
  await page.locator("#verStatus").selectOption("terverifikasi");
  await page
    .locator("#verNote")
    .fill("Dicek langsung di lokasi; temuan oli dibersihkan dan teknisi sudah dikonfirmasi.");
  await page.getByLabel(/Identitas pelapor terkonfirmasi/i).check();
  await page.getByRole("button", { name: /Simpan Verifikasi Lapangan/i }).click();

  await expect(page.getByText("Hasil verifikasi lapangan berhasil disimpan.")).toBeVisible();
  await expect(page.getByText("Identitas Terkonfirmasi")).toBeVisible();
  await page.screenshot({ path: "docs/screenshots/verifikasi-petugas.png" });

  // Confirm unauthenticated users cannot download raw audio attachment
  await page.request.post("/api/auth/logout");
  const unauthAudioRes = await page.request.get(audioSrc!);
  expect([401, 403]).toContain(unauthAudioRes.status());

  expect(pageErrors).toEqual([]);
  expect(
    consoleErrors.filter(
      (e) =>
        !e.includes("net::ERR_INTERNET_DISCONNECTED") &&
        !e.includes("Failed to load resource") &&
        !e.includes("status of 401")
    )
  ).toEqual([]);
});
