import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { getDb, resetDbCache } from "@/lib/db/client";
import { resetTransactionalData } from "@/lib/db/reset-data";
import { aiCalls, settings } from "@/lib/db/schema";
import { seedDatabase } from "@/lib/db/seed";

describe("resetTransactionalData", () => {
  const originalDbUrl = process.env.DATABASE_URL;
  const originalUploadDir = process.env.UPLOAD_DIR;
  let tempDir = "";

  afterEach(() => {
    resetDbCache();
    if (originalDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDbUrl;
    if (originalUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = originalUploadDir;
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    tempDir = "";
  });

  it("clears reports, inspections, AI logs, weekly caches, and uploads while preserving users and zones", async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "hazmap-reset-test-"));
    const dbPath = path.join(tempDir, "test.db");
    const uploadDir = path.join(tempDir, "uploads");
    fs.mkdirSync(uploadDir, { recursive: true });
    fs.writeFileSync(path.join(uploadDir, "sample.webp"), "dummy");
    fs.writeFileSync(path.join(uploadDir, ".gitkeep"), "");

    process.env.DATABASE_URL = `file:${dbPath}`;
    process.env.UPLOAD_DIR = uploadDir;
    resetDbCache();

    const seeded = await seedDatabase({ demoPassword: "test-demo-password" });
    expect(seeded.seeded).toBe(true);
    expect(seeded.reportsCount).toBeGreaterThan(0);

    const db = getDb();
    db.insert(settings)
      .values({ key: "weekly_ai_summary_2026-W51", value: "{}", updatedAt: Date.now() })
      .run();
    db.insert(aiCalls)
      .values({
        id: "ai-1",
        feature: "intake",
        model: "test",
        durationMs: 120,
        ok: true,
        error: null,
        createdAt: Date.now(),
      })
      .run();

    const result = resetTransactionalData(uploadDir);

    expect(result.preserved.users).toBe(4);
    expect(result.preserved.zones).toBe(10);
    expect(result.preserved.settings).toBe(5);
    expect(result.preserved.branches).toBe(4);
    expect(result.cleared.reports).toBeGreaterThan(0);
    expect(result.cleared.inspections).toBeGreaterThan(0);
    expect(result.cleared.aiCalls).toBe(1);
    expect(result.cleared.weeklySummaryCaches).toBe(1);
    expect(result.cleared.uploadFiles).toBe(1);
    expect(fs.existsSync(path.join(uploadDir, ".gitkeep"))).toBe(true);
    expect(fs.existsSync(path.join(uploadDir, "sample.webp"))).toBe(false);
  });
});
