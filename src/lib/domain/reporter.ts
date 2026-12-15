import crypto from "crypto";
import { z } from "zod";
import {
  REPORTER_ROLES,
  type ReporterRole,
  type UserRole,
} from "@/lib/domain/constants";

const BASE32_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 chars (no 0/O/1/I ambiguity)

/**
 * Strips HTML tags, ASCII control chars, and normalizes whitespace from user text.
 */
export function sanitizeReporterText(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normalizes a reporter name for duplicate-corroboration comparison only.
 */
export function normalizeReporterNameForMatch(name: string): string {
  return sanitizeReporterText(name).toLowerCase();
}

export const reporterIdentitySchema = z.object({
  name: z
    .string()
    .transform((v) => sanitizeReporterText(v))
    .pipe(
      z
        .string()
        .min(2, "Nama pelapor minimal 2 karakter.")
        .max(80, "Nama pelapor maksimal 80 karakter.")
    ),
  role: z.enum(REPORTER_ROLES, {
    message: "Pilih peran pelapor yang valid.",
  }),
  contact: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v ? sanitizeReporterText(v) : ""))
    .refine(
      (v) => {
        if (!v) return true;
        if (v.length < 7 || v.length > 20) return false;
        if (!/^[0-9+\-()\s]+$/.test(v)) return false;
        const digits = v.replace(/\D/g, "");
        return digits.length >= 7 && digits.length <= 15;
      },
      { message: "Nomor HP/WA tidak valid (7–15 digit angka)." }
    )
    .transform((v) => (v ? v : null)),
});

export type ReporterIdentityInput = {
  name: string;
  role: ReporterRole;
  contact?: string | null;
};

export function validateReporterIdentity(input: unknown) {
  return reporterIdentitySchema.safeParse(input);
}

/**
 * Generates an unpredictable, non-sequential 10-12 character Base32 public tracking code.
 */
export function generatePublicCode(length = 11): string {
  const safeLen = Math.min(12, Math.max(10, length));
  const bytes = crypto.randomBytes(safeLen);
  let out = "";
  for (let i = 0; i < safeLen; i++) {
    out += BASE32_ALPHABET[bytes[i]! % BASE32_ALPHABET.length];
  }
  return out;
}

/**
 * Only Kepala Bengkel, Petugas K3, and Manajemen may view reporter identity & contact.
 */
export function canViewReporterIdentity(role: UserRole | null | undefined): boolean {
  return role === "kepala_bengkel" || role === "petugas_k3" || role === "manajemen";
}

/**
 * Only Petugas K3 and Manajemen may include reporter identity columns in CSV exports.
 */
export function canExportReporterCsv(role: UserRole | null | undefined): boolean {
  return role === "petugas_k3" || role === "manajemen";
}

export function mapUserRoleToReporterRole(role: UserRole): ReporterRole {
  switch (role) {
    case "teknisi":
      return "teknisi";
    case "kepala_bengkel":
      return "kepala_bengkel";
    case "petugas_k3":
      return "petugas_k3";
    case "manajemen":
      return "staf";
  }
}

export function redactReportReporterFields<
  T extends {
    reporterName: string;
    reporterRef?: string | null;
    reporterRole?: string | null;
    reporterContact?: string | null;
    reporterIdentityConfirmed?: boolean;
    transcript?: string | null;
  },
>(row: T, viewerRole: UserRole | null | undefined): T {
  if (canViewReporterIdentity(viewerRole)) {
    return row;
  }
  return {
    ...row,
    reporterName: "Pelapor Terlindungi",
    reporterRef: null,
    reporterRole: null,
    reporterContact: null,
    reporterIdentityConfirmed: false,
    transcript: null,
  };
}
