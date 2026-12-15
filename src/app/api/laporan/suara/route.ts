import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth/guards";
import { checkRateLimit, getHashedClientKey } from "@/lib/rate-limit";
import { submitVoiceReport } from "@/lib/voice/pipeline";

export async function POST(request: Request) {
  const hashedIp = getHashedClientKey(request);

  const rl10m = checkRateLimit(`voice:10m:${hashedIp}`, 5, 10 * 60_000);
  if (!rl10m.allowed) {
    return NextResponse.json(
      {
        error:
          "Batas kirim laporan suara sementara tercapai (maks 5 dalam 10 menit). Gunakan formulir ketik atau hubungi petugas.",
      },
      { status: 429 }
    );
  }

  const rlDay = checkRateLimit(`voice:day:${hashedIp}`, 30, 24 * 60 * 60_000);
  if (!rlDay.allowed) {
    return NextResponse.json(
      {
        error:
          "Batas kirim harian dari perangkat ini tercapai. Hubungi langsung Petugas K3 atau Kepala Bengkel.",
      },
      { status: 429 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Format unggahan suara tidak valid." }, { status: 400 });
  }

  const audioFile = formData.get("audio");
  if (!(audioFile instanceof File)) {
    return NextResponse.json({ error: "Rekaman audio wajib dilampirkan." }, { status: 400 });
  }

  const pelaporNama = String(formData.get("pelapor_nama") ?? "");
  const pelaporPeran = String(formData.get("pelapor_peran") ?? "");
  const pelaporKontakRaw = formData.get("pelapor_kontak");
  const pelaporKontak = typeof pelaporKontakRaw === "string" ? pelaporKontakRaw : null;
  const zonaRaw = formData.get("zona");
  const zonaSlug = typeof zonaRaw === "string" && zonaRaw.trim() ? zonaRaw.trim() : null;
  const turnstileRaw = formData.get("turnstile_token");
  const turnstileToken = typeof turnstileRaw === "string" ? turnstileRaw : null;

  const session = await getCurrentSession();

  const outcome = await submitVoiceReport({
    audioFile,
    pelaporNama,
    pelaporPeran,
    pelaporKontak,
    zonaSlug,
    turnstileToken,
    session,
  });

  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  }

  return NextResponse.json(
    {
      ok: true,
      publicCode: outcome.publicCode,
      aiStatus: outcome.aiStatus,
      isSevereEmergency: outcome.isSevereEmergency,
      deduplicated: Boolean(outcome.deduplicated),
    },
    { status: outcome.status }
  );
}
