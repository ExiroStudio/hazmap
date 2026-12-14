import { NextResponse } from "next/server";
import { z } from "zod";
import { runNeutralizeAi } from "@/lib/ai/features";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const bodySchema = z.object({
  chronology: z.string().trim().min(5, "Kronologi minimal 5 karakter.").max(4000),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`ai:neutralize:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Batas permintaan AI (20/menit) tercapai." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format payload tidak valid." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Input tidak valid." },
      { status: 400 }
    );
  }

  const res = await runNeutralizeAi({ chronology: parsed.data.chronology });
  if (!res.ok) {
    return NextResponse.json(
      { ok: false, disabled: res.disabled, error: res.error },
      { status: res.disabled ? 200 : 502 }
    );
  }

  return NextResponse.json({ ok: true, result: res.data, durationMs: res.durationMs });
}
