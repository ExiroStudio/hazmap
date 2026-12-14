import crypto from "crypto";
import { ulid } from "ulid";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { aiCalls } from "@/lib/db/schema";
import { getEnv, type AppEnv } from "@/lib/env";

const POST_ALLOWED_PATHS = new Set([
  "chat/completions",
  "completions",
  "embeddings",
  "responses",
]);

const MODEL_ID_REGEX = /^[a-zA-Z0-9._:-]+$/;
export const MAX_PROXY_BODY_BYTES = 10 * 1024 * 1024; // 10 MB (for vision/base64 payloads)

export type ProxyFetchImpl = typeof fetch;

/**
 * Validates and normalizes OpenAI-compatible subpaths for `/api/ai/v1/[...path]`.
 * Prevents SSRF and path traversal into non-API OmniRoute routes.
 */
export function resolveProxySubpath(
  segments: string[] | undefined,
  method: "GET" | "POST"
): string | null {
  if (!segments || segments.length === 0) return null;

  for (const seg of segments) {
    if (
      !seg ||
      seg === "." ||
      seg === ".." ||
      seg.includes("\\") ||
      seg.includes("%") ||
      seg.includes("@") ||
      seg.includes("?") ||
      seg.includes("#") ||
      /\s/.test(seg)
    ) {
      return null;
    }
  }

  const joined = segments.join("/");

  if (method === "GET") {
    if (joined === "models") return "models";
    if (segments.length === 2 && segments[0] === "models" && MODEL_ID_REGEX.test(segments[1]!)) {
      return joined;
    }
    return null;
  }

  if (POST_ALLOWED_PATHS.has(joined)) {
    return joined;
  }

  return null;
}

function timingSafeMatch(provided: string, expected: string): boolean {
  const providedHash = crypto.createHash("sha256").update(provided).digest();
  const expectedHash = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

/**
 * Authorizes requests using either an active Hazmap session cookie or a Bearer token
 * matching `AI_PROXY_TOKEN` (if configured) or `OMNIROUTE_API_KEY`.
 */
export function authorizeProxyRequest(
  request: Request,
  hasSession: boolean,
  env: AppEnv = getEnv()
): boolean {
  if (hasSession) return true;

  const authHeader = request.headers.get("authorization");
  if (!authHeader) return false;

  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const providedToken = match?.[1]?.trim() ?? "";
  if (!providedToken) return false;

  const dedicatedProxyToken = env.AI_PROXY_TOKEN.trim();
  const expectedToken = dedicatedProxyToken || env.OMNIROUTE_API_KEY.trim();
  if (!expectedToken) return false;

  return timingSafeMatch(providedToken, expectedToken);
}

function recordProxyCall(entry: {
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
    // Do not break proxy requests if logging fails
  }
}

export async function forwardOmniRouteRequest(opts: {
  method: "GET" | "POST";
  subpath: string;
  search?: string;
  bodyText?: string;
  env?: AppEnv;
  fetchImpl?: ProxyFetchImpl;
  skipLog?: boolean;
}): Promise<Response> {
  const env = opts.env ?? getEnv();
  const fetchImpl = opts.fetchImpl ?? fetch;

  if (!env.AI_ENABLED) {
    return Response.json(
      {
        error: {
          message: "Layanan AI sedang dinonaktifkan (AI_ENABLED=false).",
          type: "service_unavailable",
        },
      },
      { status: 503 }
    );
  }

  const baseUrl = env.OMNIROUTE_BASE_URL.trim().replace(/\/+$/, "");
  const apiKey = env.OMNIROUTE_API_KEY.trim();
  if (!baseUrl || !apiKey) {
    return Response.json(
      {
        error: {
          message: "OmniRoute belum dikonfigurasi pada server (OMNIROUTE_BASE_URL / OMNIROUTE_API_KEY kosong).",
          type: "service_unavailable",
        },
      },
      { status: 503 }
    );
  }

  let requestedModel = "proxy";
  if (opts.method === "POST" && opts.bodyText) {
    try {
      const parsed = JSON.parse(opts.bodyText) as { model?: unknown };
      if (typeof parsed.model === "string" && parsed.model.trim()) {
        requestedModel = parsed.model.trim().slice(0, 120);
      }
    } catch {
      return Response.json(
        {
          error: {
            message: "Body request harus berupa JSON yang valid.",
            type: "invalid_request_error",
          },
        },
        { status: 400 }
      );
    }
  }

  const search = opts.search && opts.search.startsWith("?") ? opts.search : "";
  const upstreamUrl = `${baseUrl}/${opts.subpath}${search}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.AI_TIMEOUT_MS);
  const startedAt = Date.now();

  try {
    const upstreamRes = await fetchImpl(upstreamUrl, {
      method: opts.method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        ...(opts.method === "POST" ? { "Content-Type": "application/json" } : {}),
      },
      body: opts.method === "POST" ? opts.bodyText : undefined,
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!opts.skipLog) {
      recordProxyCall({
        feature: `proxy:${opts.subpath}`,
        model: requestedModel,
        durationMs: Date.now() - startedAt,
        ok: upstreamRes.ok,
        error: upstreamRes.ok ? null : `HTTP ${upstreamRes.status}`,
      });
    }

    const headers = new Headers();
    const contentType = upstreamRes.headers.get("content-type");
    if (contentType) {
      headers.set("Content-Type", contentType);
    }
    headers.set("Cache-Control", "no-store");

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers,
    });
  } catch (err) {
    clearTimeout(timeout);
    const message = err instanceof Error ? err.message : "Gagal menghubungi OmniRoute.";
    if (!opts.skipLog) {
      recordProxyCall({
        feature: `proxy:${opts.subpath}`,
        model: requestedModel,
        durationMs: Date.now() - startedAt,
        ok: false,
        error: message,
      });
    }
    return Response.json(
      {
        error: {
          message: "Gagal meneruskan permintaan ke OmniRoute.",
          type: "upstream_error",
        },
      },
      { status: 502 }
    );
  }
}
