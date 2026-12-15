import { describe, expect, it } from "vitest";
import { resolvePublicOrigin, resolveRedirectUrl } from "./http";

describe("resolvePublicOrigin & resolveRedirectUrl", () => {
  it("never redirects to 0.0.0.0:3000 when behind reverse proxy using Host header", () => {
    const req = new Request("https://0.0.0.0:3000/z/lift-1", {
      headers: {
        host: "hazmap.my.id",
        "x-forwarded-proto": "https",
      },
    });
    const dest = resolveRedirectUrl("/rekam?zona=lift-1&sumber=qr", req, {
      appUrl: "http://localhost:3000",
      trustProxy: false,
    });
    expect(dest.toString()).toBe("https://hazmap.my.id/rekam?zona=lift-1&sumber=qr");
  });

  it("falls back to APP_URL when proxy strips Host to 0.0.0.0:3000 or 127.0.0.1:3000", () => {
    const req = new Request("https://0.0.0.0:3000/z/lift-1", {
      headers: {
        host: "0.0.0.0:3000",
        "x-forwarded-proto": "https",
      },
    });
    expect(
      resolveRedirectUrl("/rekam?zona=lift-1&sumber=qr", req, {
        appUrl: "https://hazmap.my.id",
        trustProxy: false,
      }).toString()
    ).toBe("https://hazmap.my.id/rekam?zona=lift-1&sumber=qr");

    const reqLoopback = new Request("http://127.0.0.1:3000/z/lift-1", {
      headers: { host: "127.0.0.1:3000" },
    });
    expect(
      resolvePublicOrigin(reqLoopback, {
        appUrl: "https://hazmap.my.id",
        trustProxy: false,
      })
    ).toBe("https://hazmap.my.id");
  });

  it("uses X-Forwarded-Host when TRUST_PROXY=true", () => {
    const req = new Request("http://0.0.0.0:3000/peta", {
      headers: {
        host: "0.0.0.0:3000",
        "x-forwarded-host": "hazmap.my.id",
        "x-forwarded-proto": "https",
      },
    });
    expect(
      resolveRedirectUrl("/masuk?next=%2Fpeta", req, {
        appUrl: "http://localhost:3000",
        trustProxy: true,
      }).toString()
    ).toBe("https://hazmap.my.id/masuk?next=%2Fpeta");
  });

  it("preserves localhost origin in local dev and E2E", () => {
    const req = new Request("http://localhost:3100/z/lift-2", {
      headers: { host: "localhost:3100" },
    });
    expect(
      resolveRedirectUrl("/rekam?zona=lift-2&sumber=qr", req, {
        appUrl: "http://localhost:3100",
        trustProxy: false,
      }).toString()
    ).toBe("http://localhost:3100/rekam?zona=lift-2&sumber=qr");
  });
});
