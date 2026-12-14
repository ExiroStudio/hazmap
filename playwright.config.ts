import path from "path";
import { defineConfig, devices } from "@playwright/test";

const dbPath = path.resolve(__dirname, "data/hazmap.db");
const uploadDir = path.resolve(__dirname, "data/uploads");

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  retries: 0,
  timeout: 45_000,
  use: {
    baseURL: "http://localhost:3100",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `SESSION_SECRET=hazmap-playwright-e2e-session-secret-key-2026 DATABASE_URL=file:${dbPath} UPLOAD_DIR=${uploadDir} DEMO_MODE=true SEED_DEMO_PASSWORD=hazmap-demo-2026 APP_URL=http://localhost:3100 PORT=3100 HOSTNAME=127.0.0.1 node .next/standalone/server.js`,
    url: "http://localhost:3100/api/health",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
