export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { validateStartupEnv } = await import("@/lib/env");
    const { ensureMigrated } = await import("@/lib/db/migrate");
    validateStartupEnv();
    ensureMigrated();
  }
}
