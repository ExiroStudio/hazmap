import { describe, expect, it } from "vitest";
import { computeKpiSummary } from "./kpi";
import { getIsoWeekKey } from "./escalation";

describe("computeKpiSummary", () => {
  it("computes fatal count, follow-up %, weekly inspection coverage, streak, and hierarchy distribution", () => {
    const now = new Date("2026-12-14T12:00:00+07:00").getTime();
    const wk0 = getIsoWeekKey(now);
    const wk1 = getIsoWeekKey(now - 7 * 24 * 60 * 60 * 1000);

    const summary = computeKpiSummary({
      now,
      totalZones: 2,
      reports: [
        {
          id: "r1",
          category: "hampir_celaka",
          escalationLevel: "bahaya_hampir_celaka",
          zoneId: "z1",
          status: "selesai",
          reportedAt: now - 10 * 3600 * 1000,
          dueAt: now - 2 * 3600 * 1000,
          closedAt: now - 4 * 3600 * 1000, // 6h close time, on time
          disnakerReportedAt: null,
        },
        {
          id: "r2",
          category: "kecelakaan_kerja",
          escalationLevel: "kecelakaan_berat_fatal",
          zoneId: "z2",
          status: "dilaporkan",
          reportedAt: now - 2 * 3600 * 1000,
          dueAt: now + 46 * 3600 * 1000,
          closedAt: null,
          disnakerReportedAt: null,
        },
      ],
      actions: [
        { reportId: "r1", controlLevel: "eliminasi", status: "done" },
        { reportId: "r1", controlLevel: "rekayasa_teknis", status: "doing" },
      ],
      inspections: [
        { weekKey: wk0, zoneId: "z1", result: "aman" },
        { weekKey: wk0, zoneId: "z2", result: "aman" },
        { weekKey: wk1, zoneId: "z1", result: "aman" },
        { weekKey: wk1, zoneId: "z2", result: "temuan" },
      ],
    });

    expect(summary.fatalCount).toBe(1);
    expect(summary.fatalOpenCount).toBe(1);
    expect(summary.fatalAchieved).toBe(false);

    expect(summary.totalReports).toBe(2);
    expect(summary.followedUpCount).toBe(1);
    expect(summary.followedUpPercent).toBe(50);
    expect(summary.followedUpAchieved).toBe(false);

    expect(summary.inspectedZonesThisWeek).toBe(2);
    expect(summary.inspectionPercent).toBe(100);
    expect(summary.inspectionAchieved).toBe(true);
    expect(summary.inspectionStreak).toBe(2);
    expect(summary.avgCloseHours).toBe(6);

    expect(summary.slaCompliance.closedOnTime).toBe(1);
    expect(summary.slaCompliance.dueSoon).toBe(1); // fatal open
    expect(summary.hierarchyDistribution).toEqual({
      eliminasi: 1,
      rekayasa_teknis: 1,
      administratif_apd: 0,
    });
  });
});
