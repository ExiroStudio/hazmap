declare global {
  var __hazmapSlaTimer: ReturnType<typeof setInterval> | undefined;
}

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { validateStartupEnv } = await import("@/lib/env");
    const { ensureMigrated } = await import("@/lib/db/migrate");
    const { escalateOverdueReports } = await import("@/lib/db/queries/map");

    validateStartupEnv();
    ensureMigrated();
    escalateOverdueReports();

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
  }
}
