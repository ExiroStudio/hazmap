import fs from "fs";
import path from "path";
import { eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { attachments } from "@/lib/db/schema";
import { resolveUploadDir } from "@/lib/uploads";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection();
  const auth = await requireApiSession();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  ensureMigrated();
  const db = getDb();

  const att = db.select().from(attachments).where(eq(attachments.id, id)).get();
  if (!att) {
    return NextResponse.json({ error: "Lampiran tidak ditemukan." }, { status: 404 });
  }

  const uploadDir = resolveUploadDir();
  const safeName = path.basename(att.path);
  const fullPath = path.join(uploadDir, safeName);

  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: "Berkas gambar tidak ditemukan." }, { status: 404 });
  }

  const data = await fs.promises.readFile(fullPath);
  return new NextResponse(data, {
    status: 200,
    headers: {
      "Content-Type": att.mime || "image/webp",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
