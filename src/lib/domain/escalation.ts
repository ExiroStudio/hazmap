import type {
  EscalationLevel,
  ExtendedHazardType,
  ReportCategory,
  ReportStatus,
  UserRole,
} from "@/lib/domain/constants";

export interface EscalationRule {
  level: EscalationLevel;
  categoryLabel: string;
  deadlineLabel: string;
  recipientLabel: string;
  recipientRole: UserRole;
  mediaLabel: string;
  requiresPhoto: boolean;
  severityRank: number;
}

export const ESCALATION_MATRIX: Record<EscalationLevel, EscalationRule> = {
  bahaya_hampir_celaka: {
    level: "bahaya_hampir_celaka",
    categoryLabel: "Bahaya / Hampir Celaka",
    deadlineLabel: "Akhir jam kerja",
    recipientLabel: "Kepala Bengkel",
    recipientRole: "kepala_bengkel",
    mediaLabel: "Kode QR / Buku Log",
    requiresPhoto: false,
    severityRank: 1,
  },
  cedera_ringan_p3k: {
    level: "cedera_ringan_p3k",
    categoryLabel: "Cedera Ringan (P3K)",
    deadlineLabel: "Maksimal 1 × 24 jam",
    recipientLabel: "Petugas K3",
    recipientRole: "petugas_k3",
    mediaLabel: "Formulir Internal",
    requiresPhoto: false,
    severityRank: 2,
  },
  kerusakan_alat_berat: {
    level: "kerusakan_alat_berat",
    categoryLabel: "Kerusakan Alat Berat",
    deadlineLabel: "Maksimal 1 × 24 jam",
    recipientLabel: "Manajemen Bengkel",
    recipientRole: "manajemen",
    mediaLabel: "Formulir & Foto",
    requiresPhoto: true,
    severityRank: 3,
  },
  kecelakaan_berat_fatal: {
    level: "kecelakaan_berat_fatal",
    categoryLabel: "Kecelakaan Berat / Fatal",
    deadlineLabel: "Segera (< 2 × 24 jam)",
    recipientLabel: "Pimpinan & Disnaker",
    recipientRole: "manajemen",
    mediaLabel: "Telepon & Laporan Resmi",
    requiresPhoto: false,
    severityRank: 4,
  },
};

export interface WorkdaySettings {
  workdayEnd?: string; // "HH:MM" in Asia/Jakarta (WIB, UTC+7)
  workdays?: number[]; // JS getDay(): 0=Sun .. 6=Sat. Default Mon-Sat [1..6]
}

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const DEFAULT_WORKDAYS = [1, 2, 3, 4, 5, 6];

function parseWorkdayEnd(workdayEnd = "17:00"): { hour: number; minute: number } {
  const match = /^(\d{2}):(\d{2})$/.exec(workdayEnd.trim());
  if (!match) return { hour: 17, minute: 0 };
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return { hour, minute };
}

/**
 * Returns true if the given UTC epoch ms falls on a configured workday in Asia/Jakarta (UTC+7).
 */
export function isWorkday(epochMs: number, workdays: number[] = DEFAULT_WORKDAYS): boolean {
  const validDays = workdays.length > 0 ? workdays : DEFAULT_WORKDAYS;
  const wibDate = new Date(epochMs + WIB_OFFSET_MS);
  return validDays.includes(wibDate.getUTCDay());
}

/**
 * Computes the UTC epoch ms for `hour:minute` on the same WIB calendar day as `epochMs`.
 */
function wibDayTimeMs(epochMs: number, hour: number, minute: number): number {
  const wibDate = new Date(epochMs + WIB_OFFSET_MS);
  const year = wibDate.getUTCFullYear();
  const month = wibDate.getUTCMonth();
  const day = wibDate.getUTCDate();
  return Date.UTC(year, month, day, hour, minute, 0, 0) - WIB_OFFSET_MS;
}

/**
 * Computes the escalation SLA deadline (UTC epoch ms) from report creation time.
 */
export function computeDueAt(
  level: EscalationLevel,
  reportedAt: number,
  settings: WorkdaySettings = {}
): number {
  const workdays =
    settings.workdays && settings.workdays.length > 0 ? settings.workdays : DEFAULT_WORKDAYS;
  const { hour, minute } = parseWorkdayEnd(settings.workdayEnd ?? "17:00");

  switch (level) {
    case "bahaya_hampir_celaka": {
      const sameDayEnd = wibDayTimeMs(reportedAt, hour, minute);
      if (isWorkday(reportedAt, workdays) && reportedAt < sameDayEnd) {
        return sameDayEnd;
      }
      // Advance day by day in WIB until a workday is found
      let candidate = reportedAt;
      for (let i = 1; i <= 14; i++) {
        candidate = reportedAt + i * DAY_MS;
        if (isWorkday(candidate, workdays)) {
          return wibDayTimeMs(candidate, hour, minute);
        }
      }
      return reportedAt + DAY_MS;
    }
    case "cedera_ringan_p3k":
    case "kerusakan_alat_berat":
      return reportedAt + 24 * HOUR_MS;
    case "kecelakaan_berat_fatal":
      // Hard statutory limit: 2 x 24 jam (Permenaker 03/MEN/1998)
      return reportedAt + 48 * HOUR_MS;
  }
}

export type SlaState = "on_track" | "due_soon" | "overdue";

export interface SlaReportInput {
  escalationLevel: EscalationLevel;
  reportedAt: number;
  dueAt: number;
  status: ReportStatus;
  disnakerReportedAt?: number | null;
}

export function getSlaState(report: SlaReportInput, now: number = Date.now()): SlaState {
  if (report.status === "selesai") {
    return "on_track";
  }

  if (now > report.dueAt) {
    return "overdue";
  }

  // Fatal accidents remain at least due_soon ("SEGERA") until explicitly reported to Disnaker
  if (
    report.escalationLevel === "kecelakaan_berat_fatal" &&
    !report.disnakerReportedAt
  ) {
    return "due_soon";
  }

  const totalDuration = Math.max(1, report.dueAt - report.reportedAt);
  const remaining = report.dueAt - now;

  if (remaining < 2 * HOUR_MS || remaining < totalDuration * 0.25) {
    return "due_soon";
  }

  return "on_track";
}

export function recipientFor(level: EscalationLevel): {
  role: UserRole;
  label: string;
} {
  const rule = ESCALATION_MATRIX[level];
  return { role: rule.recipientRole, label: rule.recipientLabel };
}

export function mediaFor(level: EscalationLevel): string {
  return ESCALATION_MATRIX[level].mediaLabel;
}

export function requiresPhoto(level: EscalationLevel): boolean {
  return ESCALATION_MATRIX[level].requiresPhoto;
}

export interface IntakeDraftLike {
  judul: string;
  kategori: ReportCategory;
  tingkat_eskalasi: EscalationLevel;
  jenis_bahaya: ExtendedHazardType;
  zona_slug: string | null;
  kronologi_objektif: string;
  waktu_kejadian_iso: string | null;
  ada_korban: boolean;
  deskripsi_cedera: string | null;
  apd_terkait: string[];
  tindakan_segera_disarankan: string[];
  info_kurang: string[];
  kepercayaan: number;
}

const FATAL_KEYWORDS = [
  "meninggal",
  "tewas",
  "fatal",
  "koma",
  "pingsan",
  "amputasi",
  "patah tulang",
  "rawat inap",
  "kebakaran besar",
  "ledakan",
  "kehilangan fungsi",
  "luka bakar berat",
  "tertimpa mobil",
  "tertimpa lift",
];

const HEAVY_EQUIPMENT_KEYWORDS = [
  "dongkrak rusak",
  "dongkrak patah",
  "dongkrak jebol",
  "dongkrak hidrolik patah",
  "dongkrak hidrolik rusak",
  "dongkrak hidrolik bocor",
  "lift rusak",
  "lift macet",
  "lift hidrolik rusak",
  "lift hidrolik macet",
  "kompresor meledak",
  "kompresor rusak",
  "kompresor angin rusak",
  "mesin las rusak",
  "mesin las meledak",
  "katrol putus",
  "selang hidrolik pecah",
  "selang hidrolik bocor",
];

/**
 * Deterministic post-AI validator enforcing Section 4.3-A mapping rules.
 * Code always overrides AI when safety classification rules are violated.
 */
export function reconcileEscalation<T extends IntakeDraftLike>(aiResult: T): T {
  const text = `${aiResult.judul} ${aiResult.kronologi_objektif} ${
    aiResult.deskripsi_cedera ?? ""
  }`.toLowerCase();

  const infoKurang = [...aiResult.info_kurang];
  let level: EscalationLevel = aiResult.tingkat_eskalasi;
  let kategori: ReportCategory = aiResult.kategori;
  let hasVictim = aiResult.ada_korban;

  const hasFatalIndicator = FATAL_KEYWORDS.some((kw) => text.includes(kw));
  const hasHeavyEquipDamage = HEAVY_EQUIPMENT_KEYWORDS.some((kw) => text.includes(kw));

  if (hasFatalIndicator && level !== "kecelakaan_berat_fatal") {
    level = "kecelakaan_berat_fatal";
    infoKurang.push(
      "Terindikasi cedera berat/kejadian serius: harap konfirmasi kondisi korban dan apakah perlu pelaporan segera ke Pimpinan & Disnaker."
    );
  }

  if (hasVictim && level === "bahaya_hampir_celaka") {
    level = "cedera_ringan_p3k";
    infoKurang.push(
      "Terdapat korban: tingkat dinaikkan minimal ke Cedera Ringan (P3K). Pastikan tingkat keparahan cedera."
    );
  }

  if (hasVictim && kategori !== "kecelakaan_kerja") {
    kategori = "kecelakaan_kerja";
  }

  if (kategori === "kecelakaan_kerja" && level === "bahaya_hampir_celaka") {
    hasVictim = true;
    level = "cedera_ringan_p3k";
    infoKurang.push(
      "Kategori Kecelakaan Kerja tidak dapat berstatus Bahaya/Hampir Celaka; ditingkatkan minimal ke Cedera Ringan (P3K)."
    );
  }

  if (hasHeavyEquipDamage && ESCALATION_MATRIX[level].severityRank < 3) {
    level = "kerusakan_alat_berat";
    infoKurang.push(
      "Terindikasi kerusakan alat berat: lampirkan foto kondisi alat (wajib untuk Kerusakan Alat Berat)."
    );
  }

  if (
    !hasVictim &&
    (kategori === "kondisi_tidak_aman" ||
      kategori === "tindakan_tidak_aman" ||
      kategori === "hampir_celaka") &&
    level === "cedera_ringan_p3k"
  ) {
    level = "bahaya_hampir_celaka";
  }

  if (level === "kecelakaan_berat_fatal" && kategori !== "kecelakaan_kerja") {
    kategori = "kecelakaan_kerja";
  }

  return {
    ...aiResult,
    kategori,
    tingkat_eskalasi: level,
    ada_korban: hasVictim,
    info_kurang: Array.from(new Set(infoKurang)),
  };
}

/**
 * Returns ISO week string in Asia/Jakarta timezone, e.g., "2026-W51".
 */
export function getIsoWeekKey(epochMs: number = Date.now()): string {
  const wib = new Date(epochMs + WIB_OFFSET_MS);
  const d = new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function formatJakartaDateTime(epochMs: number): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(epochMs));
}
