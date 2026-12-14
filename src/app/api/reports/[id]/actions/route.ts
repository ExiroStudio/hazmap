import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { ulid } from "ulid";
import { z } from "zod";
import { requireApiRole } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { actions, reportEvents, reports } from "@/lib/db/schema";
import { CONTROL_LEVELS } from "@/lib/domain/constants";

const createActionSchema = z.object({
  controlLevel: z.enum(CONTROL_LEVELS),
  description: z.string().trim().min(5, "Deskripsi tindak lanjut minimal 5 karakter").max(600),
  assignee: z.string().trim().min(2).max(100),
  investigationId: z.string().optional().nullable(),
  dueDate: z.number().int().positive().optional().nullable(),
});

const patchActionSchema = z.object({
  actionId: z.string().min(1),
  status: z.enum(["todo", "doing", "done"]),
  evidenceNote: z.string().trim().max(500).optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiRole(["kepala_bengkel", "petugas_k3", "manajemen"]);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  ensureMigrated();
  const db = getDb();

  const report = db.select().from(reports).where(eq(reports.id, id)).get();
  if (!report) {
    return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = createActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data tindak lanjut tidak valid.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const now = Date.now();
  const actionId = ulid();
  db.insert(actions)
    .values({
      id: actionId,
      reportId: id,
      investigationId: parsed.data.investigationId ?? null,
      controlLevel: parsed.data.controlLevel,
      description: parsed.data.description,
      assignee: parsed.data.assignee,
      dueDate: parsed.data.dueDate ?? now + 3 * 24 * 60 * 60 * 1000,
      status: "todo",
      doneAt: null,
      evidenceNote: null,
      createdAt: now,
    })
    .run();

  if (
    report.status === "dilaporkan" ||
    report.status === "ditinjau" ||
    report.status === "investigasi"
  ) {
    db.update(reports)
      .set({ status: "tindak_lanjut" })
      .where(eq(reports.id, id))
      .run();
  }

  db.insert(reportEvents)
    .values({
      id: ulid(),
      reportId: id,
      type: "commented",
      actor: auth.session.name,
      payload: {
        message: `Menambahkan tindak lanjut (${parsed.data.controlLevel}): ${parsed.data.description}`,
      },
      createdAt: now,
    })
    .run();

  return NextResponse.json({ ok: true, actionId }, { status: 201 });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiRole(["kepala_bengkel", "petugas_k3", "manajemen"]);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  ensureMigrated();
  const db = getDb();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = patchActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data pembaruan tindak lanjut tidak valid." }, { status: 400 });
  }

  const existing = db
    .select()
    .from(actions)
    .where(eq(actions.id, parsed.data.actionId))
    .get();
  if (!existing || existing.reportId !== id) {
    return NextResponse.json({ error: "Tindak lanjut tidak ditemukan." }, { status: 404 });
  }

  const now = Date.now();
  db.update(actions)
    .set({
      status: parsed.data.status,
      doneAt: parsed.data.status === "done" ? now : null,
      evidenceNote: parsed.data.evidenceNote ?? existing.evidenceNote,
    })
    .where(eq(actions.id, existing.id))
    .run();

  db.insert(reportEvents)
    .values({
      id: ulid(),
      reportId: id,
      type: "commented",
      actor: auth.session.name,
      payload: {
        message: `Status tindak lanjut diubah menjadi "${parsed.data.status}"${
          parsed.data.evidenceNote ? `: ${parsed.data.evidenceNote}` : ""
        }`,
      },
      createdAt: now,
    })
    .run();

  return NextResponse.json({ ok: true });
}
