import { eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { reports } from "@/lib/db/schema";
import { checkRateLimit, getHashedClientKey } from "@/lib/rate-limit";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ kode: string }> }
) {
  await connection();
  const hashedIp = getHashedClientKey(request);
  const rl = checkRateLimit(`voice:status:${hashedIp}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Terlalu banyak permintaan." }, { status: 429 });
  }

  const { kode } = await params;
  const normalizedCode = kode.trim().toUpperCase();
  if (!normalizedCode || normalizedCode.length < 8 || normalizedCode.length > 20) {
    return NextResponse.json({ error: "Kode tidak valid." }, { status: 400 });
  }

  ensureMigrated();
  const db = getDb();
  const row = db
    .select({
      publicCode: reports.publicCode,
      aiStatus: reports.aiStatus,
      status: reports.status,
      verificationStatus: reports.verificationStatus,
      escalationLevel: reports.escalationLevel,
    })
    .from(reports)
    .where(eq(reports.publicCode, normalizedCode))
    .get();

  if (!row) {
    return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
  }

  // Strictly status-only: never return reporter identity, chronology, or transcript
  return NextResponse.json(
    {
      ok: true,
      publicCode: row.publicCode,
      aiStatus: row.aiStatus ?? "berhasil",
      status: row.status,
      verificationStatus: row.verificationStatus,
      isSevereEmergency: row.escalationLevel === "kecelakaan_berat_fatal",
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
