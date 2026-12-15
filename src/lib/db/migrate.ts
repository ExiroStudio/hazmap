import path from "path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { getDb } from "./client";

let migrated = false;

export function runMigrations(migrationsFolder?: string): void {
  const db = getDb();
  const folder = migrationsFolder ?? path.resolve(process.cwd(), "drizzle");
  migrate(db, { migrationsFolder: folder });
  migrated = true;
}

export function ensureMigrated(): void {
  if (migrated) return;
  runMigrations();
}

export function resetMigrationState(): void {
  migrated = false;
}

// Allow running via `tsx src/lib/db/migrate.ts`
if (
  typeof process !== "undefined" &&
  process.argv[1] &&
  process.argv[1].endsWith("migrate.ts")
) {
  runMigrations();
  console.log("Database migrations completed.");
}
