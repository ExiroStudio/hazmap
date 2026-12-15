import { connection } from "next/server";
import { checkFfmpegAvailable } from "@/lib/audio";
import { getSqlite } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import pkg from "../../../../package.json";

export async function GET() {
  await connection();
  try {
    ensureMigrated();
    const sqlite = getSqlite();
    const row = sqlite.prepare("SELECT 1 AS ok").get() as { ok: number } | undefined;
    const dbUp = row?.ok === 1;
    const ffmpegAvailable = await checkFfmpegAvailable();
    return Response.json(
      {
        ok: dbUp,
        version: pkg.version,
        db: dbUp ? "up" : "down",
        ffmpeg: ffmpegAvailable ? "up" : "missing",
        timestamp: new Date().toISOString(),
      },
      { status: dbUp ? 200 : 503 }
    );
  } catch (err) {
    return Response.json(
      {
        ok: false,
        version: pkg.version,
        db: "down",
        error: err instanceof Error ? err.message : "Database unavailable",
      },
      { status: 503 }
    );
  }
}
