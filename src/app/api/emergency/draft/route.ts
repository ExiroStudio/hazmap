import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { ulid } from "ulid";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/guards";
import { runDisnakerDraftAi } from "@/lib/ai/features";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { reportEvents, reports, zones } from "@/lib/db/schema";
import { generateNextReportCode } from "@/lib/db/queries/reports";
import { computeDueAt, formatJakartaDateTime, recipientFor } from "@/lib/domain/escalation";
import { getEnv } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const emergencySchema = z.object({
  zoneSlug: z.string().min(1, "Pilih zona kejadian"),
  reporterName: z.string().trim().min(2, "Nama pelapor wajib diisi").max(80),
  victimCondition: z.string().trim().min(3, "Isi kondisi korban").max(500),
  summary: z.string().trim().min(5, "Isi ringkasan kejadian").max(2000),
  occurredAt: z.number().int().positive().optional(),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`emergency:draft:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak permintaan. Hubungi jalur telepon darurat langsung." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = emergencySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data darurat belum lengkap." },
      { status: 400 }
    );
  }

  ensureMigrated();
  const db = getDb();
  const env = getEnv();
  const session = await getCurrentSession();
  const input = parsed.data;

  const zone = db.select().from(zones).where(eq(zones.slug, input.zoneSlug)).get();
  if (!zone) {
    return NextResponse.json({ error: "Zona bengkel tidak valid." }, { status: 400 });
  }

  const now = Date.now();
  const occurredAt =
    input.occurredAt && input.occurredAt <= now ? input.occurredAt : now;
  const dueAt = computeDueAt("kecelakaan_berat_fatal", occurredAt);
  const recipient = recipientFor("kecelakaan_berat_fatal");
  const reportId = ulid();
  const code = generateNextReportCode();

  db.insert(reports)
    .values({
      id: reportId,
      code,
      title: `DARURAT: ${input.summary.slice(0, 70)}`,
      category: "kecelakaan_kerja",
      escalationLevel: "kecelakaan_berat_fatal",
      hazardType: (zone.riskTypes[0] as "alat_angkat" | "lantai_licin" | "bahan_b3" | "percikan_api") ?? "lainnya",
      zoneId: zone.id,
      reporterName: input.reporterName,
      reporterRef: "Jalur Darurat",
      reporterUserId: session?.userId ?? null,
      occurredAt,
      reportedAt: now,
      chronology: input.summary,
      chronologyNeutralized: null,
      hasVictim: true,
      injuryDescription: input.victimCondition,
      ppeNotes: null,
      status: "dilaporkan",
      dueAt,
      recipientRole: recipient.role,
      escalatedAt: null,
      disnakerReportedAt: null,
      closedAt: null,
      closeReason: null,
      source: "form",
    })
    .run();

  db.insert(reportEvents)
    .values({
      id: ulid(),
      reportId,
      type: "emergency_triggered",
      actor: input.reporterName,
      payload: {
        zoneSlug: zone.slug,
        victimCondition: input.victimCondition,
        note: "Mode darurat diaktifkan & draf Disnaker disiapkan (belum terkirim otomatis).",
      },
      createdAt: now,
    })
    .run();

  const occurredAtText = `${formatJakartaDateTime(occurredAt)} WIB`;
  const aiDraft = await runDisnakerDraftAi({
    workshopName: env.WORKSHOP_NAME,
    zoneName: zone.name,
    occurredAtText,
    summary: input.summary,
    victimCondition: input.victimCondition,
  });

  const fallbackDraft = {
    ringkasan_resmi: [
      `DRAF LAPORAN KECELAKAAN KERJA (PERMENAKER NO. 03/MEN/1998 — BATAS < 2 × 24 JAM)`,
      `Unit Usaha: ${env.WORKSHOP_NAME}`,
      `Kode Internal: ${code}`,
      `Lokasi Kejadian: ${zone.name}`,
      `Waktu Kejadian: ${occurredAtText}`,
      `Kondisi Korban: ${input.victimCondition}`,
      `Kronologi Singkat: ${input.summary}`,
      `Tindakan Darurat Awal: Lokasi telah diamankan dan penanganan awal P3K/rujukan sedang berjalan.`,
      `Catatan: Draf ini disiapkan oleh sistem Hazmap dan WAJIB ditinjau serta dikirim manual oleh pimpinan/petugas K3 ke Disnaker.`,
    ].join("\n"),
    naskah_telepon: `Halo, kami dari ${env.WORKSHOP_NAME} melaporkan kejadian darurat K3 (kode ${code}) di area ${zone.name} pada ${occurredAtText}. Kondisi korban: ${input.victimCondition}. Kronologi singkat: ${input.summary}. Lokasi sudah diamankan dan kami sedang menindaklanjuti penanganan medis serta laporan resmi tertulis (< 2 x 24 jam).`,
    poin_tindakan_segera: [
      "Pastikan korban mendapat pertolongan medis/P3K segera.",
      "Isolasi area dan matikan sumber energi/peralatan terkait.",
      "Hubungi Kepala Bengkel & Pimpinan untuk koordinasi pelaporan resmi ke Disnaker (< 2 × 24 jam).",
    ],
  };

  return NextResponse.json(
    {
      ok: true,
      reportId,
      code,
      dueAt,
      occurredAt,
      usedAi: aiDraft.ok,
      draft: aiDraft.ok ? aiDraft.data : fallbackDraft,
    },
    { status: 201 }
  );
}
