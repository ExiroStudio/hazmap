import type {
  EscalationLevel,
  ReportStatus,
  VerificationStatus,
} from "@/lib/domain/constants";
import { getSlaState, type SlaState } from "@/lib/domain/escalation";

export type HeatTier = "aman" | "rendah" | "waspada" | "kritis";

export interface HeatmapReportInput {
  id: string;
  code: string;
  title: string;
  escalationLevel: EscalationLevel;
  hazardType: string;
  status: ReportStatus;
  reportedAt: number;
  dueAt: number;
  disnakerReportedAt?: number | null;
  verificationStatus?: VerificationStatus;
}

export interface ZoneHeatSummary {
  score: number;
  tier: HeatTier;
  tierLabel: string;
  openCount: number;
  overdueCount: number;
  dueSoonCount: number;
  hasFatalOpen: boolean;
}

const LEVEL_WEIGHTS: Record<EscalationLevel, number> = {
  bahaya_hampir_celaka: 2,
  cedera_ringan_p3k: 4,
  kerusakan_alat_berat: 5,
  kecelakaan_berat_fatal: 8,
};

export const VERIFICATION_HEAT_WEIGHTS: Record<VerificationStatus, number> = {
  terverifikasi: 1,
  belum_diverifikasi: 0.6,
  perlu_info: 0.6,
  tidak_terbukti: 0,
};

export function computeZoneHeat(
  zoneReports: HeatmapReportInput[],
  now: number = Date.now()
): ZoneHeatSummary {
  let rawScore = 0;
  let openCount = 0;
  let overdueCount = 0;
  let dueSoonCount = 0;
  let hasFatalOpen = false;

  for (const r of zoneReports) {
    if (r.status === "selesai") continue;
    const vStatus: VerificationStatus = r.verificationStatus ?? "belum_diverifikasi";
    const weight = VERIFICATION_HEAT_WEIGHTS[vStatus] ?? 0.6;
    if (weight <= 0) continue; // tidak_terbukti excluded from zone heatmap

    openCount += 1;
    let itemScore = LEVEL_WEIGHTS[r.escalationLevel] ?? 2;

    if (r.escalationLevel === "kecelakaan_berat_fatal") {
      hasFatalOpen = true;
    }

    const sla: SlaState = getSlaState(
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
      overdueCount += 1;
      itemScore += 3;
    } else if (sla === "due_soon") {
      dueSoonCount += 1;
      itemScore += 1;
    }

    rawScore += itemScore * weight;
  }

  const score = Math.round(rawScore);

  let tier: HeatTier = "aman";
  let tierLabel = "Aman";

  if (hasFatalOpen || overdueCount > 0 || score >= 8) {
    tier = "kritis";
    tierLabel = "Prioritas Kritis";
  } else if (score >= 4) {
    tier = "waspada";
    tierLabel = "Waspada";
  } else if (score >= 1) {
    tier = "rendah";
    tierLabel = "Pantau";
  }

  return {
    score,
    tier,
    tierLabel,
    openCount,
    overdueCount,
    dueSoonCount,
    hasFatalOpen,
  };
}
