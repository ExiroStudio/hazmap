import { connection, NextResponse } from "next/server";
import { getEnv, isAiTextConfigured, isAiVisionConfigured } from "@/lib/env";

export async function GET() {
  await connection();
  const env = getEnv();
  const textEnabled = isAiTextConfigured(env);
  const visionEnabled = isAiVisionConfigured(env);

  const missing: string[] = [];
  if (!env.OMNIROUTE_BASE_URL.trim()) missing.push("OMNIROUTE_BASE_URL");
  if (!env.OMNIROUTE_API_KEY.trim()) missing.push("OMNIROUTE_API_KEY");
  if (!env.OMNIROUTE_MODEL_TEXT.trim()) missing.push("OMNIROUTE_MODEL_TEXT");

  return NextResponse.json(
    {
      textEnabled,
      visionEnabled,
      reason: !env.AI_ENABLED ? "disabled" : textEnabled ? "ok" : "missing_env",
      missing,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
