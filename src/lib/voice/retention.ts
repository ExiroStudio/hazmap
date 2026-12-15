import { and, eq, gt, lt, ne } from "drizzle-orm";
import fs from "fs";
import path from "path";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { attachments } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";
import { resolveUploadDir } from "@/lib/uploads";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes normalized audio files older than AUDIO_RETENTION_DAYS and clears
 * their attachment metadata while keeping the underlying report intact.
 */
export async function purgeExpiredAudioAttachments(
  retentionDays?: number,
  now: number = Date.now()
): Promise<{ purgedCount: number }> {
  ensureMigrated();
  const days = retentionDays ?? getEnv().AUDIO_RETENTION_DAYS;
  const cutoff = now - days * DAY_MS;

  const db = getDb();
  const expired = db
    .select()
    .from(attachments)
    .where(
      and(
        eq(attachments.kind, "audio"),
        gt(attachments.size, 0),
        ne(attachments.path, "contoh"),
        ne(attachments.path, "kedaluwarsa"),
        lt(attachments.createdAt, cutoff)
      )
    )
    .all();

  if (expired.length === 0) {
    return { purgedCount: 0 };
  }

  const uploadRoot = path.resolve(resolveUploadDir());
  let purgedCount = 0;

  for (const att of expired) {
    const absPath = path.resolve(uploadRoot, att.path);
    if (absPath.startsWith(`${uploadRoot}${path.sep}`)) {
      await fs.promises.unlink(absPath).catch(() => {});
    }

    db.update(attachments)
      .set({
        path: "kedaluwarsa",
        size: 0,
        durationSec: null,
        aiDescription: "Berkas audio dihapus otomatis sesuai batas retensi.",
      })
      .where(eq(attachments.id, att.id))
      .run();

    purgedCount += 1;
  }

  return { purgedCount };
}
