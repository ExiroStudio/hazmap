import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { ulid } from "ulid";
import { z } from "zod";
import { requireApiRole } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { getReportDetailById, getWorkdaySettingsFromDb } from "@/lib/db/queries/reports";
import { reportEvents, reports, zones } from "@/lib/db/schema";
import {
  ESCALATION_LEVELS,
  HAZARD_TYPES,
  REPORT_CATEGORIES,
  VERIFICATION_STATUSES,
} from "@/lib/domain/constants";
import { computeDueAt, recipientFor } from "@/lib/domain/escalation";

const verifyOrCorrectSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("verify"),
    verificationStatus: z.enum(VERIFICATION_STATUSES),
    verificationNote: z.string().trim().max(1000).optional(),
    confirmIdentity: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("correct_ai"),
    title: z.string().trim().min(3).max(120),
    category: z.enum(REPORT_CATEGORIES),
    escalationLevel: z.enum(ESCALATION_LEVELS),
    hazardType: z.enum([...HAZARD_TYPES, "lainnya"]),
    zoneSlug: z.string().trim().min(1),
    chronology: z.string().trim().min(5).max(5000),
  }),
]);

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiRole(["kepala_bengkel", "petugas_k3", "manajemen"]);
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

  const parsed = verifyOrCorrectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Input verifikasi atau koreksi tidak valid.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const now = Date.now();
  const input = parsed.data;

  if (input.action === "verify") {
    const note = input.verificationNote?.trim() ?? "";
    if (input.verificationStatus !== "belum_diverifikasi" && note.length < 5) {
      return NextResponse.json(
        {
          error:
            "Catatan verifikasi lapangan wajib diisi minimal 5 karakter (jelaskan kondisi yang dilihat di lokasi).",
        },
        { status: 400 }
      );
    }

    const nextStatus =
      input.verificationStatus === "terverifikasi" && existing.status === "dilaporkan"
        ? "ditinjau"
        : existing.status;

    const nextIdentityConfirmed =
      input.confirmIdentity !== undefined
        ? input.confirmIdentity
        : existing.reporterIdentityConfirmed;

    db.update(reports)
      .set({
        verificationStatus: input.verificationStatus,
        verificationNote: note || existing.verificationNote,
        verifiedByUserId: auth.session.userId,
        verifiedAt: now,
        reporterIdentityConfirmed: nextIdentityConfirmed,
        status: nextStatus,
        needsManualReview:
          input.verificationStatus === "terverifikasi" ||
          input.verificationStatus === "tidak_terbukti"
            ? false
            : existing.needsManualReview,
      })
      .where(eq(reports.id, id))
      .run();

    db.insert(reportEvents)
      .values({
        id: ulid(),
        reportId: id,
        type: "verified",
        actor: auth.session.name,
        payload: {
          verificationStatus: input.verificationStatus,
          identityConfirmed: nextIdentityConfirmed,
          note: note || "Status verifikasi diperbarui.",
        },
        createdAt: now,
      })
      .run();

    return NextResponse.json({
      ok: true,
      detail: getReportDetailById(id, auth.session.role),
    });
  }

  // action === "correct_ai"
  const zone = db.select().from(zones).where(eq(zones.slug, input.zoneSlug)).get();
  if (!zone) {
    return NextResponse.json({ error: "Zona bengkel tidak ditemukan." }, { status: 400 });
  }

  const workdaySettings = getWorkdaySettingsFromDb();
  const dueAt =
    input.escalationLevel !== existing.escalationLevel
      ? computeDueAt(input.escalationLevel, existing.reportedAt, workdaySettings)
      : existing.dueAt;
  const recipient = recipientFor(input.escalationLevel);

  db.update(reports)
    .set({
      title: input.title,
      category: input.category,
      escalationLevel: input.escalationLevel,
      hazardType: input.hazardType,
      zoneId: zone.id,
      chronology: input.chronology,
      dueAt,
      recipientRole: recipient.role,
      needsManualReview: false,
    })
    .where(eq(reports.id, id))
    .run();

  db.insert(reportEvents)
    .values({
      id: ulid(),
      reportId: id,
      type: "commented",
      actor: auth.session.name,
      payload: {
        message: "Petugas melakukan koreksi manual terhadap hasil klasifikasi/draf AI.",
      },
      createdAt: now,
    })
    .run();

  return NextResponse.json({
    ok: true,
    detail: getReportDetailById(id, auth.session.role),
  });
}
