import { describe, expect, it } from "vitest";
import {
  canExportReporterCsv,
  canViewReporterIdentity,
  generatePublicCode,
  normalizeReporterNameForMatch,
  redactReportReporterFields,
  sanitizeReporterText,
  validateReporterIdentity,
} from "@/lib/domain/reporter";

describe("reporter domain & privacy rules", () => {
  it("strips HTML tags and control characters from reporter inputs", () => {
    expect(sanitizeReporterText("  <b>Budi</b>\u0000\n Santoso <script>x</script>  ")).toBe(
      "Budi Santoso x"
    );
    expect(normalizeReporterNameForMatch("  Budi   Santoso  ")).toBe("budi santoso");
  });

  it("validates name length, allowed roles, and optional phone contact", () => {
    const ok = validateReporterIdentity({
      name: "Budi Santoso",
      role: "teknisi",
      contact: "0812-3456-7890",
    });
    expect(ok.success).toBe(true);

    const shortName = validateReporterIdentity({
      name: "<b>A</b>",
      role: "teknisi",
    });
    expect(shortName.success).toBe(false);

    const badRole = validateReporterIdentity({
      name: "Budi Santoso",
      role: "admin",
    });
    expect(badRole.success).toBe(false);

    const badPhone = validateReporterIdentity({
      name: "Budi Santoso",
      role: "staf",
      contact: "abc123",
    });
    expect(badPhone.success).toBe(false);
  });

  it("generates non-sequential 10-12 char Base32 public codes", () => {
    const c1 = generatePublicCode(11);
    const c2 = generatePublicCode(11);
    expect(c1).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{11}$/);
    expect(c2).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{11}$/);
    expect(c1).not.toBe(c2);
  });

  it("restricts identity viewing and CSV export by staff role", () => {
    expect(canViewReporterIdentity("teknisi")).toBe(false);
    expect(canViewReporterIdentity(null)).toBe(false);
    expect(canViewReporterIdentity("kepala_bengkel")).toBe(true);
    expect(canViewReporterIdentity("petugas_k3")).toBe(true);
    expect(canViewReporterIdentity("manajemen")).toBe(true);

    expect(canExportReporterCsv("teknisi")).toBe(false);
    expect(canExportReporterCsv("kepala_bengkel")).toBe(false);
    expect(canExportReporterCsv("petugas_k3")).toBe(true);
    expect(canExportReporterCsv("manajemen")).toBe(true);
  });

  it("redacts reporter name, contact, role, and transcript for non-privileged viewers", () => {
    const raw = {
      id: "r1",
      reporterName: "Budi Santoso",
      reporterRef: "Shift Pagi",
      reporterRole: "teknisi",
      reporterContact: "08123456789",
      reporterIdentityConfirmed: true,
      transcript: "Oli tumpah di lift 2",
    };

    const forTeknisi = redactReportReporterFields(raw, "teknisi");
    expect(forTeknisi.reporterName).toBe("Pelapor Terlindungi");
    expect(forTeknisi.reporterContact).toBeNull();
    expect(forTeknisi.reporterRole).toBeNull();
    expect(forTeknisi.reporterRef).toBeNull();
    expect(forTeknisi.transcript).toBeNull();

    const forK3 = redactReportReporterFields(raw, "petugas_k3");
    expect(forK3.reporterName).toBe("Budi Santoso");
    expect(forK3.reporterContact).toBe("08123456789");
    expect(forK3.transcript).toBe("Oli tumpah di lift 2");
  });
});
