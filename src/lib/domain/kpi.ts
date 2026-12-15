import type {
  ControlLevel,
  EscalationLevel,
  ReportCategory,
  ReportStatus,
  VerificationStatus,
} from "@/lib/domain/constants";
import { getIsoWeekKey, getSlaState } from "@/lib/domain/escalation";

export interface KpiReportInput {
  id: string;
  category: ReportCategory;
  escalationLevel: EscalationLevel;
  zoneId: string;
  status: ReportStatus;
  reportedAt: number;
  dueAt: number;
  closedAt: number | null;
  disnakerReportedAt: number | null;
  verificationStatus?: VerificationStatus;
}

export interface KpiActionInput {
  reportId: string;
  controlLevel: ControlLevel;
  status: "todo" | "doing" | "done";
}

export interface KpiInspectionInput {
  weekKey: string;
  zoneId: string;
  result: "aman" | "temuan";
}

export interface KpiSummaryResult {
  fatalCount: number;
  fatalOpenCount: number;
  fatalAchieved: boolean;
  totalReports: number;
  followedUpCount: number;
  followedUpPercent: number;
  followedUpAchieved: boolean;
  currentWeekKey: string;
  inspectedZonesThisWeek: number;
  totalZones: number;
  inspectionPercent: number;
  inspectionAchieved: boolean;
  inspectionStreak: number;
  avgCloseHours: number | null;
  slaCompliance: {
    onTrack: number;
    dueSoon: number;
    overdue: number;
    closedOnTime: number;
    closedLate: number;
  };
  hierarchyDistribution: Record<ControlLevel, number>;
  verification: {
    total: number;
    verified: number;
    unverified: number;
    needsInfo: number;
    disproven: number;
    verifiedPercent: number;
    disprovenPercent: number;
    awaitingVerificationOverdue: number;
    awaitingVerificationDueSoon: number;
  };
}

export function computeKpiSummary(params: {
  reports: KpiReportInput[];
  actions: KpiActionInput[];
  inspections: KpiInspectionInput[];
  totalZones: number;
  now?: number;
}): KpiSummaryResult {
  const now = params.now ?? Date.now();
  const currentWeekKey = getIsoWeekKey(now);

  const reportsWithAction = new Set(params.actions.map((a) => a.reportId));

  let fatalCount = 0;
  let fatalOpenCount = 0;
  let followedUpCount = 0;
  let closeDurationSumMs = 0;
  let closedCount = 0;

  let verified = 0;
  let unverified = 0;
  let needsInfo = 0;
  let disproven = 0;
  let awaitingVerificationOverdue = 0;
  let awaitingVerificationDueSoon = 0;

  const slaCompliance = {
    onTrack: 0,
    dueSoon: 0,
    overdue: 0,
    closedOnTime: 0,
    closedLate: 0,
  };

  for (const r of params.reports) {
    if (r.escalationLevel === "kecelakaan_berat_fatal") {
      fatalCount += 1;
      if (r.status !== "selesai") fatalOpenCount += 1;
    }

    if (
      r.status === "selesai" ||
      r.status === "tindak_lanjut" ||
      reportsWithAction.has(r.id)
    ) {
      followedUpCount += 1;
    }

    const verStatus: VerificationStatus = r.verificationStatus ?? "belum_diverifikasi";
    if (verStatus === "terverifikasi") verified += 1;
    else if (verStatus === "tidak_terbukti") disproven += 1;
    else if (verStatus === "perlu_info") needsInfo += 1;
    else unverified += 1;

    if (r.status === "selesai") {
      const endTs = r.closedAt ?? r.reportedAt;
      closeDurationSumMs += Math.max(0, endTs - r.reportedAt);
      closedCount += 1;
      if (endTs <= r.dueAt) {
        slaCompliance.closedOnTime += 1;
      } else {
        slaCompliance.closedLate += 1;
      }
    } else {
      const state = getSlaState(
        {
          escalationLevel: r.escalationLevel,
          reportedAt: r.reportedAt,
          dueAt: r.dueAt,
          status: r.status,
          disnakerReportedAt: r.disnakerReportedAt,
        },
        now
      );
      if (state === "on_track") slaCompliance.onTrack += 1;
      else if (state === "due_soon") slaCompliance.dueSoon += 1;
      else slaCompliance.overdue += 1;

      if (verStatus === "belum_diverifikasi" || verStatus === "perlu_info") {
        if (state === "overdue") awaitingVerificationOverdue += 1;
        else if (state === "due_soon") awaitingVerificationDueSoon += 1;
      }
    }
  }

  const totalReports = params.reports.length;
  const followedUpPercent =
    totalReports === 0 ? 100 : Math.round((followedUpCount / totalReports) * 100);
  const verifiedPercent =
    totalReports === 0 ? 0 : Math.round((verified / totalReports) * 100);
  const disprovenPercent =
    totalReports === 0 ? 0 : Math.round((disproven / totalReports) * 100);

  const zonesByWeek = new Map<string, Set<string>>();
  for (const ins of params.inspections) {
    if (!zonesByWeek.has(ins.weekKey)) {
      zonesByWeek.set(ins.weekKey, new Set());
    }
    zonesByWeek.get(ins.weekKey)!.add(ins.zoneId);
  }

  const inspectedZonesThisWeek = zonesByWeek.get(currentWeekKey)?.size ?? 0;
  const inspectionPercent =
    params.totalZones === 0
      ? 0
      : Math.min(100, Math.round((inspectedZonesThisWeek / params.totalZones) * 100));

  // Consecutive week streak counting backwards from current week (or previous week if current incomplete)
  let inspectionStreak = 0;
  const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
  const startOffset =
    params.totalZones > 0 && inspectedZonesThisWeek >= params.totalZones ? 0 : 1;

  for (let w = startOffset; w < 52; w++) {
    const wk = getIsoWeekKey(now - w * WEEK_MS);
    const count = zonesByWeek.get(wk)?.size ?? 0;
    if (params.totalZones > 0 && count >= params.totalZones) {
      inspectionStreak += 1;
    } else {
      break;
    }
  }

  const hierarchyDistribution: Record<ControlLevel, number> = {
    eliminasi: 0,
    rekayasa_teknis: 0,
    administratif_apd: 0,
  };
  for (const a of params.actions) {
    hierarchyDistribution[a.controlLevel] += 1;
  }

  const avgCloseHours =
    closedCount === 0
      ? null
      : Number((closeDurationSumMs / closedCount / (60 * 60 * 1000)).toFixed(1));

  return {
    fatalCount,
    fatalOpenCount,
    fatalAchieved: fatalCount === 0,
    totalReports,
    followedUpCount,
    followedUpPercent,
    followedUpAchieved: totalReports > 0 && followedUpCount === totalReports,
    currentWeekKey,
    inspectedZonesThisWeek,
    totalZones: params.totalZones,
    inspectionPercent,
    inspectionAchieved:
      params.totalZones > 0 && inspectedZonesThisWeek >= params.totalZones,
    inspectionStreak,
    avgCloseHours,
    slaCompliance,
    hierarchyDistribution,
    verification: {
      total: totalReports,
      verified,
      unverified,
      needsInfo,
      disproven,
      verifiedPercent,
      disprovenPercent,
      awaitingVerificationOverdue,
      awaitingVerificationDueSoon,
    },
  };
}
