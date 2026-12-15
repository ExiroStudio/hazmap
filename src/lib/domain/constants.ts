export const USER_ROLES = [
  "teknisi",
  "kepala_bengkel",
  "petugas_k3",
  "manajemen",
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ROLE_LABELS: Record<UserRole, string> = {
  teknisi: "Teknisi Bengkel",
  kepala_bengkel: "Kepala Bengkel",
  petugas_k3: "Petugas K3",
  manajemen: "Manajemen / Pimpinan",
};

export const HAZARD_TYPES = [
  "lantai_licin",
  "alat_angkat",
  "bahan_b3",
  "percikan_api",
] as const;
export type HazardType = (typeof HAZARD_TYPES)[number];
export type ExtendedHazardType = HazardType | "lainnya";

export const HAZARD_META: Record<
  ExtendedHazardType,
  { label: string; description: string; shortLabel: string }
> = {
  lantai_licin: {
    label: "Lantai Licin",
    shortLabel: "Lantai Licin",
    description: "Tumpahan oli memicu risiko terpeleset",
  },
  alat_angkat: {
    label: "Alat Angkat",
    shortLabel: "Alat Angkat",
    description: "Kegagalan dongkrak hidrolik mengancam teknisi",
  },
  bahan_b3: {
    label: "Bahan B3",
    shortLabel: "Bahan B3",
    description: "Paparan gas buang beracun di ruang servis",
  },
  percikan_api: {
    label: "Percikan Api",
    shortLabel: "Percikan Api",
    description: "Risiko kebakaran saat pengelasan bodi",
  },
  lainnya: {
    label: "Lainnya",
    shortLabel: "Lainnya",
    description: "Potensi bahaya bengkel lainnya",
  },
};

export const REPORT_CATEGORIES = [
  "kondisi_tidak_aman",
  "tindakan_tidak_aman",
  "hampir_celaka",
  "kecelakaan_kerja",
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const CATEGORY_META: Record<
  ReportCategory,
  { label: string; example: string }
> = {
  kondisi_tidak_aman: {
    label: "Kondisi Tidak Aman",
    example: "Tumpahan oli di lantai",
  },
  tindakan_tidak_aman: {
    label: "Tindakan Tidak Aman",
    example: "Bekerja tanpa APD wajib",
  },
  hampir_celaka: {
    label: "Hampir Celaka",
    example: "Insiden nyaris memicu cedera",
  },
  kecelakaan_kerja: {
    label: "Kecelakaan Kerja",
    example: "Kejadian menimbulkan luka fisik",
  },
};

export const ESCALATION_LEVELS = [
  "bahaya_hampir_celaka",
  "cedera_ringan_p3k",
  "kerusakan_alat_berat",
  "kecelakaan_berat_fatal",
] as const;
export type EscalationLevel = (typeof ESCALATION_LEVELS)[number];

export const REPORT_STATUSES = [
  "dilaporkan",
  "ditinjau",
  "investigasi",
  "tindak_lanjut",
  "selesai",
] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const STATUS_LABELS: Record<ReportStatus, string> = {
  dilaporkan: "Dilaporkan",
  ditinjau: "Ditinjau",
  investigasi: "Investigasi",
  tindak_lanjut: "Tindak Lanjut",
  selesai: "Selesai",
};

export const REPORT_SOURCES = ["qr", "form", "log", "board", "suara"] as const;
export type ReportSource = (typeof REPORT_SOURCES)[number];

export const SOURCE_LABELS: Record<ReportSource, string> = {
  qr: "Kode QR Bengkel",
  form: "Formulir Web",
  log: "Buku Log K3",
  board: "Papan Bahaya",
  suara: "Lapor Suara",
};

export const REPORTER_ROLES = [
  "teknisi",
  "kepala_bengkel",
  "petugas_k3",
  "staf",
  "pelanggan_tamu",
  "lainnya",
] as const;
export type ReporterRole = (typeof REPORTER_ROLES)[number];

export const REPORTER_ROLE_LABELS: Record<ReporterRole, string> = {
  teknisi: "Teknisi",
  kepala_bengkel: "Kepala Bengkel",
  petugas_k3: "Petugas K3",
  staf: "Staf",
  pelanggan_tamu: "Pelanggan / Tamu",
  lainnya: "Lainnya",
};

export const AI_REPORT_STATUSES = ["menunggu", "berhasil", "gagal"] as const;
export type AiReportStatus = (typeof AI_REPORT_STATUSES)[number];

export const VERIFICATION_STATUSES = [
  "belum_diverifikasi",
  "terverifikasi",
  "tidak_terbukti",
  "perlu_info",
] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  belum_diverifikasi: "Belum Diverifikasi",
  terverifikasi: "Terverifikasi",
  tidak_terbukti: "Tidak Terbukti",
  perlu_info: "Perlu Info",
};

export const PUBLIC_VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  belum_diverifikasi: "Sedang diperiksa petugas",
  terverifikasi: "Sudah dipastikan di lapangan",
  tidak_terbukti: "Belum dapat dipastikan",
  perlu_info: "Belum dapat dipastikan, mohon info tambahan",
};

export const ATTACHMENT_KINDS = ["foto", "audio"] as const;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];

export const CONTROL_LEVELS = [
  "eliminasi",
  "rekayasa_teknis",
  "administratif_apd",
] as const;
export type ControlLevel = (typeof CONTROL_LEVELS)[number];

export const CONTROL_LEVEL_META: Record<
  ControlLevel,
  { label: string; priority: number; description: string }
> = {
  eliminasi: {
    label: "Eliminasi Bahaya",
    priority: 1,
    description: "Hilangkan sumber risiko utama",
  },
  rekayasa_teknis: {
    label: "Rekayasa Teknis",
    priority: 2,
    description: "Pasang pelindung alat kerja",
  },
  administratif_apd: {
    label: "Administratif & APD",
    priority: 3,
    description: "Perbarui SOP dan pelatihan",
  },
};

export const REPORTING_STAGES = [
  {
    number: 1,
    title: "Tanggap Darurat",
    description: "Amankan lokasi segera",
  },
  {
    number: 2,
    title: "Lapor Lisan",
    description: "Hubungi kepala bengkel",
  },
  {
    number: 3,
    title: "Isi Formulir",
    description: "Catat kronologi lengkap",
  },
  {
    number: 4,
    title: "Investigasi",
    description: "Telusuri akar penyebab",
  },
  {
    number: 5,
    title: "Tindak Lanjut",
    description: "Terapkan tindakan perbaikan",
  },
] as const;

export const FORM_COMPONENTS = [
  { number: 1, title: "Identitas Pelapor", description: "Data lengkap pelapor insiden" },
  { number: 2, title: "Waktu & Lokasi", description: "Tanggal, jam, area bengkel" },
  { number: 3, title: "Kronologi Fakta", description: "Urutan kejadian secara objektif" },
  { number: 4, title: "Bukti Visual", description: "Foto kondisi area terdampak" },
] as const;

export const REGULATIONS_NOTE = {
  disnakerLimitHours: 48,
  disnakerBasis: "Permenaker No. 03/MEN/1998 (batas wajib lapor 2 × 24 jam)",
  smk3Basis: "PP No. 50 Tahun 2012 (SMK3)",
  closingPrinciple:
    "Keselamatan Dimulai dari Laporan Anda. Mari bangun budaya lapor tanpa saling menyalahkan.",
} as const;
