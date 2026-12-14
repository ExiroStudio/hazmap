import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import { getEnv } from "@/lib/env";

export type HazmapDb = BetterSQLite3Database<typeof schema>;

let cachedSqlite: Database.Database | null = null;
let cachedDb: HazmapDb | null = null;
let cachedPath: string | null = null;

export function resolveDatabasePath(databaseUrl?: string): string {
  const url = databaseUrl ?? getEnv().DATABASE_URL;
  if (url === ":memory:") return ":memory:";
  const stripped = url.startsWith("file:") ? url.slice(5) : url;
  return path.isAbsolute(stripped)
    ? stripped
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), stripped);
}

export function getSqlite(): Database.Database {
  const targetPath = resolveDatabasePath();
  if (cachedSqlite && cachedPath === targetPath) {
    return cachedSqlite;
  }

  if (targetPath !== ":memory:") {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const sqlite = new Database(targetPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");

  cachedSqlite = sqlite;
  cachedPath = targetPath;
  cachedDb = drizzle(sqlite, { schema });
  return sqlite;
}

export function getDb(): HazmapDb {
  if (!cachedDb) {
    getSqlite();
  }
  return cachedDb!;
}

export function resetDbCache(): void {
  if (cachedSqlite) {
    try {
      cachedSqlite.close();
    } catch {
      // ignore close errors
    }
  }
  cachedSqlite = null;
  cachedDb = null;
  cachedPath = null;
}
