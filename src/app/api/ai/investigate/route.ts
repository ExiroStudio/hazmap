import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { ulid } from "ulid";
import { z } from "zod";
import { requireApiRole } from "@/lib/auth/guards";
import { runInvestigateTurnAi } from "@/lib/ai/features";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { investigations, reportEvents, reports, zones } from "@/lib/db/schema";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const bodySchema = z.object({
  reportId: z.string().min(1),
  answer: z.string().trim().max(1000).optional(),
  equipmentEvaluation: z.string().trim().max(1000).optional(),
  reset: z.boolean().optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiRole(["kepala_bengkel", "petugas_k3", "manajemen"]);
  if (!auth.ok) return auth.response;

  const ip = getClientIp(request);
  const rl = checkRateLimit(`ai:investigate:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Batas permintaan investigasi AI (20/menit) tercapai." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Input investigasi tidak valid." }, { status: 400 });
  }

  ensureMigrated();
  const db = getDb();
  const { reportId, answer, equipmentEvaluation, reset } = parsed.data;

  const report = db.select().from(reports).where(eq(reports.id, reportId)).get();
  if (!report) {
    return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
  }
  const zone = db.select().from(zones).where(eq(zones.id, report.zoneId)).get();

  let inv = db
    .select()
    .from(investigations)
    .where(eq(investigations.reportId, reportId))
    .get();

  const now = Date.now();
  if (!inv) {
    const newId = ulid();
    db.insert(investigations)
      .values({
        id: newId,
        reportId,
        status: "open",
        whys: [],
        rootCause: null,
        equipmentEvaluation: equipmentEvaluation || null,
        createdAt: now,
        completedAt: null,
      })
      .run();
    inv = db.select().from(investigations).where(eq(investigations.id, newId)).get()!;
  } else if (reset) {
    db.update(investigations)
      .set({ status: "open", whys: [], rootCause: null, completedAt: null })
      .where(eq(investigations.id, inv.id))
      .run();
    inv = { ...inv, status: "open", whys: [], rootCause: null, completedAt: null };
  }

  const history = [...inv.whys];
  // If there was a pending question (stored with empty answer) or we append the user's answer to the last question
  if (answer && answer.trim()) {
    const lastIdx = history.length - 1;
    if (lastIdx >= 0 && !history[lastIdx]!.answer) {
      history[lastIdx] = {
        question: history[lastIdx]!.question,
        answer: answer.trim(),
      };
    } else {
      history.push({
        question: `Observasi Lanjutan #${history.length + 1}`,
        answer: answer.trim(),
      });
    }
  }

  if (equipmentEvaluation !== undefined) {
    db.update(investigations)
      .set({ equipmentEvaluation })
      .where(eq(investigations.id, inv.id))
      .run();
  }

  const completedHistory = history.filter((h) => Boolean(h.answer));

  const aiRes = await runInvestigateTurnAi({
    title: report.title,
    chronology: report.chronologyNeutralized || report.chronology,
    zoneName: zone?.name ?? "Bengkel",
    hazardType: report.hazardType,
    history: completedHistory,
    equipmentNotes: equipmentEvaluation ?? inv.equipmentEvaluation ?? undefined,
  });

  if (!aiRes.ok) {
    // Still save any manual answer/equipment evaluation provided
    db.update(investigations)
      .set({ whys: history })
      .where(eq(investigations.id, inv.id))
      .run();

    return NextResponse.json(
      { ok: false, disabled: aiRes.disabled, error: aiRes.error, investigation: { ...inv, whys: history } },
      { status: aiRes.disabled ? 200 : 502 }
    );
  }

  const turn = aiRes.data;
  const nextWhys = [...completedHistory];
  if (!turn.selesai && turn.pertanyaan_berikutnya) {
    nextWhys.push({ question: turn.pertanyaan_berikutnya, answer: "" });
  }

  const nextStatus = turn.selesai ? "completed" : "open";
  db.update(investigations)
    .set({
      status: nextStatus,
      whys: nextWhys,
      rootCause: turn.akar_masalah ?? inv.rootCause,
      equipmentEvaluation:
        equipmentEvaluation ?? turn.evaluasi_alat_saran ?? inv.equipmentEvaluation,
      completedAt: turn.selesai ? now : null,
    })
    .where(eq(investigations.id, inv.id))
    .run();

  if (report.status === "dilaporkan" || report.status === "ditinjau") {
    db.update(reports)
      .set({ status: "investigasi" })
      .where(eq(reports.id, report.id))
      .run();
  }

  db.insert(reportEvents)
    .values({
      id: ulid(),
      reportId,
      type: "ai_used",
      actor: auth.session.name,
      payload: {
        feature: "investigate_5_whys",
        turn: completedHistory.length,
        completed: turn.selesai,
      },
      createdAt: now,
    })
    .run();

  const updatedInv = db
    .select()
    .from(investigations)
    .where(eq(investigations.id, inv.id))
    .get();

  return NextResponse.json({
    ok: true,
    turn,
    investigation: updatedInv,
  });
}
