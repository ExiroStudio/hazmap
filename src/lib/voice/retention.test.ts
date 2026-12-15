import { eq } from "drizzle-orm";
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbCache } from "@/lib/db/client";
import { resetMigrationState, runMigrations } from "@/lib/db/migrate";
import { attachments, reports, zones } from "@/lib/db/schema";
import { DEFAULT_ZONES } from "@/lib/domain/zones";
import { purgeExpiredAudioAttachments } from "./retention";

describe("purgeExpiredAudioAttachments", () => {
  let tmpDir: string;
  let prevDb: string | undefined;
  let prevUpload: string | undefined;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hazmap-retention-"));
    prevDb = process.env.DATABASE_URL;
    prevUpload = process.env.UPLOAD_DIR;
    process.env.DATABASE_URL = `file:${path.join(tmpDir, "test.db")}`;
    process.env.UPLOAD_DIR = path.join(tmpDir, "uploads");
    fs.mkdirSync(path.join(process.env.UPLOAD_DIR, "audio"), { recursive: true });
    resetDbCache();
    resetMigrationState();
    runMigrations();
    const db = getDb();
    for (const z of DEFAULT_ZONES) {
      db.insert(zones).values(z).onConflictDoNothing().run();
    }
  });

  afterEach(() => {
    resetDbCache();
    if (prevDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDb;
    if (prevUpload === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = prevUpload;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("removes expired audio files and clears attachment record while keeping report and fresh files", async () => {
    const db = getDb();
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    db.insert(reports)
      .values({
        id: "rep-ret-1",
        code: "HZ-2026-9901",
        publicCode: "RETENT0001",
        title: "Laporan lama dengan audio",
        category: "kondisi_tidak_aman",
        escalationLevel: "bahaya_hampir_celaka",
        hazardType: "lantai_licin",
        zoneId: DEFAULT_ZONES[0]!.id,
        reporterName: "Budi",
        reporterRole: "teknisi",
        occurredAt: now - 200 * dayMs,
        reportedAt: now - 200 * dayMs,
        chronology: "Oli tumpah di lantai.",
        hasVictim: false,
        status: "selesai",
        dueAt: now - 199 * dayMs,
        recipientRole: "kepala_bengkel",
        source: "suara",
        verificationStatus: "terverifikasi",
      })
      .run();

    const oldFile = path.join(process.env.UPLOAD_DIR!, "audio", "old.mp3");
    const freshFile = path.join(process.env.UPLOAD_DIR!, "audio", "fresh.mp3");
    fs.writeFileSync(oldFile, "fake-old-mp3");
    fs.writeFileSync(freshFile, "fake-fresh-mp3");

    db.insert(attachments)
      .values([
        {
          id: "att-old",
          reportId: "rep-ret-1",
          kind: "audio",
          path: "audio/old.mp3",
          mime: "audio/mpeg",
          size: 12,
          width: 0,
          height: 0,
          durationSec: 8,
          createdAt: now - 200 * dayMs,
        },
        {
          id: "att-fresh",
          reportId: "rep-ret-1",
          kind: "audio",
          path: "audio/fresh.mp3",
          mime: "audio/mpeg",
          size: 14,
          width: 0,
          height: 0,
          durationSec: 10,
          createdAt: now - 5 * dayMs,
        },
      ])
      .run();

    const result = await purgeExpiredAudioAttachments(180, now);
    expect(result.purgedCount).toBe(1);
    expect(fs.existsSync(oldFile)).toBe(false);
    expect(fs.existsSync(freshFile)).toBe(true);

    const oldRow = db.select().from(attachments).where(eq(attachments.id, "att-old")).get();
    expect(oldRow?.size).toBe(0);
    expect(oldRow?.path).toBe("kedaluwarsa");

    const reportRow = db.select().from(reports).where(eq(reports.id, "rep-ret-1")).get();
    expect(reportRow).toBeTruthy();
  });
});
