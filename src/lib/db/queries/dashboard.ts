import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { actions, inspections, reports, settings, zones } from "@/lib/db/schema";
import { getWorkshopMapData, type OverdueAlertItem } from "@/lib/db/queries/map";
import type { WeeklySummaryResult } from "@/lib/ai/schemas";
import { getIsoWeekKey } from "@/lib/domain/escalation";
import { computeKpiSummary, type KpiSummaryResult } from "@/lib/domain/kpi";
import { isAiTextConfigured } from "@/lib/env";

export interface WeeklyCategoryPoint {
  week: string;
  kondisi_tidak_aman: number;
  tindakan_tidak_aman: number;
  hampir_celaka: number;
  kecelakaan_kerja: number;
}

export interface ZoneCountPoint {
  zone: string;
  total: number;
  open: number;
}

export interface DashboardPayload {
  kpi: KpiSummaryResult;
  weeklyCategories: WeeklyCategoryPoint[];
  zoneCounts: ZoneCountPoint[];
  overdueAlerts: OverdueAlertItem[];
  cachedWeeklySummary: WeeklySummaryResult | null;
  aiEnabled: boolean;
}

export function getDashboardData(): DashboardPayload {
  ensureMigrated();
  const now = Date.now();
  const mapData = getWorkshopMapData({ range: "all", hazard: "all", status: "all" });

  const db = getDb();
  const allZones = db.select().from(zones).all().sort((a, b) => a.sortOrder - b.sortOrder);
  const allReports = db.select().from(reports).all();
  const allActions = db.select().from(actions).all();
  const allInspections = db.select().from(inspections).all();

  const kpi = computeKpiSummary({
    reports: allReports,
    actions: allActions,
    inspections: allInspections,
    totalZones: allZones.length,
    now,
  });

  // Last 5 ISO weeks breakdown
  const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
  const weekBuckets = new Map<string, WeeklyCategoryPoint>();
  const orderedWeeks: string[] = [];
  for (let i = 4; i >= 0; i--) {
    const wk = getIsoWeekKey(now - i * WEEK_MS);
    orderedWeeks.push(wk);
    weekBuckets.set(wk, {
      week: wk,
      kondisi_tidak_aman: 0,
      tindakan_tidak_aman: 0,
      hampir_celaka: 0,
      kecelakaan_kerja: 0,
    });
  }

  for (const r of allReports) {
    const wk = getIsoWeekKey(r.reportedAt);
    const bucket = weekBuckets.get(wk);
    if (bucket) {
      bucket[r.category] += 1;
    }
  }

  const weeklyCategories = orderedWeeks.map((wk) => weekBuckets.get(wk)!);

  const zoneCounts: ZoneCountPoint[] = allZones.map((z) => {
    const zReports = allReports.filter((r) => r.zoneId === z.id);
    return {
      zone: z.name.replace("Hidrolik ", "").replace(" & Emisi", "").replace(" & Oli Bekas", ""),
      total: zReports.length,
      open: zReports.filter((r) => r.status !== "selesai").length,
    };
  });

  const cacheKey = `ai_weekly_summary_${kpi.currentWeekKey}`;
  const cachedRow = db.select().from(settings).where(eq(settings.key, cacheKey)).get();
  let cachedWeeklySummary: WeeklySummaryResult | null = null;
  if (cachedRow) {
    try {
      cachedWeeklySummary = JSON.parse(cachedRow.value) as WeeklySummaryResult;
    } catch {
      cachedWeeklySummary = null;
    }
  }

  return {
    kpi,
    weeklyCategories,
    zoneCounts,
    overdueAlerts: mapData.overdueAlerts,
    cachedWeeklySummary,
    aiEnabled: isAiTextConfigured(),
  };
}

export interface ZoneInspectionRow {
  zoneId: string;
  zoneSlug: string;
  zoneName: string;
  riskTypes: string[];
  currentInspection: {
    id: string;
    result: "aman" | "temuan";
    notes: string;
    inspectedAt: number;
    linkedReportId: string | null;
  } | null;
  recentWeeks: Array<{ weekKey: string; result: "aman" | "temuan" | null }>;
}

export function getWeeklyInspectionData() {
  ensureMigrated();
  const now = Date.now();
  const db = getDb();
  const allZones = db.select().from(zones).all().sort((a, b) => a.sortOrder - b.sortOrder);
  const allInspections = db.select().from(inspections).all();
  const allReports = db.select().from(reports).all();
  const allActions = db.select().from(actions).all();

  const kpi = computeKpiSummary({
    reports: allReports,
    actions: allActions,
    inspections: allInspections,
    totalZones: allZones.length,
    now,
  });

  const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
  const weekKeys = [3, 2, 1, 0].map((w) => getIsoWeekKey(now - w * WEEK_MS));
  const currentWeekKey = weekKeys[3]!;

  const rows: ZoneInspectionRow[] = allZones.map((z) => {
    const zIns = allInspections.filter((i) => i.zoneId === z.id);
    const byWeek = new Map(zIns.map((i) => [i.weekKey, i]));
    const curr = byWeek.get(currentWeekKey);

    return {
      zoneId: z.id,
      zoneSlug: z.slug,
      zoneName: z.name,
      riskTypes: z.riskTypes,
      currentInspection: curr
        ? {
            id: curr.id,
            result: curr.result,
            notes: curr.notes,
            inspectedAt: curr.inspectedAt,
            linkedReportId: curr.linkedReportId,
          }
        : null,
      recentWeeks: weekKeys.map((wk) => ({
        weekKey: wk,
        result: byWeek.get(wk)?.result ?? null,
      })),
    };
  });

  return {
    currentWeekKey,
    weekKeys,
    streak: kpi.inspectionStreak,
    inspectedCount: kpi.inspectedZonesThisWeek,
    totalZones: allZones.length,
    rows,
  };
}
