import { z } from "zod";
import {
  CONTROL_LEVELS,
  ESCALATION_LEVELS,
  HAZARD_TYPES,
  REPORT_CATEGORIES,
} from "@/lib/domain/constants";

export const IntakeResultSchema = z.object({
  judul: z.string().trim().min(3).max(80),
  kategori: z.enum(REPORT_CATEGORIES),
  tingkat_eskalasi: z.enum(ESCALATION_LEVELS),
  jenis_bahaya: z.enum([...HAZARD_TYPES, "lainnya"]),
  zona_slug: z.string().nullable(),
  kronologi_objektif: z.string().trim().min(5),
  waktu_kejadian_iso: z.string().nullable(),
  ada_korban: z.boolean(),
  deskripsi_cedera: z.string().nullable(),
  apd_terkait: z.array(z.string()),
  tindakan_segera_disarankan: z.array(z.string()),
  info_kurang: z.array(z.string()),
  kepercayaan: z.number().min(0).max(1),
});
export type IntakeResult = z.infer<typeof IntakeResultSchema>;

export const NeutralizeResultSchema = z.object({
  catatan: z.array(
    z.object({
      kutipan: z.string(),
      alasan: z.string(),
      saran_netral: z.string(),
    })
  ),
  versi_objektif: z.string().trim().min(3),
});
export type NeutralizeResult = z.infer<typeof NeutralizeResultSchema>;

export const VisionAnalysisSchema = z.object({
  deskripsi_objektif: z.string().trim().min(5),
  bahaya_terlihat: z.array(z.string()),
  kategori_disarankan: z.enum(REPORT_CATEGORIES),
  jenis_bahaya_disarankan: z.enum([...HAZARD_TYPES, "lainnya"]),
  apd_terlihat: z.string(),
});
export type VisionAnalysisResult = z.infer<typeof VisionAnalysisSchema>;

export const InvestigationTurnSchema = z.object({
  pertanyaan_berikutnya: z.string().nullable(),
  ringkasan_rantai: z.array(z.string()),
  selesai: z.boolean(),
  akar_masalah: z.string().optional(),
  evaluasi_alat_saran: z.string().optional(),
  rekomendasi: z
    .array(
      z.object({
        tingkat: z.enum(CONTROL_LEVELS),
        tindakan: z.string(),
        alasan: z.string(),
      })
    )
    .optional(),
});
export type InvestigationTurnResult = z.infer<typeof InvestigationTurnSchema>;

export const WeeklySummarySchema = z.object({
  narasi: z.string().trim().min(10),
  rekomendasi_prioritas: z.array(z.string()).min(1).max(5),
  zona_perhatian: z.string().trim().min(2),
});
export type WeeklySummaryResult = z.infer<typeof WeeklySummarySchema>;

export const DisnakerDraftSchema = z.object({
  ringkasan_resmi: z.string().trim().min(10),
  naskah_telepon: z.string().trim().min(10),
  poin_tindakan_segera: z.array(z.string()),
});
export type DisnakerDraftResult = z.infer<typeof DisnakerDraftSchema>;
