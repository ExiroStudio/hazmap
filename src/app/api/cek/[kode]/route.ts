import { eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { ulid } from "ulid";
import { processAndSaveAudio } from "@/lib/audio";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { actions, attachments, reportEvents, reports } from "@/lib/db/schema";
import {
  PUBLIC_VERIFICATION_LABELS,
  STATUS_LABELS,
  type ControlLevel,
} from "@/lib/domain/constants";
import { computeCredibilityScore } from "@/lib/domain/credibility";
import { sanitizeReporterText } from "@/lib/domain/reporter";
import { checkRateLimit, getHashedClientKey } from "@/lib/rate-limit";
import { processAndSaveImage } from "@/lib/uploads";

const STAGE_PUBLIC_LABELS: Record<string, string> = {
  dilaporkan: "Diterima",
  ditinjau: "Ditinjau",
  investigasi: "Investigasi",
  tindak_lanjut: "Tindak lanjut",
  selesai: "Selesai",
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ kode: string }> }
) {
  await connection();
  const hashedIp = getHashedClientKey(request);
  const rl = checkRateLimit(`public:cek:get:${hashedIp}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Terlalu banyak permintaan." }, { status: 429 });
  }

  const { kode } = await params;
  const normalized = kode.trim().toUpperCase();
  if (!normalized || normalized.length < 8 || normalized.length > 20) {
    return NextResponse.json({ error: "Kode pelacak tidak valid." }, { status: 400 });
  }

  ensureMigrated();
  const db = getDb();
  const report = db
    .select()
    .from(reports)
    .where(eq(reports.publicCode, normalized))
    .get();

  if (!report) {
    return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
  }

  const reportActions = db
    .select({
      controlLevel: actions.controlLevel,
      status: actions.status,
      doneAt: actions.doneAt,
    })
    .from(actions)
    .where(eq(actions.reportId, report.id))
    .all();

  // Strictly sanitized: NO chronology, NO transcript, NO audio/photo, NO reporter identity
  return NextResponse.json(
    {
      ok: true,
      publicCode: report.publicCode,
      status: report.status,
      stageLabel: STAGE_PUBLIC_LABELS[report.status] ?? STATUS_LABELS[report.status],
      aiStatus: report.aiStatus ?? "berhasil",
      verificationStatus: report.verificationStatus,
      verificationLabel: PUBLIC_VERIFICATION_LABELS[report.verificationStatus],
      infoQuestion:
        report.verificationStatus === "perlu_info" ? report.verificationNote : null,
      actionsSummary: reportActions.map((a: { controlLevel: ControlLevel; status: string; doneAt: number | null }) => ({
        controlLevel: a.controlLevel,
        status: a.status,
        doneAt: a.doneAt,
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ kode: string }> }
) {
  const hashedIp = getHashedClientKey(request);
  const rl = checkRateLimit(`public:cek:post:${hashedIp}`, 10, 10 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak unggahan tambahan. Silakan tunggu sebentar." },
      { status: 429 }
    );
  }

  const { kode } = await params;
  const normalized = kode.trim().toUpperCase();
  if (!normalized || normalized.length < 8 || normalized.length > 20) {
    return NextResponse.json({ error: "Kode pelacak tidak valid." }, { status: 400 });
  }

  ensureMigrated();
  const db = getDb();
  const report = db
    .select()
    .from(reports)
    .where(eq(reports.publicCode, normalized))
    .get();

  if (!report) {
    return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Format unggahan tidak valid." }, { status: 400 });
  }

  const photo = formData.get("photo");
  const audio = formData.get("audio");
  const noteRaw = formData.get("note");
  const note = typeof noteRaw === "string" ? sanitizeReporterText(noteRaw).slice(0, 1000) : "";

  const hasPhotoUpload = photo instanceof File && photo.size > 0;
  const hasAudioUpload = audio instanceof File && audio.size > 0;

  if (!hasPhotoUpload && !hasAudioUpload && note.length < 3) {
    return NextResponse.json(
      { error: "Lampirkan foto bukti, rekaman tambahan, atau keterangan singkat." },
      { status: 400 }
    );
  }

  // Outside `perlu_info`, allow quick photo proof attachment shortly after submission (within 30 min)
  const now = Date.now();
  const withinGrace = now - report.reportedAt <= 30 * 60_000;
  if (report.verificationStatus !== "perlu_info" && !(hasPhotoUpload && withinGrace)) {
    return NextResponse.json(
      { error: "Laporan ini tidak sedang meminta informasi tambahan." },
      { status: 400 }
    );
  }

  if (hasPhotoUpload) {
    try {
      const processed = await processAndSaveImage(photo);
      const attId = ulid();
      db.insert(attachments)
        .values({
          id: attId,
          reportId: report.id,
          kind: "foto",
          path: processed.fileName,
          mime: processed.mime,
          size: processed.size,
          width: processed.width,
          height: processed.height,
          durationSec: null,
          aiDescription: null,
          createdAt: now,
        })
        .run();

      db.insert(reportEvents)
        .values({
          id: ulid(),
          reportId: report.id,
          type: "attachment_added",
          actor: "Pelapor (via Kode Pelacak)",
          payload: { attachmentId: attId, kind: "foto" },
          createdAt: now,
        })
        .run();

      // Recompute credibility if photo was added
      const currentAtts = db
        .select()
        .from(attachments)
        .where(eq(attachments.reportId, report.id))
        .all();
      const audioAtt = currentAtts.find((a) => a.kind === "audio");
      const cred = computeCredibilityScore({
        qrOrigin: report.qrOrigin,
        hasAudio: Boolean(audioAtt),
        hasSpeech: Boolean(report.transcript && report.transcript.trim().length > 0),
        durationSec: audioAtt?.durationSec ?? null,
        hasPhoto: true,
        corroboratingReportsCount: 0,
      });
      if ((report.credibilityScore ?? 0) < cred.score) {
        db.update(reports)
          .set({
            credibilityScore: cred.score,
            credibilityFactors: cred.factors,
          })
          .where(eq(reports.id, report.id))
          .run();
      }
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Gagal memproses foto." },
        { status: 400 }
      );
    }
  }

  if (hasAudioUpload && report.verificationStatus === "perlu_info") {
    try {
      const processedAudio = await processAndSaveAudio(audio);
      const attId = ulid();
      db.insert(attachments)
        .values({
          id: attId,
          reportId: report.id,
          kind: "audio",
          path: processedAudio.fileName,
          mime: processedAudio.mime,
          size: processedAudio.size,
          width: 0,
          height: 0,
          durationSec: processedAudio.durationSec,
          aiDescription: "Rekaman info tambahan dari pelapor",
          createdAt: now,
        })
        .run();

      db.insert(reportEvents)
        .values({
          id: ulid(),
          reportId: report.id,
          type: "attachment_added",
          actor: "Pelapor (via Kode Pelacak)",
          payload: { attachmentId: attId, kind: "audio", durationSec: processedAudio.durationSec },
          createdAt: now,
        })
        .run();
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Gagal memproses rekaman tambahan." },
        { status: 400 }
      );
    }
  }

  if (note.length >= 3 && report.verificationStatus === "perlu_info") {
    db.insert(reportEvents)
      .values({
        id: ulid(),
        reportId: report.id,
        type: "commented",
        actor: "Pelapor (via Kode Pelacak)",
        payload: { message: `Info tambahan pelapor: ${note}` },
        createdAt: now,
      })
      .run();
  }

  if (report.verificationStatus === "perlu_info") {
    db.update(reports)
      .set({ verificationStatus: "belum_diverifikasi" })
      .where(eq(reports.id, report.id))
      .run();
  }

  return NextResponse.json({ ok: true });
}
