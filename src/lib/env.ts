import { z } from "zod";

const DEV_SESSION_SECRET_FALLBACK = "hazmap-dev-only-session-secret-change-in-production";

const booleanFromEnv = z
  .enum(["true", "false", "1", "0", ""])
  .optional()
  .transform((val) => val === "true" || val === "1");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  SESSION_SECRET: z.string().optional(),
  DATABASE_URL: z.string().min(1).default("file:./data/hazmap.db"),
  UPLOAD_DIR: z.string().min(1).default("./data/uploads"),
  WORKSHOP_NAME: z.string().min(1).default("Bengkel Contoh Nusantara"),
  WORKDAY_END: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "WORKDAY_END must be HH:MM")
    .default("17:00"),
  WORKDAYS: z.string().default("1,2,3,4,5,6"),
  DEMO_MODE: booleanFromEnv,
  SEED_DEMO_PASSWORD: z.string().optional(),
  OMNIROUTE_BASE_URL: z.string().optional().default(""),
  OMNIROUTE_API_KEY: z.string().optional().default(""),
  OMNIROUTE_MODEL_TEXT: z.string().optional().default(""),
  OMNIROUTE_MODEL_VISION: z.string().optional().default(""),
  OMNIROUTE_MODEL_AUDIO: z.string().optional().default(""),
  AI_REASONING_EFFORT_AUDIO: z.string().optional().default("low"),
  AI_PROXY_TOKEN: z.string().optional().default(""),
  AI_ENABLED: z
    .enum(["true", "false", "1", "0", ""])
    .optional()
    .transform((val) => (val === undefined || val === "" ? true : val === "true" || val === "1")),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().max(120000).default(30000),
  AUDIO_RETENTION_DAYS: z.coerce.number().int().positive().max(3650).default(180),
  MAX_PUBLIC_REPORTS_PER_DAY: z.coerce.number().int().positive().max(10000).default(200),
  TRUST_PROXY: booleanFromEnv,
  TURNSTILE_SITE_KEY: z.string().optional().default(""),
  TURNSTILE_SECRET_KEY: z.string().optional().default(""),
  EMERGENCY_P3K_PHONE: z.string().default("0812-0000-0001"),
  EMERGENCY_LEADER_PHONE: z.string().default("0812-0000-0002"),
  EMERGENCY_DISNAKER_PHONE: z.string().default("(0341) 000-000"),
});

export type AppEnv = Omit<z.infer<typeof envSchema>, "SESSION_SECRET" | "WORKDAYS"> & {
  SESSION_SECRET: string;
  WORKDAYS: number[];
};

function isBuildPhase(): boolean {
  return process.env.NEXT_PHASE === "phase-production-build";
}

export function getEnv(): AppEnv {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const data = parsed.data;
  const rawSecret = data.SESSION_SECRET?.trim() ?? "";

  let sessionSecret = rawSecret;
  if (!sessionSecret) {
    if (data.NODE_ENV === "production" && !isBuildPhase()) {
      throw new Error(
        "SESSION_SECRET wajib diisi pada mode produksi (minimal 32 karakter acak)."
      );
    }
    sessionSecret = DEV_SESSION_SECRET_FALLBACK;
  } else if (data.NODE_ENV === "production" && !isBuildPhase() && sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET minimal harus 32 karakter pada mode produksi.");
  }

  const workdays = data.WORKDAYS.split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);

  return {
    ...data,
    SESSION_SECRET: sessionSecret,
    WORKDAYS: workdays.length > 0 ? workdays : [1, 2, 3, 4, 5, 6],
  };
}

export function validateStartupEnv(): void {
  if (isBuildPhase()) return;
  getEnv();
}

export function isAiTextConfigured(env: AppEnv = getEnv()): boolean {
  return Boolean(
    env.AI_ENABLED &&
      env.OMNIROUTE_BASE_URL.trim() &&
      env.OMNIROUTE_API_KEY.trim() &&
      env.OMNIROUTE_MODEL_TEXT.trim()
  );
}

export function isAiVisionConfigured(env: AppEnv = getEnv()): boolean {
  return Boolean(isAiTextConfigured(env) && env.OMNIROUTE_MODEL_VISION.trim());
}

export function isAiAudioConfigured(env: AppEnv = getEnv()): boolean {
  return Boolean(
    env.AI_ENABLED &&
      env.OMNIROUTE_BASE_URL.trim() &&
      env.OMNIROUTE_API_KEY.trim() &&
      env.OMNIROUTE_MODEL_AUDIO.trim()
  );
}

export function isTurnstileEnabled(env: AppEnv = getEnv()): boolean {
  return Boolean(env.TURNSTILE_SITE_KEY.trim() && env.TURNSTILE_SECRET_KEY.trim());
}
