import fs from "fs";
import { and, eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { ulid } from "ulid";
import { z } from "zod";
import { getCurrentSession, requireApiSession } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { attachments, inspections, reportEvents, reports, zones } from "@/lib/db/schema";
import {
  generateNextReportCode,
  getWorkdaySettingsFromDb,
  listReportsWithMeta,
} from "@/lib/db/queries/reports";
import {
  ESCALATION_LEVELS,
  HAZARD_TYPES,
  REPORT_CATEGORIES,
  REPORT_SOURCES,
} from "@/lib/domain/constants";
import {
  computeDueAt,
  formatJakartaDateTime,
  recipientFor,
  requiresPhoto,
} from "@/lib/domain/escalation";
import {
  canExportReporterCsv,
  generatePublicCode,
  mapUserRoleToReporterRole,
} from "@/lib/domain/reporter";
import { computeCredibilityScore } from "@/lib/domain/credibility";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { MAX_FILES_PER_REPORT, processAndSaveImage } from "@/lib/uploads";

const booleanInput = z
  .union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")])
  .default(false);

const createReportSchema = z.object({
  title: z.string().trim().min(3, "Judul minimal 3 karakter").max(120),
  category: z.enum(REPORT_CATEGORIES),
  escalationLevel: z.enum(ESCALATION_LEVELS),
  hazardType: z.enum([...HAZARD_TYPES, "lainnya"]),
  zoneSlug: z.string().trim().min(1, "Zona bengkel wajib dipilih"),
  reporterName: z.string().trim().min(2, "Nama pelapor wajib diisi").max(80),
  reporterRef: z.string().trim().max(80).optional().nullable(),
  occurredAt: z.coerce.number().int().positive().optional(),
  chronology: z.string().trim().min(5, "Kronologi minimal 5 karakter").max(5000),
  chronologyNeutralized: z.string().trim().max(5000).optional().nullable(),
  hasVictim: booleanInput,
  injuryDescription: z.string().trim().max(1000).optional().nullable(),
  ppeNotes: z.string().trim().max(500).optional().nullable(),
  source: z.enum(REPORT_SOURCES).default("form"),
  inspectionWeek: z.string().trim().max(20).optional().nullable(),
});

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  await connection();
  const auth = await requireApiSession();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format");

  const data = listReportsWithMeta(
    {
      zone: searchParams.get("zone") ?? "all",
      category: searchParams.get("category") ?? "all",
      level: searchParams.get("level") ?? "all",
      status: searchParams.get("status") ?? "all",
      sla: searchParams.get("sla") ?? "all",
      verification: searchParams.get("verification") ?? "all",
      reviewOnly: searchParams.get("reviewOnly") === "true",
      q: searchParams.get("q") ?? "",
    },
    auth.session.role
  );

  if (format === "csv") {
    const includeReporter = canExportReporterCsv(auth.session.role);
    const headerCols = [
      "Kode",
      "Judul",
      "Zona",
      "Kategori",
      "Tingkat Eskalasi",
      "Jenis Bahaya",
      ...(includeReporter ? ["Pelapor"] : []),
      "Waktu Lapor (WIB)",
      "Batas SLA (WIB)",
      "Status",
      "Verifikasi",
      "Kondisi SLA",
      "Sumber",
    ];

    const lines = data.items.map((item) =>
      [
        item.code,
        item.title,
        item.zoneName,
        item.category,
        item.escalationLevel,
        item.hazardType,
        ...(includeReporter ? [item.reporterName] : []),
        formatJakartaDateTime(item.reportedAt),
        formatJakartaDateTime(item.dueAt),
        item.status,
        item.verificationStatus,
        item.slaState,
        item.source,
      ]
        .map((c) => escapeCsvCell(String(c)))
        .join(",")
    );

    const csv = [headerCols.join(","), ...lines].join("\n");
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="buku-log-k3-hazmap.csv"',
      },
    });
  }

  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`reports:create:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak kiriman laporan. Silakan tunggu sebentar." },
      { status: 429 }
    );
  }

  ensureMigrated();
  const db = getDb();
  const session = await getCurrentSession();

  const contentType = request.headers.get("content-type") ?? "";
  let rawFields: Record<string, unknown> = {};
  let photoFiles: File[] = [];

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    rawFields = {
      title: formData.get("title"),
      category: formData.get("category"),
      escalationLevel: formData.get("escalationLevel"),
      hazardType: formData.get("hazardType"),
      zoneSlug: formData.get("zoneSlug"),
      reporterName: formData.get("reporterName"),
      reporterRef: formData.get("reporterRef"),
      occurredAt: formData.get("occurredAt") || undefined,
      chronology: formData.get("chronology"),
      chronologyNeutralized: formData.get("chronologyNeutralized"),
      hasVictim: formData.get("hasVictim") === "true",
      injuryDescription: formData.get("injuryDescription"),
      ppeNotes: formData.get("ppeNotes"),
      source: formData.get("source") || "form",
      inspectionWeek: formData.get("inspectionWeek"),
    };
    photoFiles = formData
      .getAll("photos")
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);
  } else {
    try {
      rawFields = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Payload laporan tidak valid." }, { status: 400 });
    }
  }

  if (photoFiles.length > MAX_FILES_PER_REPORT) {
    return NextResponse.json(
      { error: `Maksimal ${MAX_FILES_PER_REPORT} foto per laporan.` },
      { status: 400 }
    );
  }

  const parsed = createReportSchema.safeParse(rawFields);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Mohon lengkapi kolom laporan yang wajib diisi.",
        issues: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const input = parsed.data;
  if (requiresPhoto(input.escalationLevel) && photoFiles.length === 0) {
    return NextResponse.json(
      {
        error:
          "Kerusakan Alat Berat wajib melampirkan minimal 1 foto bukti kondisi alat (Formulir & Foto).",
      },
      { status: 400 }
    );
  }

  const zone = db.select().from(zones).where(eq(zones.slug, input.zoneSlug)).get();
  if (!zone) {
    return NextResponse.json({ error: "Zona bengkel tidak ditemukan." }, { status: 400 });
  }

  // Process uploaded images before inserting report
  const savedAttachments = [];
  for (const file of photoFiles) {
    try {
      const processed = await processAndSaveImage(file);
      savedAttachments.push(processed);
    } catch (err) {
      for (const prev of savedAttachments) {
        fs.promises.unlink(prev.absolutePath).catch(() => {});
      }
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Gagal memproses foto." },
        { status: 400 }
      );
    }
  }

  const now = Date.now();
  const reportedAt = now;
  const occurredAt = input.occurredAt && input.occurredAt <= now ? input.occurredAt : now;
  const workdaySettings = getWorkdaySettingsFromDb();
  const dueAt = computeDueAt(input.escalationLevel, reportedAt, workdaySettings);
  const recipient = recipientFor(input.escalationLevel);
  const reportId = ulid();
  const code = generateNextReportCode();
  const publicCode = generatePublicCode(11);
  const qrOrigin = input.source === "qr";
  const credibility = computeCredibilityScore({
    qrOrigin,
    hasAudio: false,
    hasSpeech: false,
    durationSec: null,
    hasPhoto: savedAttachments.length > 0,
    corroboratingReportsCount: 0,
  });

  db.insert(reports)
    .values({
      id: reportId,
      code,
      publicCode,
      title: input.title,
      category: input.category,
      escalationLevel: input.escalationLevel,
      hazardType: input.hazardType,
      zoneId: zone.id,
      reporterName: session ? session.name : input.reporterName,
      reporterRef: input.reporterRef || null,
      reporterUserId: session?.userId ?? null,
      reporterRole: session ? mapUserRoleToReporterRole(session.role) : "teknisi",
      reporterContact: null,
      reporterIdentityConfirmed: Boolean(session),
      qrOrigin,
      occurredAt,
      reportedAt,
      chronology: input.chronology,
      chronologyNeutralized: input.chronologyNeutralized || null,
      hasVictim: input.hasVictim,
      injuryDescription: input.injuryDescription || null,
      ppeNotes: input.ppeNotes || null,
      status: "dilaporkan",
      dueAt,
      recipientRole: recipient.role,
      escalatedAt: null,
      disnakerReportedAt: null,
      closedAt: null,
      closeReason: null,
      credibilityScore: credibility.score,
      credibilityFactors: credibility.factors,
      verificationStatus: "belum_diverifikasi",
      source: input.source,
    })
    .run();

  db.insert(reportEvents)
    .values({
      id: ulid(),
      reportId,
      type: "created",
      actor: input.reporterName,
      payload: {
        source: input.source,
        escalationLevel: input.escalationLevel,
        zoneSlug: zone.slug,
      },
      createdAt: reportedAt,
    })
    .run();

  for (const att of savedAttachments) {
    const attId = ulid();
    db.insert(attachments)
      .values({
        id: attId,
        reportId,
        path: att.fileName,
        mime: att.mime,
        size: att.size,
        width: att.width,
        height: att.height,
        aiDescription: null,
        createdAt: reportedAt,
      })
      .run();

    db.insert(reportEvents)
      .values({
        id: ulid(),
        reportId,
        type: "attachment_added",
        actor: input.reporterName,
        payload: { attachmentId: attId, width: att.width, height: att.height },
        createdAt: reportedAt,
      })
      .run();
  }

  if (input.inspectionWeek && session) {
    const existingIns = db
      .select()
      .from(inspections)
      .where(
        and(
          eq(inspections.zoneId, zone.id),
          eq(inspections.weekKey, input.inspectionWeek)
        )
      )
      .get();

    if (existingIns) {
      db.update(inspections)
        .set({
          result: "temuan",
          linkedReportId: reportId,
          inspectedAt: reportedAt,
          notes: input.title,
        })
        .where(eq(inspections.id, existingIns.id))
        .run();
    } else {
      db.insert(inspections)
        .values({
          id: ulid(),
          weekKey: input.inspectionWeek,
          zoneId: zone.id,
          inspectorUserId: session?.userId ?? null,
          inspectedAt: reportedAt,
          result: "temuan",
          notes: input.title,
          linkedReportId: reportId,
        })
        .run();
    }
  }

  return NextResponse.json(
    {
      ok: true,
      report: {
        id: reportId,
        code,
        title: input.title,
        zoneName: zone.name,
        zoneSlug: zone.slug,
        escalationLevel: input.escalationLevel,
        recipientRole: recipient.role,
        recipientLabel: recipient.label,
        dueAt,
        reportedAt,
        attachmentsCount: savedAttachments.length,
      },
    },
    { status: 201 }
  );
}
