import { desc, eq, isNull, and, ne } from "drizzle-orm";
import { ulid } from "ulid";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { inspections, reportEvents, reports, zones, type ZoneGeometry } from "@/lib/db/schema";
import { getIsoWeekKey, getSlaState, type SlaState } from "@/lib/domain/escalation";
import { computeZoneHeat, type HeatTier } from "@/lib/domain/heatmap";
import type {
  EscalationLevel,
  ReportStatus,
  UserRole,
  VerificationStatus,
} from "@/lib/domain/constants";
import { canViewReporterIdentity } from "@/lib/domain/reporter";

export interface MapFilters {
  range?: "today" | "7d" | "30d" | "all";
  hazard?: string;
  status?: string;
}

export interface MapReportItem {
  id: string;
  code: string;
  title: string;
  category: string;
  escalationLevel: EscalationLevel;
  hazardType: string;
  status: ReportStatus;
  reportedAt: number;
  dueAt: number;
  slaState: SlaState;
  reporterName: string;
  disnakerReportedAt: number | null;
  verificationStatus: VerificationStatus;
  credibilityScore: number | null;
  needsManualReview: boolean;
}

export interface MapZoneItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  riskTypes: string[];
  geometry: ZoneGeometry;
  sortOrder: number;
  heat: {
    score: number;
    tier: HeatTier;
    tierLabel: string;
    openCount: number;
    overdueCount: number;
    dueSoonCount: number;
    hasFatalOpen: boolean;
  };
  inspectionStatus: "aman" | "temuan" | "belum";
  latestReportedAt: number | null;
  reports: MapReportItem[];
}

export interface OverdueAlertItem {
  id: string;
  code: string;
  title: string;
  zoneName: string;
  zoneSlug: string;
  escalationLevel: EscalationLevel;
  dueAt: number;
}

export interface WorkshopMapPayload {
  serverTime: number;
  weekKey: string;
  zones: MapZoneItem[];
  overdueAlerts: OverdueAlertItem[];
  totals: {
    openReports: number;
    overdueReports: number;
    hotZones: number;
  };
}

/**
 * Idempotently marks open overdue reports as escalated and appends an `escalated` timeline event.
 */
export function escalateOverdueReports(now: number = Date.now()): number {
  ensureMigrated();
  const db = getDb();

  const candidates = db
    .select()
    .from(reports)
    .where(and(ne(reports.status, "selesai"), isNull(reports.escalatedAt)))
    .all();

  let count = 0;
  for (const r of candidates) {
    if (now > r.dueAt) {
      db.update(reports)
        .set({ escalatedAt: now })
        .where(and(eq(reports.id, r.id), isNull(reports.escalatedAt)))
        .run();

      db.insert(reportEvents)
        .values({
          id: ulid(),
          reportId: r.id,
          type: "escalated",
          actor: "Sistem SLA Hazmap",
          payload: {
            dueAt: r.dueAt,
            detectedAt: now,
            escalationLevel: r.escalationLevel,
          },
          createdAt: now,
        })
        .run();
      count += 1;
    }
  }
  return count;
}

export function getWorkshopMapData(
  filters: MapFilters = {},
  viewerRole?: UserRole | null
): WorkshopMapPayload {
  ensureMigrated();
  const now = Date.now();
  escalateOverdueReports(now);

  const db = getDb();
  const allZones = db.select().from(zones).all().sort((a, b) => a.sortOrder - b.sortOrder);
  const allReports = db.select().from(reports).orderBy(desc(reports.reportedAt)).all();
  const weekKey = getIsoWeekKey(now);
  const weekInspections = db
    .select()
    .from(inspections)
    .where(eq(inspections.weekKey, weekKey))
    .all();

  const inspectionByZone = new Map<string, "aman" | "temuan">();
  for (const ins of weekInspections) {
    inspectionByZone.set(ins.zoneId, ins.result);
  }

  let cutoff = 0;
  if (filters.range === "today") {
    const wibOffset = 7 * 60 * 60 * 1000;
    const wib = new Date(now + wibOffset);
    cutoff =
      Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate(), 0, 0, 0, 0) -
      wibOffset;
  } else if (filters.range === "7d") {
    cutoff = now - 7 * 24 * 60 * 60 * 1000;
  } else if (filters.range === "30d") {
    cutoff = now - 30 * 24 * 60 * 60 * 1000;
  }

  const filteredReports = allReports.filter((r) => {
    if (cutoff > 0 && r.reportedAt < cutoff) return false;
    if (filters.hazard && filters.hazard !== "all" && r.hazardType !== filters.hazard) {
      return false;
    }
    if (filters.status && filters.status !== "all") {
      if (filters.status === "open") {
        if (r.status === "selesai") return false;
      } else if (r.status !== filters.status) {
        return false;
      }
    }
    return true;
  });

  const zoneById = new Map(allZones.map((z) => [z.id, z]));
  const overdueAlerts: OverdueAlertItem[] = [];
  let totalOpen = 0;
  let totalOverdue = 0;

  for (const r of allReports) {
    if (r.status !== "selesai") {
      totalOpen += 1;
      const sla = getSlaState(
        {
          escalationLevel: r.escalationLevel,
          reportedAt: r.reportedAt,
          dueAt: r.dueAt,
          status: r.status,
          disnakerReportedAt: r.disnakerReportedAt,
        },
        now
      );
      if (sla === "overdue") {
        totalOverdue += 1;
        const z = zoneById.get(r.zoneId);
        overdueAlerts.push({
          id: r.id,
          code: r.code,
          title: r.title,
          zoneName: z?.name ?? "Zona Bengkel",
          zoneSlug: z?.slug ?? "",
          escalationLevel: r.escalationLevel,
          dueAt: r.dueAt,
        });
      }
    }
  }

  const showIdentity = canViewReporterIdentity(viewerRole);

  const mappedZones: MapZoneItem[] = allZones.map((z) => {
    const zReports = filteredReports.filter((r) => r.zoneId === z.id);
    const heat = computeZoneHeat(zReports, now);
    const items: MapReportItem[] = zReports.map((r) => ({
      id: r.id,
      code: r.code,
      title: r.title,
      category: r.category,
      escalationLevel: r.escalationLevel,
      hazardType: r.hazardType,
      status: r.status,
      reportedAt: r.reportedAt,
      dueAt: r.dueAt,
      slaState: getSlaState(
        {
          escalationLevel: r.escalationLevel,
          reportedAt: r.reportedAt,
          dueAt: r.dueAt,
          status: r.status,
          disnakerReportedAt: r.disnakerReportedAt,
        },
        now
      ),
      reporterName: showIdentity ? r.reporterName : "Pelapor Terlindungi",
      disnakerReportedAt: r.disnakerReportedAt,
      verificationStatus: r.verificationStatus,
      credibilityScore: r.credibilityScore,
      needsManualReview: r.needsManualReview,
    }));

    return {
      id: z.id,
      slug: z.slug,
      name: z.name,
      description: z.description,
      riskTypes: z.riskTypes,
      geometry: z.geometry,
      sortOrder: z.sortOrder,
      heat,
      inspectionStatus: inspectionByZone.get(z.id) ?? "belum",
      latestReportedAt: items[0]?.reportedAt ?? null,
      reports: items,
    };
  });

  const hotZones = mappedZones.filter(
    (z) => z.heat.tier === "kritis" || z.heat.tier === "waspada"
  ).length;

  return {
    serverTime: now,
    weekKey,
    zones: mappedZones,
    overdueAlerts,
    totals: {
      openReports: totalOpen,
      overdueReports: totalOverdue,
      hotZones,
    },
  };
}
