import fs from "fs";
import path from "path";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requireApiRole, requireApiSession } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { attachments } from "@/lib/db/schema";
import { resolveUploadDir } from "@/lib/uploads";

export async function serveAttachmentById(request: Request, id: string): Promise<Response> {
  const auth = await requireApiSession();
  if (!auth.ok) return auth.response;

  ensureMigrated();
  const db = getDb();

  const att = db.select().from(attachments).where(eq(attachments.id, id)).get();
  if (!att) {
    return NextResponse.json({ error: "Lampiran tidak ditemukan." }, { status: 404 });
  }

  // Audio evidence is strictly restricted to safety/management staff
  if (att.kind === "audio") {
    const roleCheck = await requireApiRole(["kepala_bengkel", "petugas_k3", "manajemen"]);
    if (!roleCheck.ok) return roleCheck.response;
  }

  const uploadDir = path.resolve(resolveUploadDir());
  const normalizedRel = att.path.replace(/\\/g, "/").replace(/^\/+/, "");
  const fullPath = path.resolve(uploadDir, normalizedRel);

  // Path traversal defense
  if (!fullPath.startsWith(`${uploadDir}${path.sep}`)) {
    return NextResponse.json({ error: "Lokasi berkas tidak valid." }, { status: 400 });
  }

  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: "Berkas lampiran tidak ditemukan." }, { status: 404 });
  }

  const stat = await fs.promises.stat(fullPath);
  const totalSize = stat.size;
  const contentType = att.mime || (att.kind === "audio" ? "audio/mpeg" : "image/webp");
  const rangeHeader = request.headers.get("range");

  if (rangeHeader && rangeHeader.startsWith("bytes=")) {
    const [startRaw, endRaw] = rangeHeader.replace("bytes=", "").split("-");
    const start = startRaw ? Number.parseInt(startRaw, 10) : 0;
    const end = endRaw ? Number.parseInt(endRaw, 10) : totalSize - 1;

    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      start >= totalSize ||
      end < start
    ) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          "Content-Range": `bytes */${totalSize}`,
        },
      });
    }

    const clampedEnd = Math.min(end, totalSize - 1);
    const chunkSize = clampedEnd - start + 1;
    const handle = await fs.promises.open(fullPath, "r");
    const buf = Buffer.alloc(chunkSize);
    try {
      await handle.read(buf, 0, chunkSize, start);
    } finally {
      await handle.close();
    }

    return new NextResponse(buf, {
      status: 206,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(chunkSize),
        "Content-Range": `bytes ${start}-${clampedEnd}/${totalSize}`,
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const data = await fs.promises.readFile(fullPath);
  return new NextResponse(data, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(totalSize),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
