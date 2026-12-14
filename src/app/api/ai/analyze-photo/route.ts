import { NextResponse } from "next/server";
import sharp from "sharp";
import { runVisionAnalysisAi } from "@/lib/ai/features";
import { isAiVisionConfigured } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  MAX_FILE_SIZE_BYTES,
  detectImageMimeFromMagicBytes,
} from "@/lib/uploads";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`ai:vision:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Batas permintaan AI foto (20/menit) tercapai." },
      { status: 429 }
    );
  }

  if (!isAiVisionConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        disabled: true,
        error: "Analisis foto AI belum diaktifkan (OMNIROUTE_MODEL_VISION belum diisi).",
      },
      { status: 200 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json({ error: "Pilih foto terlebih dahulu." }, { status: 400 });
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return NextResponse.json({ error: "Ukuran foto maks 5 MB." }, { status: 400 });
  }

  const raw = Buffer.from(await file.arrayBuffer());
  const mime = detectImageMimeFromMagicBytes(raw);
  if (!mime) {
    return NextResponse.json(
      { error: "File bukan gambar JPEG, PNG, atau WebP yang valid." },
      { status: 400 }
    );
  }

  // Strip EXIF & resize to <=1024px WebP before sending to AI gateway
  const processed = await sharp(raw)
    .rotate()
    .resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();

  const dataUrl = `data:image/webp;base64,${processed.toString("base64")}`;
  const res = await runVisionAnalysisAi({ imageDataUrl: dataUrl });

  if (!res.ok) {
    return NextResponse.json(
      { ok: false, disabled: res.disabled, error: res.error },
      { status: res.disabled ? 200 : 502 }
    );
  }

  return NextResponse.json({ ok: true, analysis: res.data, durationMs: res.durationMs });
}
