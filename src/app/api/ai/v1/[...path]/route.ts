import { connection, NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth/guards";
import {
  authorizeProxyRequest,
  forwardOmniRouteRequest,
  MAX_PROXY_BODY_BYTES,
  resolveProxySubpath,
} from "@/lib/ai/proxy";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  await connection();
  const ip = getClientIp(request);
  const rl = checkRateLimit(`ai:proxy:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: {
          message: "Batas permintaan proxy AI (60/menit) tercapai.",
          type: "rate_limit_exceeded",
        },
      },
      { status: 429 }
    );
  }

  const session = await getCurrentSession();
  if (!authorizeProxyRequest(request, Boolean(session))) {
    return NextResponse.json(
      {
        error: {
          message: "Autentikasi diperlukan untuk mengakses endpoint proxy OmniRoute.",
          type: "authentication_error",
        },
      },
      { status: 401 }
    );
  }

  const { path } = await params;
  const subpath = resolveProxySubpath(path, "GET");
  if (!subpath) {
    return NextResponse.json(
      {
        error: {
          message: "Endpoint OpenAI-kompatibel tidak didukung pada proxy ini.",
          type: "invalid_request_error",
        },
      },
      { status: 404 }
    );
  }

  const url = new URL(request.url);
  return forwardOmniRouteRequest({
    method: "GET",
    subpath,
    search: url.search,
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`ai:proxy:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: {
          message: "Batas permintaan proxy AI (60/menit) tercapai.",
          type: "rate_limit_exceeded",
        },
      },
      { status: 429 }
    );
  }

  const session = await getCurrentSession();
  if (!authorizeProxyRequest(request, Boolean(session))) {
    return NextResponse.json(
      {
        error: {
          message: "Autentikasi diperlukan untuk mengakses endpoint proxy OmniRoute.",
          type: "authentication_error",
        },
      },
      { status: 401 }
    );
  }

  const { path } = await params;
  const subpath = resolveProxySubpath(path, "POST");
  if (!subpath) {
    return NextResponse.json(
      {
        error: {
          message: "Endpoint OpenAI-kompatibel tidak didukung pada proxy ini.",
          type: "invalid_request_error",
        },
      },
      { status: 404 }
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_PROXY_BODY_BYTES) {
    return NextResponse.json(
      {
        error: {
          message: "Ukuran payload melebihi batas maksimal 10 MB.",
          type: "invalid_request_error",
        },
      },
      { status: 413 }
    );
  }

  const bodyText = await request.text();
  if (Buffer.byteLength(bodyText, "utf8") > MAX_PROXY_BODY_BYTES) {
    return NextResponse.json(
      {
        error: {
          message: "Ukuran payload melebihi batas maksimal 10 MB.",
          type: "invalid_request_error",
        },
      },
      { status: 413 }
    );
  }

  return forwardOmniRouteRequest({
    method: "POST",
    subpath,
    bodyText,
  });
}
