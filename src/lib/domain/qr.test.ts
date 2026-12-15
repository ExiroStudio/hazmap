import { describe, expect, it } from "vitest";
import { computeZoneHeat } from "./heatmap";
import { buildZoneQrUrl, generateZoneQrDataUrl, generateZoneQrMatrix } from "@/lib/qr";

describe("zone heatmap scoring", () => {
  it("scores aman when no open reports exist", () => {
    const res = computeZoneHeat([
      {
        id: "r1",
        code: "HZ-2026-0001",
        title: "Sudah selesai",
        escalationLevel: "bahaya_hampir_celaka",
        hazardType: "lantai_licin",
        status: "selesai",
        reportedAt: 1000,
        dueAt: 2000,
      },
    ]);
    expect(res.tier).toBe("aman");
    expect(res.openCount).toBe(0);
    expect(res.score).toBe(0);
  });

  it("elevates tier to kritis when overdue reports exist", () => {
    const now = 10_000_000;
    const res = computeZoneHeat(
      [
        {
          id: "r2",
          code: "HZ-2026-0002",
          title: "Oli tumpah terlambat",
          escalationLevel: "bahaya_hampir_celaka",
          hazardType: "lantai_licin",
          status: "dilaporkan",
          reportedAt: now - 5_000_000,
          dueAt: now - 1000,
          verificationStatus: "terverifikasi",
        },
      ],
      now
    );
    expect(res.tier).toBe("kritis");
    expect(res.overdueCount).toBe(1);
    expect(res.score).toBe(5); // 2 base + 3 overdue (full weight)
  });

  it("applies smaller weight for belum_diverifikasi and excludes tidak_terbukti", () => {
    const now = 10_000_000;
    const unverified = computeZoneHeat(
      [
        {
          id: "r3",
          code: "HZ-2026-0003",
          title: "Belum verifikasi",
          escalationLevel: "bahaya_hampir_celaka",
          hazardType: "lantai_licin",
          status: "dilaporkan",
          reportedAt: now - 5_000_000,
          dueAt: now - 1000,
          verificationStatus: "belum_diverifikasi",
        },
      ],
      now
    );
    expect(unverified.score).toBe(3); // round((2 + 3) * 0.6)

    const disproven = computeZoneHeat(
      [
        {
          id: "r4",
          code: "HZ-2026-0004",
          title: "Tidak terbukti",
          escalationLevel: "bahaya_hampir_celaka",
          hazardType: "lantai_licin",
          status: "dilaporkan",
          reportedAt: now - 5_000_000,
          dueAt: now - 1000,
          verificationStatus: "tidak_terbukti",
        },
      ],
      now
    );
    expect(disproven.openCount).toBe(0);
    expect(disproven.score).toBe(0);
    expect(disproven.tier).toBe("aman");
  });
});

describe("QR generation for zones", () => {
  it("encodes APP_URL/z/[slug] into a valid data URL and matrix", async () => {
    const url = buildZoneQrUrl("https://hazmap.example.com/", "lift-2");
    expect(url).toBe("https://hazmap.example.com/z/lift-2");

    const dataUrl = await generateZoneQrDataUrl("https://hazmap.example.com", "lift-2");
    expect(dataUrl.startsWith("data:image/png;base64,")).toBe(true);

    const matrix = await generateZoneQrMatrix("https://hazmap.example.com", "lift-2");
    expect(matrix.url).toBe("https://hazmap.example.com/z/lift-2");
    expect(matrix.size).toBeGreaterThan(20);
  });
});
