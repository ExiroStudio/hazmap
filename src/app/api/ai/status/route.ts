import { connection, NextResponse } from "next/server";
import { isAiTextConfigured, isAiVisionConfigured } from "@/lib/env";

export async function GET() {
  await connection();
  return NextResponse.json({
    textEnabled: isAiTextConfigured(),
    visionEnabled: isAiVisionConfigured(),
  });
}
