import type { CredibilityFactorItem } from "@/lib/db/schema";
import type { EscalationLevel } from "@/lib/domain/constants";
import { ESCALATION_MATRIX } from "@/lib/domain/escalation";
import { normalizeReporterNameForMatch } from "@/lib/domain/reporter";

export const CREDIBILITY_WEIGHTS = {
  qrOrigin: 25,
  clearSpeech: 15,
  hasPhoto: 20,
  corroborationPerReport: 10,
  corroborationMax: 20,
  specificDetailsMax: 10,
  qrZoneConsistent: 5,
  prankOrIrrelevantPenalty: -50,
  shortOrSilentPenalty: -20,
} as const;

export type CredibilityBand = "rendah" | "sedang" | "tinggi";

export const CREDIBILITY_BAND_LABELS: Record<CredibilityBand, string> = {
  rendah: "Rendah",
  sedang: "Sedang",
  tinggi: "Tinggi",
};

export const CREDIBILITY_DISCLAIMER =
  "Skor ini alat bantu menentukan prioritas verifikasi, bukan penentu benar atau salah.";

export interface CredibilityInput {
  qrOrigin: boolean;
  hasAudio: boolean;
  hasSpeech: boolean;
  durationSec: number | null;
  hasPhoto: boolean;
  corroboratingReportsCount: number;
  specificDetails?: {
    lokasi_spesifik?: boolean;
    objek_atau_alat_disebut?: boolean;
    waktu_disebut?: boolean;
    dampak_disebut?: boolean;
  } | null;
  spokenZoneMatchesQr?: boolean;
  indikasiIseng?: boolean;
  relevanK3?: boolean;
}

export interface CredibilityResult {
  score: number;
  band: CredibilityBand;
  bandLabel: string;
  factors: CredibilityFactorItem[];
  disclaimer: string;
}

export function getCredibilityBand(score: number): CredibilityBand {
  if (score >= 70) return "tinggi";
  if (score >= 40) return "sedang";
  return "rendah";
}

/**
 * Counts corroborating open reports from DISTINCT normalized reporter names.
 * Self-reports or duplicate submissions by the same reporter name do not inflate the score.
 */
export function countDistinctCorroborators(
  currentReporterName: string,
  otherReporterNames: string[]
): number {
  const selfNorm = normalizeReporterNameForMatch(currentReporterName);
  const distinct = new Set<string>();
  for (const name of otherReporterNames) {
    const norm = normalizeReporterNameForMatch(name);
    if (!norm || norm === selfNorm) continue;
    distinct.add(norm);
  }
  return distinct.size;
}

/**
 * Deterministically computes the 0-100 credibility helper score and transparent factor list.
 * Identity presence/absence never adds or subtracts points.
 */
export function computeCredibilityScore(input: CredibilityInput): CredibilityResult {
  const factors: CredibilityFactorItem[] = [];
  let raw = 0;

  if (input.qrOrigin) {
    raw += CREDIBILITY_WEIGHTS.qrOrigin;
    factors.push({
      key: "qr_origin",
      label: "Laporan dipindai dari Kode QR zona lokasi",
      delta: CREDIBILITY_WEIGHTS.qrOrigin,
    });
  }

  if (input.hasAudio && input.hasSpeech && (input.durationSec ?? 0) >= 8) {
    raw += CREDIBILITY_WEIGHTS.clearSpeech;
    factors.push({
      key: "clear_speech",
      label: "Rekaman suara memiliki ucapan jelas (≥ 8 detik)",
      delta: CREDIBILITY_WEIGHTS.clearSpeech,
    });
  }

  if (input.hasPhoto) {
    raw += CREDIBILITY_WEIGHTS.hasPhoto;
    factors.push({
      key: "has_photo",
      label: "Melampirkan foto bukti kondisi lapangan",
      delta: CREDIBILITY_WEIGHTS.hasPhoto,
    });
  }

  if (input.corroboratingReportsCount > 0) {
    const delta = Math.min(
      CREDIBILITY_WEIGHTS.corroborationMax,
      input.corroboratingReportsCount * CREDIBILITY_WEIGHTS.corroborationPerReport
    );
    raw += delta;
    factors.push({
      key: "corroboration",
      label: `Dikuatkan ${input.corroboratingReportsCount} laporan lain di zona & bahaya sama dalam 72 jam`,
      delta,
    });
  }

  if (input.specificDetails) {
    const flags = [
      input.specificDetails.lokasi_spesifik,
      input.specificDetails.objek_atau_alat_disebut,
      input.specificDetails.waktu_disebut,
      input.specificDetails.dampak_disebut,
    ].filter(Boolean).length;
    if (flags > 0) {
      const delta = Math.min(
        CREDIBILITY_WEIGHTS.specificDetailsMax,
        Math.round((flags / 4) * CREDIBILITY_WEIGHTS.specificDetailsMax)
      );
      raw += delta;
      factors.push({
        key: "specific_details",
        label: `Memuat ${flags}/4 detail spesifik (lokasi, alat, waktu, dampak)`,
        delta,
      });
    }
  }

  if (input.qrOrigin && input.spokenZoneMatchesQr) {
    raw += CREDIBILITY_WEIGHTS.qrZoneConsistent;
    factors.push({
      key: "qr_zone_match",
      label: "Zona yang disebut dalam rekaman konsisten dengan QR zona",
      delta: CREDIBILITY_WEIGHTS.qrZoneConsistent,
    });
  }

  if (input.indikasiIseng || input.relevanK3 === false) {
    raw += CREDIBILITY_WEIGHTS.prankOrIrrelevantPenalty;
    factors.push({
      key: "prank_or_irrelevant",
      label: "Terdeteksi indikasi laporan iseng atau di luar konteks K3",
      delta: CREDIBILITY_WEIGHTS.prankOrIrrelevantPenalty,
    });
  }

  if (input.hasAudio && ((input.durationSec !== null && input.durationSec < 3) || !input.hasSpeech)) {
    raw += CREDIBILITY_WEIGHTS.shortOrSilentPenalty;
    factors.push({
      key: "short_or_silent",
      label: "Durasi rekaman < 3 detik atau tidak terdengar ucapan",
      delta: CREDIBILITY_WEIGHTS.shortOrSilentPenalty,
    });
  }

  const score = Math.max(0, Math.min(100, raw));
  const band = getCredibilityBand(score);

  return {
    score,
    band,
    bandLabel: CREDIBILITY_BAND_LABELS[band],
    factors,
    disclaimer: CREDIBILITY_DISCLAIMER,
  };
}

/**
 * Safety rule: high-risk escalation levels (fatal / heavy equipment) are NEVER deprioritized
 * due to a low credibility score. Credibility only orders items within the same severity rank.
 */
export function compareVerificationPriority<
  T extends { escalationLevel: EscalationLevel; credibilityScore: number | null; dueAt: number },
>(a: T, b: T): number {
  const rankDiff =
    ESCALATION_MATRIX[b.escalationLevel].severityRank -
    ESCALATION_MATRIX[a.escalationLevel].severityRank;
  if (rankDiff !== 0) return rankDiff;

  const scoreDiff = (b.credibilityScore ?? 50) - (a.credibilityScore ?? 50);
  if (scoreDiff !== 0) return scoreDiff;

  return a.dueAt - b.dueAt;
}
