import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { ulid } from "ulid";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { inspections, zones } from "@/lib/db/schema";
import { getIsoWeekKey } from "@/lib/domain/escalation";

const inspectionSchema = z.object({
  zoneId: z.string().min(1),
  result: z.enum(["aman", "temuan"]),
  notes: z.string().trim().max(500).default(""),
  weekKey: z.string().trim().optional(),
  linkedReportId: z.string().nullable().optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiSession();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = inspectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data inspeksi tidak valid.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  ensureMigrated();
  const db = getDb();
  const now = Date.now();
  const weekKey = parsed.data.weekKey || getIsoWeekKey(now);

  const zone = db.select().from(zones).where(eq(zones.id, parsed.data.zoneId)).get();
  if (!zone) {
    return NextResponse.json({ error: "Zona tidak ditemukan." }, { status: 404 });
  }

  const existing = db
    .select()
    .from(inspections)
    .where(and(eq(inspections.zoneId, zone.id), eq(inspections.weekKey, weekKey)))
    .get();

  if (existing) {
    db.update(inspections)
      .set({
        result: parsed.data.result,
        notes: parsed.data.notes,
        inspectorUserId: auth.session.userId,
        inspectedAt: now,
        linkedReportId:
          parsed.data.linkedReportId !== undefined
            ? parsed.data.linkedReportId
            : existing.linkedReportId,
      })
      .where(eq(inspections.id, existing.id))
      .run();

    return NextResponse.json({ ok: true, id: existing.id, weekKey });
  }

  const id = ulid();
  db.insert(inspections)
    .values({
      id,
      weekKey,
      zoneId: zone.id,
      inspectorUserId: auth.session.userId,
      inspectedAt: now,
      result: parsed.data.result,
      notes: parsed.data.notes,
      linkedReportId: parsed.data.linkedReportId ?? null,
    })
    .run();

  return NextResponse.json({ ok: true, id, weekKey }, { status: 201 });
}
