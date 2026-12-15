import { getEnv } from "@/lib/env";

function isWildcardBindHost(hostname: string): boolean {
  return hostname === "0.0.0.0" || hostname === "::" || hostname === "[::]";
}

function isLocalLoopback(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]"
  );
}

function parseHostCandidate(
  raw: string | null | undefined
): { host: string; hostname: string } | null {
  if (!raw) return null;
  const candidate = raw.split(",")[0]?.trim() ?? "";
  if (!candidate || /[\s\\/@]/.test(candidate)) return null;
  try {
    const parsed = new URL(`http://${candidate}`);
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || parsed.pathname !== "/" || parsed.search || parsed.hash) {
      return null;
    }
    if (isWildcardBindHost(hostname)) {
      return null;
    }
    return { host: parsed.host, hostname };
  } catch {
    return null;
  }
}

/**
 * Resolves the browser-facing origin for server-side redirects.
 * Avoids Next.js standalone internal bind hosts (e.g. `0.0.0.0:3000`) leaking
 * into `Location` headers when running behind a reverse proxy or in Docker.
 */
export function resolvePublicOrigin(
  request: Request,
  options?: { appUrl?: string; trustProxy?: boolean }
): string {
  const env = getEnv();
  const appUrl = new URL(options?.appUrl ?? env.APP_URL);
  const appHostname = appUrl.hostname.toLowerCase();
  const hasPublicAppUrl =
    !isWildcardBindHost(appHostname) && !isLocalLoopback(appHostname);
  const trustProxy = options?.trustProxy ?? env.TRUST_PROXY;

  let reqUrl: URL | null = null;
  try {
    reqUrl = new URL(request.url);
  } catch {
    reqUrl = null;
  }

  const rawFwdProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  let proto: "http" | "https" =
    rawFwdProto === "https" || reqUrl?.protocol === "https:" ? "https" : "http";

  const fwdHost = parseHostCandidate(request.headers.get("x-forwarded-host"));
  if (
    fwdHost &&
    (trustProxy || fwdHost.host.toLowerCase() === appUrl.host.toLowerCase())
  ) {
    return `${proto}://${fwdHost.host}`;
  }

  const isInternalWhenPublicConfigured = (hostname: string) =>
    hasPublicAppUrl && (isLocalLoopback(hostname) || !hostname.includes("."));

  const hostHdr = parseHostCandidate(request.headers.get("host"));
  if (hostHdr && !isInternalWhenPublicConfigured(hostHdr.hostname)) {
    return `${proto}://${hostHdr.host}`;
  }

  const reqHost = parseHostCandidate(reqUrl?.host);
  if (reqHost && !isInternalWhenPublicConfigured(reqHost.hostname)) {
    return `${proto}://${reqHost.host}`;
  }

  if (appUrl.protocol === "https:") {
    proto = "https";
  }
  return `${proto}://${appUrl.host}`;
}

export function resolveRedirectUrl(
  targetPath: string,
  request: Request,
  options?: { appUrl?: string; trustProxy?: boolean }
): URL {
  return new URL(targetPath, resolvePublicOrigin(request, options));
}
