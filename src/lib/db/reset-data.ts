import fs from "fs";
import path from "path";
import { getSqlite } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { resolveUploadDir } from "@/lib/uploads";

export interface ResetDataSummary {
  preserved: {
    users: number;
    zones: number;
    settings: number;
    branches: number;
  };
  cleared: {
    reports: number;
    reportEvents: number;
    attachments: number;
    investigations: number;
    actions: number;
    inspections: number;
    aiCalls: number;
    weeklySummaryCaches: number;
    uploadFiles: number;
  };
}

/**
 * Clears all transactional K3 data (reports, events, attachments, investigations,
 * actions, inspections, AI logs, cached weekly summaries, and uploaded files)
 * while preserving `users`, `zones`, `settings`, and `branches`.
 */
export function resetTransactionalData(uploadDirOverride?: string): ResetDataSummary {
  ensureMigrated();
  const sqlite = getSqlite();

  const cleared = sqlite.transaction(() => {
    const actionsDeleted = sqlite.prepare("DELETE FROM actions").run().changes;
    const investigationsDeleted = sqlite.prepare("DELETE FROM investigations").run().changes;
    const attachmentsDeleted = sqlite.prepare("DELETE FROM attachments").run().changes;
    const eventsDeleted = sqlite.prepare("DELETE FROM report_events").run().changes;
    const reportsDeleted = sqlite.prepare("DELETE FROM reports").run().changes;
    const inspectionsDeleted = sqlite.prepare("DELETE FROM inspections").run().changes;
    const aiCallsDeleted = sqlite.prepare("DELETE FROM ai_calls").run().changes;
    const weeklyCacheDeleted = sqlite
      .prepare("DELETE FROM settings WHERE key LIKE ?")
      .run("weekly_ai_summary_%").changes;

    return {
      reports: reportsDeleted,
      reportEvents: eventsDeleted,
      attachments: attachmentsDeleted,
      investigations: investigationsDeleted,
      actions: actionsDeleted,
      inspections: inspectionsDeleted,
      aiCalls: aiCallsDeleted,
      weeklySummaryCaches: weeklyCacheDeleted,
    };
  })();

  sqlite.pragma("wal_checkpoint(TRUNCATE)");

  const uploadDir = uploadDirOverride ?? resolveUploadDir();
  let uploadFilesDeleted = 0;
  if (fs.existsSync(uploadDir)) {
    for (const entry of fs.readdirSync(uploadDir)) {
      if (entry === ".gitkeep") continue;
      fs.rmSync(path.join(uploadDir, entry), { recursive: true, force: true });
      uploadFilesDeleted += 1;
    }
  }

  const count = (table: string): number =>
    (sqlite.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c;

  return {
    preserved: {
      users: count("users"),
      zones: count("zones"),
      settings: count("settings"),
      branches: count("branches"),
    },
    cleared: {
      ...cleared,
      uploadFiles: uploadFilesDeleted,
    },
  };
}

// Allow running via `bun run db:reset-data` (`tsx src/lib/db/reset-data.ts`)
if (
  typeof process !== "undefined" &&
  process.argv[1] &&
  process.argv[1].endsWith("reset-data.ts")
) {
  const result = resetTransactionalData();
  console.log("Reset data selesai (users, zones, settings, branches dipertahankan):");
  console.log(JSON.stringify(result, null, 2));
}
