import { eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { ulid } from "ulid";
import { z } from "zod";
import { requireApiRole, requireApiSession } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { actions, reportEvents, reports } from "@/lib/db/schema";
import { getReportDetailById } from "@/lib/db/queries/reports";
import { REPORT_STATUSES } from "@/lib/domain/constants";

const patchSchema = z.object({
  status: z.enum(REPORT_STATUSES).optional(),
  closeReason: z.string().trim().max(500).optional(),
  comment: z.string().trim().min(1).max(1000).optional(),
  markDisnakerReported: z.boolean().optional(),
  chronologyNeutralized: z.string().trim().min(5).max(5000).optional(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection();
  const auth = await requireApiSession();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const detail = getReportDetailById(id);
  if (!detail) {
    return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
  }
  return NextResponse.json(detail);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  ensureMigrated();
  const db = getDb();

  const existing = db.select().from(reports).where(eq(reports.id, id)).get();
  if (!existing) {
    return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Input pembaruan laporan tidak valid.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const now = Date.now();
  const input = parsed.data;

  // Commenting is allowed for all logged-in roles
  if (input.comment) {
    db.insert(reportEvents)
      .values({
        id: ulid(),
        reportId: id,
        type: "commented",
        actor: auth.session.name,
        payload: { message: input.comment, role: auth.session.role },
        createdAt: now,
      })
      .run();
  }

  if (input.chronologyNeutralized) {
    const roleCheck = await requireApiRole(["kepala_bengkel", "petugas_k3", "manajemen"]);
    if (!roleCheck.ok) return roleCheck.response;

    db.update(reports)
      .set({ chronologyNeutralized: input.chronologyNeutralized })
      .where(eq(reports.id, id))
      .run();

    db.insert(reportEvents)
      .values({
        id: ulid(),
        reportId: id,
        type: "ai_used",
        actor: auth.session.name,
        payload: { feature: "neutralize_chronology" },
        createdAt: now,
      })
      .run();
  }

  if (input.markDisnakerReported) {
    const roleCheck = await requireApiRole(["kepala_bengkel", "petugas_k3", "manajemen"]);
    if (!roleCheck.ok) return roleCheck.response;

    db.update(reports)
      .set({ disnakerReportedAt: now })
      .where(eq(reports.id, id))
      .run();

    db.insert(reportEvents)
      .values({
        id: ulid(),
        reportId: id,
        type: "emergency_triggered",
        actor: auth.session.name,
        payload: {
          note: "Petugas menandai laporan resmi telah disampaikan ke Disnaker secara manual.",
        },
        createdAt: now,
      })
      .run();
  }

  if (input.status && input.status !== existing.status) {
    const roleCheck = await requireApiRole(["kepala_bengkel", "petugas_k3", "manajemen"]);
    if (!roleCheck.ok) return roleCheck.response;

    if (input.status === "selesai") {
      const reportActions = db
        .select()
        .from(actions)
        .where(eq(actions.reportId, id))
        .all();
      const hasDoneAction = reportActions.some((a) => a.status === "done");
      const hasCloseReason = Boolean(input.closeReason && input.closeReason.length >= 5);

      if (!hasDoneAction && !hasCloseReason) {
        return NextResponse.json(
          {
            error:
              "Laporan tidak dapat ditutup sebelum ada minimal 1 tindak lanjut berstatus Selesai atau catatan alasan penutupan.",
          },
          { status: 400 }
        );
      }

      db.update(reports)
        .set({
          status: "selesai",
          closedAt: now,
          closeReason: input.closeReason || "Tindak lanjut telah selesai diverifikasi.",
        })
        .where(eq(reports.id, id))
        .run();
    } else {
      db.update(reports)
        .set({
          status: input.status,
          closedAt: null,
        })
        .where(eq(reports.id, id))
        .run();
    }

    db.insert(reportEvents)
      .values({
        id: ulid(),
        reportId: id,
        type: "status_changed",
        actor: auth.session.name,
        payload: {
          from: existing.status,
          to: input.status,
          reason: input.closeReason || null,
        },
        createdAt: now,
      })
      .run();
  }

  return NextResponse.json({ ok: true, detail: getReportDetailById(id) });
}
