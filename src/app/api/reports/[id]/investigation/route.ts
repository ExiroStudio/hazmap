import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { ulid } from "ulid";
import { z } from "zod";
import { requireApiRole } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { investigations, reportEvents, reports } from "@/lib/db/schema";

const manualInvestigationSchema = z.object({
  equipmentEvaluation: z.string().trim().max(1000).optional(),
  addWhy: z
    .object({
      question: z.string().trim().min(3).max(300),
      answer: z.string().trim().min(2).max(1000),
    })
    .optional(),
  rootCause: z.string().trim().max(1000).optional(),
  complete: z.boolean().optional(),
  reset: z.boolean().optional(),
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

  const parsed = manualInvestigationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data investigasi tidak valid.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const now = Date.now();
  const input = parsed.data;
  let inv = db
    .select()
    .from(investigations)
    .where(eq(investigations.reportId, id))
    .get();

  if (!inv) {
    const newId = ulid();
    db.insert(investigations)
      .values({
        id: newId,
        reportId: id,
        status: "open",
        whys: [],
        rootCause: null,
        equipmentEvaluation: input.equipmentEvaluation ?? null,
        createdAt: now,
        completedAt: null,
      })
      .run();
    inv = db.select().from(investigations).where(eq(investigations.id, newId)).get()!;
  }

  if (input.reset) {
    db.update(investigations)
      .set({ status: "open", whys: [], rootCause: null, completedAt: null })
      .where(eq(investigations.id, inv.id))
      .run();
  } else {
    const nextRootCause = input.rootCause !== undefined ? input.rootCause : inv.rootCause;
    if (input.complete && (!nextRootCause || nextRootCause.trim().length < 5)) {
      return NextResponse.json(
        { error: "Simpulan akar masalah sistemik (minimal 5 karakter) wajib diisi sebelum menyelesaikan investigasi." },
        { status: 400 }
      );
    }

    const nextWhys = [...inv.whys.filter((w) => Boolean(w.answer))];
    if (input.addWhy && nextWhys.length < 5) {
      nextWhys.push({
        question: input.addWhy.question,
        answer: input.addWhy.answer,
      });
    }

    const shouldComplete = Boolean(input.complete && nextRootCause);
    db.update(investigations)
      .set({
        whys: nextWhys,
        equipmentEvaluation:
          input.equipmentEvaluation !== undefined
            ? input.equipmentEvaluation
            : inv.equipmentEvaluation,
        rootCause: nextRootCause,
        status: shouldComplete ? "completed" : inv.status,
        completedAt: shouldComplete ? now : inv.completedAt,
      })
      .where(eq(investigations.id, inv.id))
      .run();
  }

  if (report.status === "dilaporkan" || report.status === "ditinjau") {
    db.update(reports)
      .set({ status: "investigasi" })
      .where(eq(reports.id, report.id))
      .run();
  }

  const eventMessage = input.reset
    ? "Sesi investigasi 5 Mengapa diulang."
    : input.complete
      ? "Investigasi 5 Mengapa & Evaluasi Alat diselesaikan secara manual."
      : "Pembaruan catatan investigasi / evaluasi alat.";

  db.insert(reportEvents)
    .values({
      id: ulid(),
      reportId: id,
      type: "commented",
      actor: auth.session.name,
      payload: {
        message: eventMessage,
      },
      createdAt: now,
    })
    .run();

  const updated = db
    .select()
    .from(investigations)
    .where(eq(investigations.id, inv.id))
    .get();

  return NextResponse.json({ ok: true, investigation: updated });
}
