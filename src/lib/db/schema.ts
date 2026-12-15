import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", {
    enum: ["teknisi", "kepala_bengkel", "petugas_k3", "manajemen"],
  }).notNull(),
  createdAt: integer("created_at").notNull(),
});

export interface ZoneGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  labelX?: number;
  labelY?: number;
  kind?: "lift" | "bay" | "storage" | "office" | "p3k";
}

export const zones = sqliteTable("zones", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  riskTypes: text("risk_types", { mode: "json" }).$type<string[]>().notNull(),
  geometry: text("geometry", { mode: "json" }).$type<ZoneGeometry>().notNull(),
  description: text("description").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export interface CredibilityFactorItem {
  key: string;
  label: string;
  delta: number;
}

export const reports = sqliteTable("reports", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  publicCode: text("public_code").unique(),
  title: text("title").notNull(),
  category: text("category", {
    enum: [
      "kondisi_tidak_aman",
      "tindakan_tidak_aman",
      "hampir_celaka",
      "kecelakaan_kerja",
    ],
  }).notNull(),
  escalationLevel: text("escalation_level", {
    enum: [
      "bahaya_hampir_celaka",
      "cedera_ringan_p3k",
      "kerusakan_alat_berat",
      "kecelakaan_berat_fatal",
    ],
  }).notNull(),
  hazardType: text("hazard_type", {
    enum: ["lantai_licin", "alat_angkat", "bahan_b3", "percikan_api", "lainnya"],
  }).notNull(),
  zoneId: text("zone_id")
    .notNull()
    .references(() => zones.id, { onDelete: "restrict" }),
  reporterName: text("reporter_name").notNull(),
  reporterRef: text("reporter_ref"),
  reporterUserId: text("reporter_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  reporterRole: text("reporter_role", {
    enum: ["teknisi", "kepala_bengkel", "petugas_k3", "staf", "pelanggan_tamu", "lainnya"],
  }),
  reporterContact: text("reporter_contact"),
  reporterIdentityConfirmed: integer("reporter_identity_confirmed", { mode: "boolean" })
    .notNull()
    .default(false),
  qrOrigin: integer("qr_origin", { mode: "boolean" }).notNull().default(false),
  occurredAt: integer("occurred_at").notNull(),
  reportedAt: integer("reported_at").notNull(),
  chronology: text("chronology").notNull(),
  chronologyNeutralized: text("chronology_neutralized"),
  transcript: text("transcript"),
  hasVictim: integer("has_victim", { mode: "boolean" }).notNull().default(false),
  injuryDescription: text("injury_description"),
  ppeNotes: text("ppe_notes"),
  status: text("status", {
    enum: ["dilaporkan", "ditinjau", "investigasi", "tindak_lanjut", "selesai"],
  })
    .notNull()
    .default("dilaporkan"),
  dueAt: integer("due_at").notNull(),
  recipientRole: text("recipient_role", {
    enum: ["teknisi", "kepala_bengkel", "petugas_k3", "manajemen"],
  }).notNull(),
  escalatedAt: integer("escalated_at"),
  disnakerReportedAt: integer("disnaker_reported_at"),
  closedAt: integer("closed_at"),
  closeReason: text("close_reason"),
  aiStatus: text("ai_status", { enum: ["menunggu", "berhasil", "gagal"] }),
  needsManualReview: integer("needs_manual_review", { mode: "boolean" })
    .notNull()
    .default(false),
  credibilityScore: integer("credibility_score"),
  credibilityFactors: text("credibility_factors", { mode: "json" }).$type<
    CredibilityFactorItem[]
  >(),
  verificationStatus: text("verification_status", {
    enum: ["belum_diverifikasi", "terverifikasi", "tidak_terbukti", "perlu_info"],
  })
    .notNull()
    .default("belum_diverifikasi"),
  verificationNote: text("verification_note"),
  verifiedByUserId: text("verified_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  verifiedAt: integer("verified_at"),
  duplicateGroupId: text("duplicate_group_id"),
  audioSha256: text("audio_sha256"),
  source: text("source", { enum: ["qr", "form", "log", "board", "suara"] })
    .notNull()
    .default("form"),
});

export const reportEvents = sqliteTable("report_events", {
  id: text("id").primaryKey(),
  reportId: text("report_id")
    .notNull()
    .references(() => reports.id, { onDelete: "cascade" }),
  type: text("type", {
    enum: [
      "created",
      "status_changed",
      "escalated",
      "commented",
      "ai_used",
      "attachment_added",
      "emergency_triggered",
      "verified",
    ],
  }).notNull(),
  actor: text("actor").notNull(),
  payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  createdAt: integer("created_at").notNull(),
});

export const attachments = sqliteTable("attachments", {
  id: text("id").primaryKey(),
  reportId: text("report_id")
    .notNull()
    .references(() => reports.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["foto", "audio"] }).notNull().default("foto"),
  path: text("path").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  durationSec: integer("duration_sec"),
  aiDescription: text("ai_description"),
  createdAt: integer("created_at").notNull(),
});

export interface WhyStep {
  question: string;
  answer: string;
}

export const investigations = sqliteTable("investigations", {
  id: text("id").primaryKey(),
  reportId: text("report_id")
    .notNull()
    .references(() => reports.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["open", "completed"] }).notNull().default("open"),
  whys: text("whys", { mode: "json" }).$type<WhyStep[]>().notNull(),
  rootCause: text("root_cause"),
  equipmentEvaluation: text("equipment_evaluation"),
  createdAt: integer("created_at").notNull(),
  completedAt: integer("completed_at"),
});

export const actions = sqliteTable("actions", {
  id: text("id").primaryKey(),
  reportId: text("report_id")
    .notNull()
    .references(() => reports.id, { onDelete: "cascade" }),
  investigationId: text("investigation_id").references(() => investigations.id, {
    onDelete: "set null",
  }),
  controlLevel: text("control_level", {
    enum: ["eliminasi", "rekayasa_teknis", "administratif_apd"],
  }).notNull(),
  description: text("description").notNull(),
  assignee: text("assignee").notNull(),
  dueDate: integer("due_date"),
  status: text("status", { enum: ["todo", "doing", "done"] }).notNull().default("todo"),
  doneAt: integer("done_at"),
  evidenceNote: text("evidence_note"),
  createdAt: integer("created_at").notNull(),
});

export const inspections = sqliteTable("inspections", {
  id: text("id").primaryKey(),
  weekKey: text("week_key").notNull(),
  zoneId: text("zone_id")
    .notNull()
    .references(() => zones.id, { onDelete: "cascade" }),
  inspectorUserId: text("inspector_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  inspectedAt: integer("inspected_at").notNull(),
  result: text("result", { enum: ["aman", "temuan"] }).notNull(),
  notes: text("notes").notNull().default(""),
  linkedReportId: text("linked_report_id").references(() => reports.id, {
    onDelete: "set null",
  }),
});

export const aiCalls = sqliteTable("ai_calls", {
  id: text("id").primaryKey(),
  feature: text("feature").notNull(),
  model: text("model").notNull(),
  durationMs: integer("duration_ms").notNull(),
  ok: integer("ok", { mode: "boolean" }).notNull(),
  error: text("error"),
  createdAt: integer("created_at").notNull(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const branches = sqliteTable("branches", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  address: text("address").notNull(),
  riskScore: integer("risk_score").notNull().default(0),
  openReportsCount: integer("open_reports_count").notNull().default(0),
  isDisnaker: integer("is_disnaker", { mode: "boolean" }).notNull().default(false),
});
