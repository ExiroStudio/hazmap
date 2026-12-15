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
          verificationStatus: "terverifikasi",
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
          verificationStatus: "belum_diverifikasi",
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
    expect(summary.verification).toEqual({
      total: 2,
      verified: 1,
      unverified: 1,
      needsInfo: 0,
      disproven: 0,
      verifiedPercent: 50,
      disprovenPercent: 0,
      awaitingVerificationOverdue: 0,
      awaitingVerificationDueSoon: 1,
    });
  });

  it("verifies all 3 KPIs accurately against the seeded workshop dataset", async () => {
    const prevDbUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = ":memory:";

    const { getDb, resetDbCache } = await import("@/lib/db/client");
    const { resetMigrationState, runMigrations } = await import("@/lib/db/migrate");
    const { seedDatabase } = await import("@/lib/db/seed");
    const { actions, inspections, reports, zones } = await import("@/lib/db/schema");

    try {
      resetDbCache();
      resetMigrationState();
      runMigrations();
      const seedRes = await seedDatabase({ demoPassword: "test-seed-password" });
      expect(seedRes.seeded).toBe(true);
      expect(seedRes.zonesCount).toBe(10);
      expect(seedRes.reportsCount).toBeGreaterThanOrEqual(40);

      const db = getDb();
      const allReports = db.select().from(reports).all();
      const allActions = db.select().from(actions).all();
      const allInspections = db.select().from(inspections).all();
      const allZones = db.select().from(zones).all();

      const summary = computeKpiSummary({
        reports: allReports,
        actions: allActions,
        inspections: allInspections,
        totalZones: allZones.length,
      });

      // Seed has 1 historical fictional fatal incident (already closed & reported to Disnaker)
      expect(summary.fatalCount).toBe(1);
      expect(summary.fatalOpenCount).toBe(0);
      expect(summary.fatalAchieved).toBe(false);

      // Some seed reports are open without actions yet -> followedUpPercent strictly between 0 and 100
      expect(summary.totalReports).toBe(seedRes.reportsCount);
      expect(summary.followedUpPercent).toBeGreaterThan(0);
      expect(summary.followedUpPercent).toBeLessThan(100);
      expect(summary.followedUpAchieved).toBe(false);

      // Current week leaves 4 of 10 zones uninspected -> 6/10 = 60%
      expect(summary.totalZones).toBe(10);
      expect(summary.inspectedZonesThisWeek).toBe(6);
      expect(summary.inspectionPercent).toBe(60);
      expect(summary.inspectionAchieved).toBe(false);

      // Hierarchy of controls covers all 3 tiers across seed actions
      expect(summary.hierarchyDistribution.eliminasi).toBeGreaterThan(0);
      expect(summary.hierarchyDistribution.rekayasa_teknis).toBeGreaterThan(0);
      expect(summary.hierarchyDistribution.administratif_apd).toBeGreaterThan(0);
    } finally {
      resetDbCache();
      if (prevDbUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = prevDbUrl;
      }
    }
  });
});
