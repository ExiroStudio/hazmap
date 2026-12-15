import { describe, expect, it } from "vitest";
import {
  authorizeProxyRequest,
  forwardOmniRouteRequest,
  resolveProxySubpath,
} from "@/lib/ai/proxy";
import type { AppEnv } from "@/lib/env";

function makeEnv(overrides: Partial<AppEnv> = {}): AppEnv {
  return {
    NODE_ENV: "test",
    APP_URL: "http://localhost:3000",
    SESSION_SECRET: "test-session-secret-32-characters-minimum",
    DATABASE_URL: "file:./data/hazmap.db",
    UPLOAD_DIR: "./data/uploads",
    WORKSHOP_NAME: "Bengkel Uji",
    WORKDAY_END: "17:00",
    WORKDAYS: [1, 2, 3, 4, 5, 6],
    DEMO_MODE: false,
    SEED_DEMO_PASSWORD: "",
    OMNIROUTE_BASE_URL: "http://127.0.0.1:20128/v1",
    OMNIROUTE_API_KEY: "omni-secret-key",
    OMNIROUTE_MODEL_TEXT: "gpt-4o-mini",
    OMNIROUTE_MODEL_VISION: "",
    OMNIROUTE_MODEL_AUDIO: "",
    AI_REASONING_EFFORT_AUDIO: "low",
    AI_PROXY_TOKEN: "",
    AI_ENABLED: true,
    AI_TIMEOUT_MS: 5000,
    AUDIO_RETENTION_DAYS: 180,
    MAX_PUBLIC_REPORTS_PER_DAY: 200,
    TRUST_PROXY: false,
    TURNSTILE_SITE_KEY: "",
    TURNSTILE_SECRET_KEY: "",
    EMERGENCY_P3K_PHONE: "0812-0000-0001",
    EMERGENCY_LEADER_PHONE: "0812-0000-0002",
    EMERGENCY_DISNAKER_PHONE: "(0341) 000-000",
    ...overrides,
  };
}

describe("resolveProxySubpath", () => {
  it("allows valid OpenAI-compatible GET and POST subpaths", () => {
    expect(resolveProxySubpath(["models"], "GET")).toBe("models");
    expect(resolveProxySubpath(["models", "gpt-4o-mini:free"], "GET")).toBe(
      "models/gpt-4o-mini:free"
    );
    expect(resolveProxySubpath(["chat", "completions"], "POST")).toBe("chat/completions");
    expect(resolveProxySubpath(["responses"], "POST")).toBe("responses");
    expect(resolveProxySubpath(["embeddings"], "POST")).toBe("embeddings");
  });

  it("rejects mismatched methods, traversal, and non-OpenAI paths", () => {
    expect(resolveProxySubpath(["chat", "completions"], "GET")).toBeNull();
    expect(resolveProxySubpath(["models"], "POST")).toBeNull();
    expect(resolveProxySubpath(["..", "admin"], "GET")).toBeNull();
    expect(resolveProxySubpath(["models", ".."], "GET")).toBeNull();
    expect(resolveProxySubpath(["admin", "keys"], "GET")).toBeNull();
    expect(resolveProxySubpath(["chat", "completions%00"], "POST")).toBeNull();
  });
});

describe("authorizeProxyRequest", () => {
  it("allows logged-in session cookies without Bearer header", () => {
    const req = new Request("http://localhost:3000/api/ai/v1/models");
    expect(authorizeProxyRequest(req, true, makeEnv())).toBe(true);
  });

  it("rejects unauthenticated requests", () => {
    const req = new Request("http://localhost:3000/api/ai/v1/models");
    expect(authorizeProxyRequest(req, false, makeEnv())).toBe(false);
  });

  it("uses AI_PROXY_TOKEN when configured and falls back to OMNIROUTE_API_KEY when empty", () => {
    const envWithDedicated = makeEnv({ AI_PROXY_TOKEN: "client-proxy-token" });
    const goodDedicated = new Request("http://localhost:3000/api/ai/v1/models", {
      headers: { Authorization: "Bearer client-proxy-token" },
    });
    const wrongUpstream = new Request("http://localhost:3000/api/ai/v1/models", {
      headers: { Authorization: "Bearer omni-secret-key" },
    });
    expect(authorizeProxyRequest(goodDedicated, false, envWithDedicated)).toBe(true);
    expect(authorizeProxyRequest(wrongUpstream, false, envWithDedicated)).toBe(false);

    const envFallback = makeEnv({ AI_PROXY_TOKEN: "" });
    expect(authorizeProxyRequest(wrongUpstream, false, envFallback)).toBe(true);
  });
});

describe("forwardOmniRouteRequest", () => {
  it("forwards POST /chat/completions to OMNIROUTE_BASE_URL with server API key", async () => {
    let capturedUrl = "";
    let capturedAuth = "";
    let capturedBody = "";

    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedAuth = new Headers(init?.headers).get("Authorization") ?? "";
      capturedBody = String(init?.body ?? "");
      return new Response(JSON.stringify({ id: "cmpl-1", choices: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const res = await forwardOmniRouteRequest({
      method: "POST",
      subpath: "chat/completions",
      bodyText: JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "user", content: "halo" }] }),
      env: makeEnv({ OMNIROUTE_BASE_URL: "http://127.0.0.1:20128/v1/" }),
      fetchImpl: mockFetch,
      skipLog: true,
    });

    expect(res.status).toBe(200);
    expect(capturedUrl).toBe("http://127.0.0.1:20128/v1/chat/completions");
    expect(capturedAuth).toBe("Bearer omni-secret-key");
    expect(capturedBody).toContain("gpt-4o-mini");
  });

  it("streams SSE responses transparently", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"}}]}\n\n'));
        controller.close();
      },
    });

    const res = await forwardOmniRouteRequest({
      method: "POST",
      subpath: "chat/completions",
      bodyText: JSON.stringify({ model: "gpt-4o-mini", stream: true, messages: [] }),
      env: makeEnv(),
      fetchImpl: async () =>
        new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        }),
      skipLog: true,
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/event-stream");
    expect(await res.text()).toContain("data:");
  });

  it("returns 503 when AI is disabled or unconfigured, and 400 on invalid JSON", async () => {
    const disabledRes = await forwardOmniRouteRequest({
      method: "GET",
      subpath: "models",
      env: makeEnv({ AI_ENABLED: false }),
      skipLog: true,
    });
    expect(disabledRes.status).toBe(503);

    const badJsonRes = await forwardOmniRouteRequest({
      method: "POST",
      subpath: "chat/completions",
      bodyText: "{not-json",
      env: makeEnv(),
      skipLog: true,
    });
    expect(badJsonRes.status).toBe(400);
  });
});
