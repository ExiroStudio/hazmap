import fs from "fs";
import path from "path";
import Database from "better-sqlite3";

const rawUrl = process.env.DATABASE_URL || "file:./data/hazmap.db";
const dbFile = rawUrl.startsWith("file:") ? rawUrl.slice(5) : rawUrl;
const dbPath = path.isAbsolute(dbFile) ? dbFile : path.resolve(process.cwd(), dbFile);

const rawUpload = process.env.UPLOAD_DIR || "./data/uploads";
const uploadDir = path.isAbsolute(rawUpload) ? rawUpload : path.resolve(process.cwd(), rawUpload);

if (!fs.existsSync(dbPath)) {
  console.error(`Database tidak ditemukan di: ${dbPath}`);
  process.exit(1);
}

const db = new Database(dbPath);
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

const cleared = db.transaction(() => ({
  actions: db.prepare("DELETE FROM actions").run().changes,
  investigations: db.prepare("DELETE FROM investigations").run().changes,
  attachments: db.prepare("DELETE FROM attachments").run().changes,
  reportEvents: db.prepare("DELETE FROM report_events").run().changes,
  reports: db.prepare("DELETE FROM reports").run().changes,
  inspections: db.prepare("DELETE FROM inspections").run().changes,
  aiCalls: db.prepare("DELETE FROM ai_calls").run().changes,
  weeklySummaryCaches: db
    .prepare("DELETE FROM settings WHERE key LIKE ?")
    .run("weekly_ai_summary_%").changes,
}))();

db.pragma("wal_checkpoint(TRUNCATE)");

let uploadFiles = 0;
if (fs.existsSync(uploadDir)) {
  for (const entry of fs.readdirSync(uploadDir)) {
    if (entry === ".gitkeep") continue;
    fs.rmSync(path.join(uploadDir, entry), { recursive: true, force: true });
    uploadFiles += 1;
  }
}

const count = (table) => db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c;
console.log("Reset data selesai (users, zones, settings, branches dipertahankan):");
console.log(
  JSON.stringify(
    {
      preserved: {
        users: count("users"),
        zones: count("zones"),
        settings: count("settings"),
        branches: count("branches"),
      },
      cleared: { ...cleared, uploadFiles },
    },
    null,
    2
  )
);
