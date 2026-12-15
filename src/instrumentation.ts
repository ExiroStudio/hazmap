declare global {
  var __hazmapSlaTimer: ReturnType<typeof setInterval> | undefined;
  var __hazmapRetentionTimer: ReturnType<typeof setInterval> | undefined;
}

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { validateStartupEnv } = await import("@/lib/env");
    const { ensureMigrated } = await import("@/lib/db/migrate");
    const { getDb } = await import("@/lib/db/client");
    const { zones } = await import("@/lib/db/schema");
    const { DEFAULT_ZONES } = await import("@/lib/domain/zones");
    const { escalateOverdueReports } = await import("@/lib/db/queries/map");
    const { purgeExpiredAudioAttachments } = await import("@/lib/voice/retention");

    validateStartupEnv();
    ensureMigrated();

    // Ensure baseline workshop zones exist on fresh containers
    const db = getDb();
    if (db.select({ id: zones.id }).from(zones).all().length === 0) {
      for (const z of DEFAULT_ZONES) {
        db.insert(zones).values(z).onConflictDoNothing().run();
      }
    }

    if (
      process.env.DEMO_MODE === "true" &&
      process.env.SEED_DEMO_PASSWORD &&
      process.env.SEED_ON_BOOT === "true"
    ) {
      const { seedDatabase } = await import("@/lib/db/seed");
      await seedDatabase({ demoPassword: process.env.SEED_DEMO_PASSWORD });
    }

    escalateOverdueReports();
    await purgeExpiredAudioAttachments().catch(() => {});

    if (!globalThis.__hazmapSlaTimer) {
      globalThis.__hazmapSlaTimer = setInterval(() => {
        try {
          escalateOverdueReports();
        } catch {
          // ignore periodic check error
        }
      }, 60_000);
      if (typeof globalThis.__hazmapSlaTimer.unref === "function") {
        globalThis.__hazmapSlaTimer.unref();
      }
    }

    if (!globalThis.__hazmapRetentionTimer) {
      globalThis.__hazmapRetentionTimer = setInterval(() => {
        purgeExpiredAudioAttachments().catch(() => {});
      }, 24 * 60 * 60 * 1000);
      if (typeof globalThis.__hazmapRetentionTimer.unref === "function") {
        globalThis.__hazmapRetentionTimer.unref();
      }
    }
  }
}
