import { ulid } from "ulid";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { aiCalls } from "@/lib/db/schema";
import {
  getEnv,
  isAiAudioConfigured,
  isAiTextConfigured,
  isAiVisionConfigured,
} from "@/lib/env";

export type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "input_audio"; input_audio: { data: string; format: "mp3" | "wav" } };

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | ChatContentPart[];
}

export interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  reasoning_effort?: string;
  response_format?: Record<string, unknown>;
}

export type AiTransport = (
  baseUrl: string,
  apiKey: string,
  body: ChatCompletionRequest,
  timeoutMs: number
) => Promise<{ status: number; json: unknown; text: string }>;

async function defaultFetchTransport(
  baseUrl: string,
  apiKey: string,
  body: ChatCompletionRequest,
  timeoutMs: number
): Promise<{ status: number; json: unknown; text: string }> {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

function recordAiCall(entry: {
  feature: string;
  model: string;
  durationMs: number;
  ok: boolean;
  error?: string | null;
}) {
  try {
    ensureMigrated();
    const db = getDb();
    db.insert(aiCalls)
      .values({
        id: ulid(),
        feature: entry.feature,
        model: entry.model,
        durationMs: Math.round(entry.durationMs),
        ok: entry.ok,
        error: entry.error ? entry.error.slice(0, 240) : null,
        createdAt: Date.now(),
      })
      .run();
  } catch {
    // Do not fail application flow if logging fails
  }
}

function extractMessageContent(json: unknown): string {
  const obj = json as {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
  };
  const content = obj?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((c) => c.text ?? "").join("");
  }
  throw new Error("Respons AI tidak memiliki konten teks.");
}

function parseJsonLoose(raw: string): unknown {
  const trimmed = raw.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenceMatch ? fenceMatch[1]! : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Keluaran AI bukan JSON yang valid.");
  }
}

export interface StructuredAiOptions<T extends z.ZodTypeAny> {
  feature: string;
  systemPrompt: string;
  userContent: string | ChatContentPart[];
  schema: T;
  jsonSchemaName?: string;
  jsonSchema?: Record<string, unknown>;
  vision?: boolean;
  audio?: boolean;
  reasoningEffort?: string;
  timeoutMs?: number;
  transport?: AiTransport;
  skipLog?: boolean;
}

export type StructuredAiResponse<T> =
  | { ok: true; data: T; model: string; durationMs: number }
  | { ok: false; disabled: boolean; error: string };

export async function callStructuredAi<T extends z.ZodTypeAny>(
  opts: StructuredAiOptions<T>
): Promise<StructuredAiResponse<z.infer<T>>> {
  const env = getEnv();
  const enabled = opts.audio
    ? isAiAudioConfigured(env)
    : opts.vision
      ? isAiVisionConfigured(env)
      : isAiTextConfigured(env);

  if (!enabled && !opts.transport) {
    return {
      ok: false,
      disabled: true,
      error: opts.audio
        ? "Model audio AI belum dikonfigurasi (OMNIROUTE_MODEL_AUDIO kosong)."
        : opts.vision
          ? "Fitur analisis foto AI belum dikonfigurasi (OMNIROUTE_MODEL_VISION kosong)."
          : "Layanan AI sedang nonaktif atau belum dikonfigurasi. Anda tetap dapat mengisi formulir secara manual.",
    };
  }

  const model = opts.audio
    ? env.OMNIROUTE_MODEL_AUDIO || "audio-mock"
    : opts.vision
      ? env.OMNIROUTE_MODEL_VISION || "vision-mock"
      : env.OMNIROUTE_MODEL_TEXT || "text-mock";
  const baseUrl = env.OMNIROUTE_BASE_URL || "https://omniroute.local/v1";
  const apiKey = env.OMNIROUTE_API_KEY || "mock-key";
  const timeoutMs = opts.timeoutMs ?? env.AI_TIMEOUT_MS;
  const transport = opts.transport ?? defaultFetchTransport;
  const startedAt = Date.now();

  async function invokeWithRetry(body: ChatCompletionRequest): Promise<string> {
    let lastErr: Error | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await transport(baseUrl, apiKey, body, timeoutMs);
        if (res.status >= 500) {
          throw new Error(`Gateway AI error (${res.status})`);
        }
        if (res.status === 400 || res.status === 422) {
          // If response_format json_schema unsupported, fall back without json_schema
          if (body.response_format) {
            const fallbackBody: ChatCompletionRequest = {
              model: body.model,
              messages: [
                ...body.messages,
                {
                  role: "system",
                  content: "Balas HANYA dengan objek JSON valid tanpa markdown atau teks lain.",
                },
              ],
              temperature: body.temperature,
              ...(body.reasoning_effort ? { reasoning_effort: body.reasoning_effort } : {}),
            };
            const fbRes = await transport(baseUrl, apiKey, fallbackBody, timeoutMs);
            if (fbRes.status >= 400) {
              throw new Error(`Gateway AI menolak permintaan (${fbRes.status})`);
            }
            return extractMessageContent(fbRes.json);
          }
          throw new Error(`Permintaan AI ditolak (${res.status})`);
        }
        if (res.status >= 400) {
          throw new Error(`Gateway AI gagal (${res.status})`);
        }
        return extractMessageContent(res.json);
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        const isClientRejection =
          lastErr.message.includes("ditolak") || lastErr.message.includes("gagal (4");
        if (isClientRejection || attempt === 1) break;
      }
    }
    throw lastErr ?? new Error("Gagal menghubungi gateway AI.");
  }

  const baseMessages: ChatMessage[] = [
    { role: "system", content: opts.systemPrompt },
    { role: "user", content: opts.userContent },
  ];

  const initialBody: ChatCompletionRequest = {
    model,
    messages: baseMessages,
    temperature: 0.2,
    ...(opts.reasoningEffort ? { reasoning_effort: opts.reasoningEffort } : {}),
    ...(opts.jsonSchema && opts.jsonSchemaName
      ? {
          response_format: {
            type: "json_schema",
            json_schema: {
              name: opts.jsonSchemaName,
              strict: false,
              schema: opts.jsonSchema,
            },
          },
        }
      : { response_format: { type: "json_object" } }),
  };

  try {
    const rawText = await invokeWithRetry(initialBody);
    let validationErrorSummary: string | null = null;

    try {
      const parsedJson = parseJsonLoose(rawText);
      const validated = opts.schema.safeParse(parsedJson);
      if (validated.success) {
        const durationMs = Date.now() - startedAt;
        if (!opts.skipLog) {
          recordAiCall({ feature: opts.feature, model, durationMs, ok: true });
        }
        return { ok: true, data: validated.data, model, durationMs };
      }
      validationErrorSummary = validated.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
    } catch (parseErr) {
      validationErrorSummary =
        parseErr instanceof Error ? parseErr.message : "Format JSON tidak valid";
    }

    // Retry once with repair prompt if JSON parsing or Zod validation failed
    const repairMessages: ChatMessage[] = [
      ...baseMessages,
      { role: "assistant", content: rawText },
      {
        role: "user",
        content: `Keluaran sebelumnya gagal validasi (${validationErrorSummary}). Perbaiki dan kembalikan HANYA objek JSON valid sesuai skema.`,
      },
    ];
    const repairedText = await invokeWithRetry({
      model,
      messages: repairMessages,
      temperature: 0.1,
      ...(opts.reasoningEffort ? { reasoning_effort: opts.reasoningEffort } : {}),
    });
    const repairedJson = parseJsonLoose(repairedText);
    const revalidated = opts.schema.parse(repairedJson);

    const durationMs = Date.now() - startedAt;
    if (!opts.skipLog) {
      recordAiCall({ feature: opts.feature, model, durationMs, ok: true });
    }
    return { ok: true, data: revalidated, model, durationMs };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const message = err instanceof Error ? err.message : "Kesalahan AI tidak diketahui";
    if (!opts.skipLog) {
      recordAiCall({
        feature: opts.feature,
        model,
        durationMs,
        ok: false,
        error: message,
      });
    }
    return {
      ok: false,
      disabled: false,
      error: "Asisten AI sedang tidak tersedia. Silakan lanjutkan pengisian secara manual.",
    };
  }
}
