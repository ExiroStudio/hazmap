import { describe, expect, it } from "vitest";
import {
  ESCALATION_MATRIX,
  computeDueAt,
  getIsoWeekKey,
  getSlaState,
  mediaFor,
  reconcileEscalation,
  recipientFor,
  requiresPhoto,
} from "./escalation";

// Helper: create UTC epoch ms from an Asia/Jakarta (+07:00) ISO string
const wib = (isoWithoutTz: string) => new Date(`${isoWithoutTz}+07:00`).getTime();

describe("ESCALATION_MATRIX helpers", () => {
  it("returns exact recipients and media from Section 2.5 matrix", () => {
    expect(recipientFor("bahaya_hampir_celaka")).toEqual({
      role: "kepala_bengkel",
      label: "Kepala Bengkel",
    });
    expect(recipientFor("cedera_ringan_p3k")).toEqual({
      role: "petugas_k3",
      label: "Petugas K3",
    });
    expect(recipientFor("kerusakan_alat_berat")).toEqual({
      role: "manajemen",
      label: "Manajemen Bengkel",
    });
    expect(recipientFor("kecelakaan_berat_fatal")).toEqual({
      role: "manajemen",
      label: "Pimpinan & Disnaker",
    });

    expect(mediaFor("bahaya_hampir_celaka")).toBe("Kode QR / Buku Log");
    expect(mediaFor("cedera_ringan_p3k")).toBe("Formulir Internal");
    expect(mediaFor("kerusakan_alat_berat")).toBe("Formulir & Foto");
    expect(mediaFor("kecelakaan_berat_fatal")).toBe("Telepon & Laporan Resmi");
    expect(Object.keys(ESCALATION_MATRIX)).toHaveLength(4);
  });

  it("enforces mandatory photo only for kerusakan_alat_berat", () => {
    expect(requiresPhoto("kerusakan_alat_berat")).toBe(true);
    expect(requiresPhoto("bahaya_hampir_celaka")).toBe(false);
    expect(requiresPhoto("cedera_ringan_p3k")).toBe(false);
    expect(requiresPhoto("kecelakaan_berat_fatal")).toBe(false);
  });
});

describe("computeDueAt", () => {
  it("sets same-day 17:00 WIB for bahaya_hampir_celaka reported during workday hours", () => {
    // Monday 2026-12-14 10:15 WIB
    const reportedAt = wib("2026-12-14T10:15:00");
    const dueAt = computeDueAt("bahaya_hampir_celaka", reportedAt);
    expect(dueAt).toBe(wib("2026-12-14T17:00:00"));
  });

  it("rolls to next workday 17:00 WIB when reported after workdayEnd", () => {
    // Monday 2026-12-14 17:30 WIB -> Tuesday 2026-12-15 17:00 WIB
    const reportedAt = wib("2026-12-14T17:30:00");
    const dueAt = computeDueAt("bahaya_hampir_celaka", reportedAt);
    expect(dueAt).toBe(wib("2026-12-15T17:00:00"));
  });

  it("rolls across Sunday to Monday 17:00 WIB when reported Saturday evening", () => {
    // Saturday 2026-12-12 18:00 WIB -> Sunday is off -> Monday 2026-12-14 17:00 WIB
    const reportedAt = wib("2026-12-12T18:00:00");
    const dueAt = computeDueAt("bahaya_hampir_celaka", reportedAt);
    expect(dueAt).toBe(wib("2026-12-14T17:00:00"));
  });

  it("respects custom workdayEnd and workdays (e.g. Mon-Fri only)", () => {
    // Friday 2026-12-11 16:30 WIB with workdayEnd=16:00 and Mon-Fri workdays
    const reportedAt = wib("2026-12-11T16:30:00");
    const dueAt = computeDueAt("bahaya_hampir_celaka", reportedAt, {
      workdayEnd: "16:00",
      workdays: [1, 2, 3, 4, 5],
    });
    expect(dueAt).toBe(wib("2026-12-14T16:00:00"));
  });

  it("adds 24 hours for cedera_ringan_p3k and kerusakan_alat_berat", () => {
    const reportedAt = wib("2026-12-14T09:00:00");
    expect(computeDueAt("cedera_ringan_p3k", reportedAt)).toBe(wib("2026-12-15T09:00:00"));
    expect(computeDueAt("kerusakan_alat_berat", reportedAt)).toBe(wib("2026-12-15T09:00:00"));
  });

  it("adds 48 hours hard statutory limit for kecelakaan_berat_fatal", () => {
    const reportedAt = wib("2026-12-14T08:00:00");
    expect(computeDueAt("kecelakaan_berat_fatal", reportedAt)).toBe(wib("2026-12-16T08:00:00"));
  });
});

describe("getSlaState", () => {
  it("returns on_track, due_soon (<25% or <2h), and overdue accurately", () => {
    const reportedAt = wib("2026-12-14T09:00:00");
    const dueAt = wib("2026-12-15T09:00:00"); // 24h window

    // 10 hours in -> 14h left (>25% and >2h)
    expect(
      getSlaState(
        {
          escalationLevel: "cedera_ringan_p3k",
          reportedAt,
          dueAt,
          status: "dilaporkan",
        },
        wib("2026-12-14T19:00:00")
      )
    ).toBe("on_track");

    // 19 hours in -> 5h left (< 25% of 24h = 6h)
    expect(
      getSlaState(
        {
          escalationLevel: "cedera_ringan_p3k",
          reportedAt,
          dueAt,
          status: "ditinjau",
        },
        wib("2026-12-15T04:00:00")
      )
    ).toBe("due_soon");

    // 25 hours in -> overdue
    expect(
      getSlaState(
        {
          escalationLevel: "cedera_ringan_p3k",
          reportedAt,
          dueAt,
          status: "investigasi",
        },
        wib("2026-12-15T10:00:00")
      )
    ).toBe("overdue");

    // Closed report -> on_track even past dueAt
    expect(
      getSlaState(
        {
          escalationLevel: "cedera_ringan_p3k",
          reportedAt,
          dueAt,
          status: "selesai",
        },
        wib("2026-12-15T10:00:00")
      )
    ).toBe("on_track");
  });

  it("keeps kecelakaan_berat_fatal at least due_soon until disnakerReportedAt is set", () => {
    const reportedAt = wib("2026-12-14T08:00:00");
    const dueAt = wib("2026-12-16T08:00:00");

    // Immediately after reporting, not yet reported to Disnaker -> due_soon
    expect(
      getSlaState(
        {
          escalationLevel: "kecelakaan_berat_fatal",
          reportedAt,
          dueAt,
          status: "dilaporkan",
          disnakerReportedAt: null,
        },
        wib("2026-12-14T08:05:00")
      )
    ).toBe("due_soon");

    // After marked reported to Disnaker with plenty of time left -> on_track
    expect(
      getSlaState(
        {
          escalationLevel: "kecelakaan_berat_fatal",
          reportedAt,
          dueAt,
          status: "investigasi",
          disnakerReportedAt: wib("2026-12-14T09:00:00"),
        },
        wib("2026-12-14T10:00:00")
      )
    ).toBe("on_track");
  });
});

describe("reconcileEscalation", () => {
  const baseDraft = {
    judul: "Tumpahan oli dekat lift 2",
    kategori: "hampir_celaka" as const,
    tingkat_eskalasi: "bahaya_hampir_celaka" as const,
    jenis_bahaya: "lantai_licin" as const,
    zona_slug: "lift-2",
    kronologi_objektif: "Oli menetes di lantai dekat lift 2, teknisi hampir terpeleset.",
    waktu_kejadian_iso: null,
    ada_korban: false,
    deskripsi_cedera: null,
    apd_terkait: ["sepatu safety"],
    tindakan_segera_disarankan: ["Pasang rambu lantai licin dan bersihkan tumpahan oli"],
    info_kurang: [],
    kepercayaan: 0.9,
  };

  it("keeps bahaya_hampir_celaka for near-miss without victim or heavy equipment damage", () => {
    const res = reconcileEscalation(baseDraft);
    expect(res.tingkat_eskalasi).toBe("bahaya_hampir_celaka");
  });

  it("upgrades to at least cedera_ringan_p3k when ada_korban is true", () => {
    const res = reconcileEscalation({
      ...baseDraft,
      ada_korban: true,
      deskripsi_cedera: "Luka lecet di tangan",
    });
    expect(res.tingkat_eskalasi).toBe("cedera_ringan_p3k");
    expect(res.info_kurang.length).toBeGreaterThan(0);
  });

  it("upgrades to kecelakaan_berat_fatal when severe injury keywords appear", () => {
    const res = reconcileEscalation({
      ...baseDraft,
      ada_korban: true,
      tingkat_eskalasi: "cedera_ringan_p3k",
      kronologi_objektif: "Teknisi tertimpa mobil dari lift dan mengalami patah tulang.",
    });
    expect(res.tingkat_eskalasi).toBe("kecelakaan_berat_fatal");
    expect(res.kategori).toBe("kecelakaan_kerja");
  });

  it("upgrades to kerusakan_alat_berat when heavy equipment failure keywords appear", () => {
    const res = reconcileEscalation({
      ...baseDraft,
      judul: "Selang hidrolik lift 2 pecah",
      kronologi_objektif: "Selang hidrolik pecah dan dongkrak rusak saat pengangkatan.",
      jenis_bahaya: "alat_angkat",
    });
    expect(res.tingkat_eskalasi).toBe("kerusakan_alat_berat");
  });
});

describe("getIsoWeekKey", () => {
  it("computes ISO week key in Asia/Jakarta", () => {
    expect(getIsoWeekKey(wib("2026-12-14T12:00:00"))).toBe("2026-W51");
  });
});
