import { and, desc, eq, ne } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import {
  actions,
  attachments,
  investigations,
  reportEvents,
  reports,
  settings,
  users,
  zones,
} from "@/lib/db/schema";
import { escalateOverdueReports } from "@/lib/db/queries/map";
import type {
  AiReportStatus,
  EscalationLevel,
  ReportStatus,
  UserRole,
  VerificationStatus,
} from "@/lib/domain/constants";
import { getSlaState, type SlaState, type WorkdaySettings } from "@/lib/domain/escalation";
import {
  canViewReporterIdentity,
  redactReportReporterFields,
} from "@/lib/domain/reporter";
import { getEnv } from "@/lib/env";

export function getWorkdaySettingsFromDb(): WorkdaySettings {
  ensureMigrated();
  const db = getDb();
  const env = getEnv();
  const rows = db.select().from(settings).all();
  const map = new Map(rows.map((r) => [r.key, r.value]));

  const workdayEnd = map.get("workday_end") ?? env.WORKDAY_END;
  const workdaysRaw = map.get("workdays");
  const workdays = workdaysRaw
    ? workdaysRaw
        .split(",")
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    : env.WORKDAYS;

  return { workdayEnd, workdays };
}

export function getEmergencyContactsFromDb(): {
  p3kPhone: string;
  leaderPhone: string;
  disnakerPhone: string;
} {
  ensureMigrated();
  const db = getDb();
  const env = getEnv();
  const rows = db.select().from(settings).all();
  const map = new Map(rows.map((r) => [r.key, r.value]));

  return {
    p3kPhone: map.get("emergency_p3k_phone") ?? env.EMERGENCY_P3K_PHONE,
    leaderPhone: map.get("emergency_leader_phone") ?? env.EMERGENCY_LEADER_PHONE,
    disnakerPhone: map.get("emergency_disnaker_phone") ?? env.EMERGENCY_DISNAKER_PHONE,
  };
}

export function generateNextReportCode(): string {
  ensureMigrated();
  const db = getDb();
  const year = new Date().getFullYear();
  const prefix = `HZ-${year}-`;
  const allCodes = db.select({ code: reports.code }).from(reports).all();
  let maxNum = 0;
  for (const row of allCodes) {
    if (row.code.startsWith(prefix)) {
      const n = Number(row.code.slice(prefix.length));
      if (Number.isInteger(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(4, "0")}`;
}

export interface ReportListFilters {
  zone?: string;
  category?: string;
  level?: string;
  status?: string;
  sla?: string;
  verification?: string;
  reviewOnly?: boolean;
  q?: string;
}

export interface ReportListItem {
  id: string;
  code: string;
  publicCode: string | null;
  title: string;
  category: string;
  escalationLevel: EscalationLevel;
  hazardType: string;
  zoneId: string;
  zoneSlug: string;
  zoneName: string;
  reporterName: string;
  reporterRole: string | null;
  reporterContact: string | null;
  reporterIdentityConfirmed: boolean;
  occurredAt: number;
  reportedAt: number;
  status: ReportStatus;
  dueAt: number;
  slaState: SlaState;
  recipientRole: string;
  source: string;
  hasVictim: boolean;
  disnakerReportedAt: number | null;
  closedAt: number | null;
  aiStatus: AiReportStatus | null;
  needsManualReview: boolean;
  credibilityScore: number | null;
  verificationStatus: VerificationStatus;
  duplicateGroupId: string | null;
  qrOrigin: boolean;
}

export function listReportsWithMeta(
  filters: ReportListFilters = {},
  viewerRole?: UserRole | null
): {
  items: ReportListItem[];
  zones: Array<{ id: string; slug: string; name: string }>;
} {
  ensureMigrated();
  const now = Date.now();
  escalateOverdueReports(now);

  const db = getDb();
  const allZones = db.select().from(zones).all().sort((a, b) => a.sortOrder - b.sortOrder);
  const zoneMap = new Map(allZones.map((z) => [z.id, z]));
  const allReports = db.select().from(reports).orderBy(desc(reports.reportedAt)).all();

  const showIdentity = canViewReporterIdentity(viewerRole);
  const qLower = filters.q?.trim().toLowerCase() ?? "";

  const items: ReportListItem[] = [];
  for (const r of allReports) {
    const z = zoneMap.get(r.zoneId);
    const slaState = getSlaState(
      {
        escalationLevel: r.escalationLevel,
        reportedAt: r.reportedAt,
        dueAt: r.dueAt,
        status: r.status,
        disnakerReportedAt: r.disnakerReportedAt,
      },
      now
    );

    if (filters.zone && filters.zone !== "all" && z?.slug !== filters.zone) continue;
    if (filters.category && filters.category !== "all" && r.category !== filters.category)
      continue;
    if (filters.level && filters.level !== "all" && r.escalationLevel !== filters.level) continue;
    if (filters.status && filters.status !== "all" && r.status !== filters.status) continue;
    if (filters.sla && filters.sla !== "all" && slaState !== filters.sla) continue;
    if (
      filters.verification &&
      filters.verification !== "all" &&
      r.verificationStatus !== filters.verification
    ) {
      continue;
    }
    if (filters.reviewOnly && !r.needsManualReview) continue;

    if (qLower) {
      const searchableReporter = showIdentity ? r.reporterName : "";
      const hay =
        `${r.code} ${r.publicCode ?? ""} ${r.title} ${r.chronology} ${searchableReporter} ${z?.name ?? ""}`.toLowerCase();
      if (!hay.includes(qLower)) continue;
    }

    const baseItem: ReportListItem = {
      id: r.id,
      code: r.code,
      publicCode: r.publicCode,
      title: r.title,
      category: r.category,
      escalationLevel: r.escalationLevel,
      hazardType: r.hazardType,
      zoneId: r.zoneId,
      zoneSlug: z?.slug ?? "",
      zoneName: z?.name ?? "Zona Bengkel",
      reporterName: r.reporterName,
      reporterRole: r.reporterRole,
      reporterContact: r.reporterContact,
      reporterIdentityConfirmed: r.reporterIdentityConfirmed,
      occurredAt: r.occurredAt,
      reportedAt: r.reportedAt,
      status: r.status,
      dueAt: r.dueAt,
      slaState,
      recipientRole: r.recipientRole,
      source: r.source,
      hasVictim: r.hasVictim,
      disnakerReportedAt: r.disnakerReportedAt,
      closedAt: r.closedAt,
      aiStatus: r.aiStatus,
      needsManualReview: r.needsManualReview,
      credibilityScore: r.credibilityScore,
      verificationStatus: r.verificationStatus,
      duplicateGroupId: r.duplicateGroupId,
      qrOrigin: r.qrOrigin,
    };

    items.push(redactReportReporterFields(baseItem, viewerRole));
  }

  return {
    items,
    zones: allZones.map((z) => ({ id: z.id, slug: z.slug, name: z.name })),
  };
}

export function getReportDetailById(id: string, viewerRole?: UserRole | null) {
  ensureMigrated();
  const now = Date.now();
  escalateOverdueReports(now);

  const db = getDb();
  const rawReport = db.select().from(reports).where(eq(reports.id, id)).get();
  if (!rawReport) return null;

  const zone = db.select().from(zones).where(eq(zones.id, rawReport.zoneId)).get();
  const reportAttachments = db
    .select()
    .from(attachments)
    .where(eq(attachments.reportId, id))
    .all();
  const events = db
    .select()
    .from(reportEvents)
    .where(eq(reportEvents.reportId, id))
    .all()
    .sort((a, b) => a.createdAt - b.createdAt);
  const invList = db
    .select()
    .from(investigations)
    .where(eq(investigations.reportId, id))
    .all();
  const actionList = db
    .select()
    .from(actions)
    .where(eq(actions.reportId, id))
    .all()
    .sort((a, b) => a.createdAt - b.createdAt);

  const verifiedByUser = rawReport.verifiedByUserId
    ? db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, rawReport.verifiedByUserId))
        .get()
    : null;

  // Similar open reports in same zone & hazard within 72h (or linked duplicateGroupId)
  const window72h = 72 * 60 * 60 * 1000;
  const candidateSimilar = db
    .select()
    .from(reports)
    .where(and(eq(reports.zoneId, rawReport.zoneId), ne(reports.id, rawReport.id)))
    .orderBy(desc(reports.reportedAt))
    .all()
    .filter((other) => {
      if (rawReport.duplicateGroupId && other.duplicateGroupId === rawReport.duplicateGroupId) {
        return true;
      }
      return (
        other.hazardType === rawReport.hazardType &&
        Math.abs(other.reportedAt - rawReport.reportedAt) <= window72h
      );
    })
    .slice(0, 8)
    .map((s) =>
      redactReportReporterFields(
        {
          id: s.id,
          code: s.code,
          title: s.title,
          status: s.status,
          verificationStatus: s.verificationStatus,
          reportedAt: s.reportedAt,
          reporterName: s.reporterName,
        },
        viewerRole
      )
    );

  const slaState = getSlaState(
    {
      escalationLevel: rawReport.escalationLevel,
      reportedAt: rawReport.reportedAt,
      dueAt: rawReport.dueAt,
      status: rawReport.status,
      disnakerReportedAt: rawReport.disnakerReportedAt,
    },
    now
  );

  // Redact audio attachments for teknisi role (Section 4.7)
  const visibleAttachments = canViewReporterIdentity(viewerRole)
    ? reportAttachments
    : reportAttachments.filter((a) => a.kind !== "audio");

  return {
    report: redactReportReporterFields(rawReport, viewerRole),
    zone: zone ?? null,
    slaState,
    attachments: visibleAttachments,
    events,
    investigation: invList[0] ?? null,
    actions: actionList,
    verifiedByName: verifiedByUser?.name ?? null,
    similarReports: candidateSimilar,
  };
}
