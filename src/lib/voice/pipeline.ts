import fs from "fs";
import { and, eq, gte, ne } from "drizzle-orm";
import { ulid } from "ulid";
import { runVoiceIntakeAi } from "@/lib/ai/features";
import type { AiTransport } from "@/lib/ai/client";
import {
  hasSufficientDiskSpace,
  processAndSaveAudio,
  type NormalizedAudioResult,
} from "@/lib/audio";
import type { SessionPayload } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { generateNextReportCode, getWorkdaySettingsFromDb } from "@/lib/db/queries/reports";
import { attachments, reportEvents, reports, zones } from "@/lib/db/schema";
import type { EscalationLevel, ReporterRole } from "@/lib/domain/constants";
import {
  computeCredibilityScore,
  countDistinctCorroborators,
} from "@/lib/domain/credibility";
import { computeDueAt, recipientFor } from "@/lib/domain/escalation";
import {
  generatePublicCode,
  mapUserRoleToReporterRole,
  validateReporterIdentity,
} from "@/lib/domain/reporter";
import { getEnv, isTurnstileEnabled } from "@/lib/env";

async function verifyTurnstileToken(token: string | null | undefined): Promise<boolean> {
  const env = getEnv();
  if (!isTurnstileEnabled(env)) return true;
  if (!token || !token.trim()) return false;

  try {
    const form = new URLSearchParams({
      secret: env.TURNSTILE_SECRET_KEY.trim(),
      response: token.trim(),
    });
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return Boolean(data.success);
  } catch {
    return false;
  }
}

export async function processVoiceReportAi(
  params: {
    reportId: string;
    mp3Base64: string;
    qrZoneSlug: string | null;
    durationSec: number;
    reporterName: string;
  },
  options?: { transport?: AiTransport; skipLog?: boolean }
): Promise<{ ok: boolean; aiStatus: "berhasil" | "gagal" }> {
  ensureMigrated();
  const db = getDb();
  const now = Date.now();

  const report = db.select().from(reports).where(eq(reports.id, params.reportId)).get();
  if (!report) {
    return { ok: false, aiStatus: "gagal" };
  }

  const aiRes = await runVoiceIntakeAi(
    {
      mp3Base64: params.mp3Base64,
      qrZoneSlug: params.qrZoneSlug,
    },
    options
  );

  if (!aiRes.ok) {
    db.update(reports)
      .set({
        aiStatus: "gagal",
        needsManualReview: true,
      })
      .where(eq(reports.id, params.reportId))
      .run();

    db.insert(reportEvents)
      .values({
        id: ulid(),
        reportId: params.reportId,
        type: "ai_used",
        actor: "Sistem AI Suara",
        payload: {
          feature: "voice_intake",
          ok: false,
          reason: aiRes.error,
        },
        createdAt: now,
      })
      .run();

    return { ok: false, aiStatus: "gagal" };
  }

  const d = aiRes.data;
  const allZones = db.select().from(zones).all();
  const zoneBySlug = new Map(allZones.map((z) => [z.slug, z]));

  let resolvedZone = params.qrZoneSlug ? zoneBySlug.get(params.qrZoneSlug) : undefined;
  let zoneUnclear = false;

  if (!resolvedZone) {
    if (d.zona_slug && zoneBySlug.has(d.zona_slug)) {
      resolvedZone = zoneBySlug.get(d.zona_slug);
    } else {
      zoneUnclear = true;
      resolvedZone = zoneBySlug.get("lantai-servis") ?? allZones[0];
    }
  }

  const targetZoneId = resolvedZone?.id ?? report.zoneId;
  const spokenZoneMatchesQr = Boolean(
    params.qrZoneSlug && d.zona_slug && d.zona_slug === params.qrZoneSlug
  );

  // Soft deduplication (72h window, same zone & hazard, open reports)
  const window72h = 72 * 60 * 60 * 1000;
  const matchingOpen = db
    .select()
    .from(reports)
    .where(
      and(
        eq(reports.zoneId, targetZoneId),
        eq(reports.hazardType, d.jenis_bahaya),
        ne(reports.id, params.reportId),
        ne(reports.status, "selesai"),
        gte(reports.reportedAt, report.reportedAt - window72h)
      )
    )
    .all();

  let duplicateGroupId: string | null = null;
  if (matchingOpen.length > 0) {
    duplicateGroupId = matchingOpen.find((m) => m.duplicateGroupId)?.duplicateGroupId ?? ulid();
    for (const m of matchingOpen) {
      if (!m.duplicateGroupId) {
        db.update(reports)
          .set({ duplicateGroupId })
          .where(eq(reports.id, m.id))
          .run();
      }
    }
  }

  const corroboratingCount = countDistinctCorroborators(
    params.reporterName,
    matchingOpen.map((m) => m.reporterName)
  );

  const reportAtts = db
    .select()
    .from(attachments)
    .where(eq(attachments.reportId, params.reportId))
    .all();
  const hasPhoto = reportAtts.some((a) => a.kind === "foto");

  const credibility = computeCredibilityScore({
    qrOrigin: report.qrOrigin,
    hasAudio: true,
    hasSpeech: d.ada_ucapan,
    durationSec: params.durationSec,
    hasPhoto,
    corroboratingReportsCount: corroboratingCount,
    specificDetails: d.detail_spesifik,
    spokenZoneMatchesQr,
    indikasiIseng: d.indikasi_iseng,
    relevanK3: d.relevan_k3,
  });

  const workdaySettings = getWorkdaySettingsFromDb();
  const level: EscalationLevel = d.tingkat_eskalasi;
  const dueAt = computeDueAt(level, report.reportedAt, workdaySettings);
  const recipient = recipientFor(level);
  const needsManualReview = Boolean(
    !d.relevan_k3 || d.indikasi_iseng || !d.ada_ucapan || zoneUnclear
  );

  const extraNotes: string[] = [];
  if (zoneUnclear) {
    extraNotes.push("Catatan sistem: zona belum jelas dari rekaman suara, mohon lengkapi.");
  }
  if (d.indikasi_iseng && d.alasan_iseng) {
    extraNotes.push(`Perlu peninjauan (${d.alasan_iseng}).`);
  }
  if (!d.relevan_k3) {
    extraNotes.push("Ditandai kemungkinan di luar konteks K3 — mohon tinjau manual.");
  }

  const chronologyFinal =
    extraNotes.length > 0
      ? `${d.kronologi_objektif}\n\n[${extraNotes.join(" ")}]`
      : d.kronologi_objektif;

  db.update(reports)
    .set({
      title: d.judul.slice(0, 80),
      category: d.kategori,
      escalationLevel: level,
      hazardType: d.jenis_bahaya,
      zoneId: targetZoneId,
      chronology: chronologyFinal,
      transcript: d.transkrip,
      hasVictim: d.ada_korban,
      injuryDescription: d.deskripsi_cedera || null,
      ppeNotes: d.apd_terkait.length > 0 ? d.apd_terkait.join(", ") : null,
      dueAt,
      recipientRole: recipient.role,
      aiStatus: "berhasil",
      needsManualReview,
      credibilityScore: credibility.score,
      credibilityFactors: credibility.factors,
      duplicateGroupId,
    })
    .where(eq(reports.id, params.reportId))
    .run();

  db.insert(reportEvents)
    .values({
      id: ulid(),
      reportId: params.reportId,
      type: "ai_used",
      actor: "Sistem AI Suara",
      payload: {
        feature: "voice_intake",
        ok: true,
        escalationLevel: level,
        needsManualReview,
        zoneUnclear,
        credibilityBand: credibility.band,
      },
      createdAt: Date.now(),
    })
    .run();

  return { ok: true, aiStatus: "berhasil" };
}

export interface SubmitVoiceReportInput {
  audioFile: File;
  pelaporNama: string;
  pelaporPeran: string;
  pelaporKontak?: string | null;
  zonaSlug?: string | null;
  turnstileToken?: string | null;
  session: SessionPayload | null;
  now?: number;
  aiTransport?: AiTransport;
  awaitAi?: boolean;
}

export type SubmitVoiceReportOutcome =
  | {
      ok: true;
      status: number;
      reportId: string;
      publicCode: string;
      aiStatus: "menunggu" | "berhasil" | "gagal";
      isSevereEmergency: boolean;
      deduplicated?: boolean;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export async function submitVoiceReport(
  input: SubmitVoiceReportInput
): Promise<SubmitVoiceReportOutcome> {
  ensureMigrated();
  const db = getDb();
  const env = getEnv();
  const now = input.now ?? Date.now();

  if (!hasSufficientDiskSpace()) {
    return {
      ok: false,
      status: 503,
      error: "Kapasitas penyimpanan server hampir penuh. Gunakan jalur tulis atau hubungi Petugas K3.",
    };
  }

  // Global daily public report cap
  const startOfDayWib = (() => {
    const wibOffset = 7 * 60 * 60 * 1000;
    const wib = new Date(now + wibOffset);
    return (
      Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate(), 0, 0, 0, 0) -
      wibOffset
    );
  })();
  const todayPublicCount = db
    .select({ id: reports.id })
    .from(reports)
    .where(and(eq(reports.source, "suara"), gte(reports.reportedAt, startOfDayWib)))
    .all().length;
  if (todayPublicCount >= env.MAX_PUBLIC_REPORTS_PER_DAY) {
    return {
      ok: false,
      status: 429,
      error: "Batas harian laporan suara publik tercapai. Hubungi langsung Kepala Bengkel atau Petugas K3.",
    };
  }

  if (!(await verifyTurnstileToken(input.turnstileToken))) {
    return {
      ok: false,
      status: 400,
      error: "Verifikasi anti-bot gagal. Muat ulang halaman dan coba lagi.",
    };
  }

  // Reporter identity validation (if staff logged in, bind account identity)
  const rawName = input.session ? input.session.name : input.pelaporNama;
  const rawRole: ReporterRole | string = input.session
    ? mapUserRoleToReporterRole(input.session.role)
    : input.pelaporPeran;

  const idValidation = validateReporterIdentity({
    name: rawName,
    role: rawRole,
    contact: input.pelaporKontak ?? null,
  });
  if (!idValidation.success) {
    return {
      ok: false,
      status: 400,
      error: idValidation.error.issues[0]?.message ?? "Identitas pelapor tidak valid.",
    };
  }

  // Validate optional QR zone slug
  let qrZone: { id: string; slug: string; name: string } | null = null;
  if (input.zonaSlug && input.zonaSlug.trim()) {
    const found = db
      .select({ id: zones.id, slug: zones.slug, name: zones.name })
      .from(zones)
      .where(eq(zones.slug, input.zonaSlug.trim()))
      .get();
    if (!found) {
      return {
        ok: false,
        status: 400,
        error: "Kode zona QR tidak dikenali.",
      };
    }
    qrZone = found;
  }

  // Validate & normalize audio via ffprobe + ffmpeg
  let processedAudio: NormalizedAudioResult;
  try {
    processedAudio = await processAndSaveAudio(input.audioFile);
  } catch (err) {
    return {
      ok: false,
      status: 400,
      error: err instanceof Error ? err.message : "Gagal memproses rekaman audio.",
    };
  }

  // Deduplicate identical audio SHA-256 within 24 hours
  const cutoff24h = now - 24 * 60 * 60 * 1000;
  const duplicateAudio = db
    .select({
      id: reports.id,
      publicCode: reports.publicCode,
      aiStatus: reports.aiStatus,
      escalationLevel: reports.escalationLevel,
    })
    .from(reports)
    .where(and(eq(reports.audioSha256, processedAudio.sha256), gte(reports.reportedAt, cutoff24h)))
    .get();

  if (duplicateAudio && duplicateAudio.publicCode) {
    await fs.promises.unlink(processedAudio.absolutePath).catch(() => {});
    return {
      ok: true,
      status: 200,
      reportId: duplicateAudio.id,
      publicCode: duplicateAudio.publicCode,
      aiStatus: duplicateAudio.aiStatus ?? "berhasil",
      isSevereEmergency: duplicateAudio.escalationLevel === "kecelakaan_berat_fatal",
      deduplicated: true,
    };
  }

  const fallbackZone =
    qrZone ??
    db
      .select({ id: zones.id, slug: zones.slug, name: zones.name })
      .from(zones)
      .where(eq(zones.slug, "lantai-servis"))
      .get() ??
    db.select({ id: zones.id, slug: zones.slug, name: zones.name }).from(zones).get()!;

  const reportId = ulid();
  const code = generateNextReportCode();
  const publicCode = generatePublicCode(11);
  const temporaryLevel: EscalationLevel = "cedera_ringan_p3k"; // 1x24h safe fallback
  const workdaySettings = getWorkdaySettingsFromDb();
  const dueAt = computeDueAt(temporaryLevel, now, workdaySettings);
  const recipient = recipientFor(temporaryLevel);

  const initialCredibility = computeCredibilityScore({
    qrOrigin: Boolean(qrZone),
    hasAudio: true,
    hasSpeech: processedAudio.durationSec >= 3,
    durationSec: processedAudio.durationSec,
    hasPhoto: false,
    corroboratingReportsCount: 0,
  });

  db.insert(reports)
    .values({
      id: reportId,
      code,
      publicCode,
      title: qrZone
        ? `Laporan Suara (${qrZone.name})`
        : "Laporan Suara (Menunggu Ringkasan AI)",
      category: "kondisi_tidak_aman",
      escalationLevel: temporaryLevel,
      hazardType: "lainnya",
      zoneId: fallbackZone.id,
      reporterName: idValidation.data.name,
      reporterRef: null,
      reporterUserId: input.session?.userId ?? null,
      reporterRole: idValidation.data.role,
      reporterContact: idValidation.data.contact,
      reporterIdentityConfirmed: Boolean(input.session),
      qrOrigin: Boolean(qrZone),
      occurredAt: now,
      reportedAt: now,
      chronology:
        "Laporan dikirim melalui rekaman suara satu tombol. Menunggu transkripsi dan penyusunan draf oleh AI.",
      chronologyNeutralized: null,
      transcript: null,
      hasVictim: false,
      injuryDescription: null,
      ppeNotes: null,
      status: "dilaporkan",
      dueAt,
      recipientRole: recipient.role,
      escalatedAt: null,
      disnakerReportedAt: null,
      closedAt: null,
      closeReason: null,
      aiStatus: "menunggu",
      needsManualReview: false,
      credibilityScore: initialCredibility.score,
      credibilityFactors: initialCredibility.factors,
      verificationStatus: "belum_diverifikasi",
      audioSha256: processedAudio.sha256,
      source: "suara",
    })
    .run();

  const attId = ulid();
  db.insert(attachments)
    .values({
      id: attId,
      reportId,
      kind: "audio",
      path: processedAudio.fileName,
      mime: processedAudio.mime,
      size: processedAudio.size,
      width: 0,
      height: 0,
      durationSec: processedAudio.durationSec,
      aiDescription: null,
      createdAt: now,
    })
    .run();

  db.insert(reportEvents)
    .values([
      {
        id: ulid(),
        reportId,
        type: "created",
        actor: "Pelapor Suara",
        payload: {
          source: "suara",
          qrOrigin: Boolean(qrZone),
          zoneSlug: qrZone?.slug ?? null,
        },
        createdAt: now,
      },
      {
        id: ulid(),
        reportId,
        type: "attachment_added",
        actor: "Pelapor Suara",
        payload: {
          attachmentId: attId,
          kind: "audio",
          durationSec: processedAudio.durationSec,
        },
        createdAt: now,
      },
    ])
    .run();

  const bgTask = processVoiceReportAi(
    {
      reportId,
      mp3Base64: processedAudio.base64Mp3,
      qrZoneSlug: qrZone?.slug ?? null,
      durationSec: processedAudio.durationSec,
      reporterName: idValidation.data.name,
    },
    { transport: input.aiTransport }
  ).catch((err) => {
    console.error("Voice AI background processing error:", err);
    return { ok: false as const, aiStatus: "gagal" as const };
  });

  if (input.awaitAi) {
    const aiOutcome = await bgTask;
    const refreshed = db
      .select({
        escalationLevel: reports.escalationLevel,
        aiStatus: reports.aiStatus,
      })
      .from(reports)
      .where(eq(reports.id, reportId))
      .get();

    return {
      ok: true,
      status: 201,
      reportId,
      publicCode,
      aiStatus: refreshed?.aiStatus ?? aiOutcome.aiStatus,
      isSevereEmergency: refreshed?.escalationLevel === "kecelakaan_berat_fatal",
    };
  }

  return {
    ok: true,
    status: 201,
    reportId,
    publicCode,
    aiStatus: "menunggu",
    isSevereEmergency: false,
  };
}
