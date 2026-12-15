import { callStructuredAi, type AiTransport } from "@/lib/ai/client";
import { INTAKE_SYSTEM_PROMPT } from "@/lib/ai/prompts/intake";
import { VOICE_INTAKE_SYSTEM_PROMPT } from "@/lib/ai/prompts/voice-intake";
import { NEUTRALIZE_SYSTEM_PROMPT } from "@/lib/ai/prompts/neutralize";
import { VISION_SYSTEM_PROMPT } from "@/lib/ai/prompts/vision";
import { INVESTIGATE_SYSTEM_PROMPT } from "@/lib/ai/prompts/investigate";
import {
  DISNAKER_DRAFT_SYSTEM_PROMPT,
  WEEKLY_SUMMARY_SYSTEM_PROMPT,
} from "@/lib/ai/prompts/weekly-summary";
import {
  DisnakerDraftSchema,
  IntakeResultSchema,
  InvestigationTurnSchema,
  NeutralizeResultSchema,
  VisionAnalysisSchema,
  VoiceIntakeResultSchema,
  WeeklySummarySchema,
  type IntakeResult,
  type InvestigationTurnResult,
  type VoiceIntakeResult,
} from "@/lib/ai/schemas";
import { CONTROL_LEVEL_META, type ControlLevel } from "@/lib/domain/constants";
import { reconcileEscalation } from "@/lib/domain/escalation";
import { DEFAULT_ZONES } from "@/lib/domain/zones";
import { getEnv } from "@/lib/env";

const VALID_ZONE_SLUGS = new Set(DEFAULT_ZONES.map((z) => z.slug));

export async function runIntakeAi(
  input: { text: string; zoneSlug?: string | null },
  options?: { transport?: AiTransport; skipLog?: boolean }
) {
  const userMessage = `Zona terpilih (opsional): ${input.zoneSlug || "belum dipilih"}
<laporan_pengguna>
${input.text.slice(0, 3000)}
</laporan_pengguna>`;

  const res = await callStructuredAi({
    feature: "intake",
    systemPrompt: INTAKE_SYSTEM_PROMPT,
    userContent: userMessage,
    schema: IntakeResultSchema,
    transport: options?.transport,
    skipLog: options?.skipLog,
  });

  if (!res.ok) return res;

  const rawSlug = res.data.zona_slug;
  const resolvedSlug =
    rawSlug && VALID_ZONE_SLUGS.has(rawSlug)
      ? rawSlug
      : input.zoneSlug && VALID_ZONE_SLUGS.has(input.zoneSlug)
        ? input.zoneSlug
        : null;

  // Deterministic rules override AI
  const reconciled: IntakeResult = reconcileEscalation({
    ...res.data,
    zona_slug: resolvedSlug,
  });

  return { ...res, data: reconciled };
}

/**
 * Processes an audio report (base64 MP3) through OmniRoute without ever sending
 * reporter name, role, or contact.
 */
export async function runVoiceIntakeAi(
  input: { mp3Base64: string; qrZoneSlug?: string | null },
  options?: { transport?: AiTransport; skipLog?: boolean }
) {
  const env = getEnv();
  const promptText = `Zona QR terpilih (opsional): ${input.qrZoneSlug || "tidak ada QR (simpulkan dari rekaman suara)"}.
Analisis rekaman audio laporan K3 berikut dan kembalikan JSON sesuai skema.`;

  const res = await callStructuredAi({
    feature: "voice_intake",
    systemPrompt: VOICE_INTAKE_SYSTEM_PROMPT,
    userContent: [
      { type: "text", text: promptText },
      { type: "input_audio", input_audio: { data: input.mp3Base64, format: "mp3" } },
    ],
    schema: VoiceIntakeResultSchema,
    audio: true,
    reasoningEffort: env.AI_REASONING_EFFORT_AUDIO || "low",
    timeoutMs: 60_000,
    transport: options?.transport,
    skipLog: options?.skipLog,
  });

  if (!res.ok) return res;

  const rawSlug = res.data.zona_slug;
  const resolvedSlug =
    rawSlug && VALID_ZONE_SLUGS.has(rawSlug)
      ? rawSlug
      : input.qrZoneSlug && VALID_ZONE_SLUGS.has(input.qrZoneSlug)
        ? input.qrZoneSlug
        : null;

  const reconciledBase = reconcileEscalation({
    ...res.data,
    zona_slug: resolvedSlug,
  });

  const result: VoiceIntakeResult = {
    ...res.data,
    ...reconciledBase,
  };

  return { ...res, data: result };
}

export async function runNeutralizeAi(
  input: { chronology: string },
  options?: { transport?: AiTransport; skipLog?: boolean }
) {
  const userMessage = `<kronologi>
${input.chronology.slice(0, 4000)}
</kronologi>`;

  return callStructuredAi({
    feature: "neutralize",
    systemPrompt: NEUTRALIZE_SYSTEM_PROMPT,
    userContent: userMessage,
    schema: NeutralizeResultSchema,
    transport: options?.transport,
    skipLog: options?.skipLog,
  });
}

export async function runVisionAnalysisAi(
  input: { imageDataUrl: string },
  options?: { transport?: AiTransport; skipLog?: boolean }
) {
  return callStructuredAi({
    feature: "vision",
    systemPrompt: VISION_SYSTEM_PROMPT,
    userContent: [
      { type: "text", text: "Analisis foto kondisi bengkel berikut secara objektif sesuai aturan K3." },
      { type: "image_url", image_url: { url: input.imageDataUrl } },
    ],
    schema: VisionAnalysisSchema,
    vision: true,
    transport: options?.transport,
    skipLog: options?.skipLog,
  });
}

export async function runInvestigateTurnAi(
  input: {
    title: string;
    chronology: string;
    zoneName: string;
    hazardType: string;
    history: Array<{ question: string; answer: string }>;
    equipmentNotes?: string;
  },
  options?: { transport?: AiTransport; skipLog?: boolean }
) {
  const turnCount = input.history.length;
  const historyText =
    turnCount === 0
      ? "Belum ada tanya-jawab. Ajukan pertanyaan Mengapa #1 (atau evaluasi alat awal)."
      : input.history
          .map((h, i) => `Mengapa #${i + 1}: ${h.question}\nJawaban: ${h.answer}`)
          .join("\n\n");

  const userMessage = `Judul: ${input.title}
Zona: ${input.zoneName}
Jenis Bahaya: ${input.hazardType}
Kronologi:
<laporan>
${input.chronology.slice(0, 3000)}
</laporan>
Catatan Evaluasi Alat Saat Ini: ${input.equipmentNotes || "Belum dicatat"}
Jumlah giliran selesai: ${turnCount} dari maks 5.

Riwayat 5 Mengapa:
${historyText}`;

  const res = await callStructuredAi({
    feature: "investigate",
    systemPrompt: INVESTIGATE_SYSTEM_PROMPT,
    userContent: userMessage,
    schema: InvestigationTurnSchema,
    transport: options?.transport,
    skipLog: options?.skipLog,
  });

  if (!res.ok) return res;

  // Enforce Hierarchy of Controls priority order deterministically if completed
  let data: InvestigationTurnResult = res.data;
  if (turnCount >= 5 && !data.selesai) {
    data = { ...data, selesai: true, pertanyaan_berikutnya: null };
  }
  if (data.rekomendasi) {
    data = {
      ...data,
      rekomendasi: [...data.rekomendasi].sort(
        (a, b) =>
          CONTROL_LEVEL_META[a.tingkat as ControlLevel].priority -
          CONTROL_LEVEL_META[b.tingkat as ControlLevel].priority
      ),
    };
  }

  return { ...res, data };
}

export async function runWeeklySummaryAi(
  input: { statsPayload: Record<string, unknown> },
  options?: { transport?: AiTransport; skipLog?: boolean }
) {
  return callStructuredAi({
    feature: "weekly_summary",
    systemPrompt: WEEKLY_SUMMARY_SYSTEM_PROMPT,
    userContent: `Statistik K3 7 hari terakhir (data agregat tanpa identitas pelapor):\n${JSON.stringify(
      input.statsPayload,
      null,
      2
    )}`,
    schema: WeeklySummarySchema,
    transport: options?.transport,
    skipLog: options?.skipLog,
  });
}

export async function runDisnakerDraftAi(
  input: {
    workshopName: string;
    zoneName: string;
    occurredAtText: string;
    summary: string;
    victimCondition: string;
  },
  options?: { transport?: AiTransport; skipLog?: boolean }
) {
  return callStructuredAi({
    feature: "disnaker_draft",
    systemPrompt: DISNAKER_DRAFT_SYSTEM_PROMPT,
    userContent: `Nama Bengkel: ${input.workshopName}
Lokasi/Zona: ${input.zoneName}
Waktu Kejadian: ${input.occurredAtText}
Kondisi Korban: ${input.victimCondition}
Ringkasan Kejadian:
<kejadian>
${input.summary.slice(0, 2000)}
</kejadian>`,
    schema: DisnakerDraftSchema,
    transport: options?.transport,
    skipLog: options?.skipLog,
  });
}
