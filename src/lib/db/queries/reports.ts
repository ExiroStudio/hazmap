import { desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import {
  actions,
  attachments,
  investigations,
  reportEvents,
  reports,
  settings,
  zones,
} from "@/lib/db/schema";
import { escalateOverdueReports } from "@/lib/db/queries/map";
import type { EscalationLevel, ReportStatus } from "@/lib/domain/constants";
import { getSlaState, type SlaState, type WorkdaySettings } from "@/lib/domain/escalation";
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
  q?: string;
}

export interface ReportListItem {
  id: string;
  code: string;
  title: string;
  category: string;
  escalationLevel: EscalationLevel;
  hazardType: string;
  zoneId: string;
  zoneSlug: string;
  zoneName: string;
  reporterName: string;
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
}

export function listReportsWithMeta(filters: ReportListFilters = {}): {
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
    if (qLower) {
      const hay =
        `${r.code} ${r.title} ${r.chronology} ${r.reporterName} ${z?.name ?? ""}`.toLowerCase();
      if (!hay.includes(qLower)) continue;
    }

    items.push({
      id: r.id,
      code: r.code,
      title: r.title,
      category: r.category,
      escalationLevel: r.escalationLevel,
      hazardType: r.hazardType,
      zoneId: r.zoneId,
      zoneSlug: z?.slug ?? "",
      zoneName: z?.name ?? "Zona Bengkel",
      reporterName: r.reporterName,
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
    });
  }

  return {
    items,
    zones: allZones.map((z) => ({ id: z.id, slug: z.slug, name: z.name })),
  };
}

export function getReportDetailById(id: string) {
  ensureMigrated();
  const now = Date.now();
  escalateOverdueReports(now);

  const db = getDb();
  const report = db.select().from(reports).where(eq(reports.id, id)).get();
  if (!report) return null;

  const zone = db.select().from(zones).where(eq(zones.id, report.zoneId)).get();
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

  const slaState = getSlaState(
    {
      escalationLevel: report.escalationLevel,
      reportedAt: report.reportedAt,
      dueAt: report.dueAt,
      status: report.status,
      disnakerReportedAt: report.disnakerReportedAt,
    },
    now
  );

  return {
    report,
    zone: zone ?? null,
    slaState,
    attachments: reportAttachments,
    events,
    investigation: invList[0] ?? null,
    actions: actionList,
  };
}
