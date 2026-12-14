import { SignJWT, jwtVerify } from "jose";
import type { UserRole } from "@/lib/domain/constants";
import { getEnv } from "@/lib/env";

export const SESSION_COOKIE_NAME = "hazmap_session";
const SESSION_DURATION_SECONDS = 60 * 60 * 12; // 12 hours

export interface SessionPayload {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
}

function getSecretKey(): Uint8Array {
  return new TextEncoder().encode(getEnv().SESSION_SECRET);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    name: payload.name,
    email: payload.email,
    role: payload.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (
      typeof payload.sub !== "string" ||
      typeof payload.name !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.role !== "string"
    ) {
      return null;
    }
    return {
      userId: payload.sub,
      name: payload.name,
      email: payload.email,
      role: payload.role as UserRole,
    };
  } catch {
    return null;
  }
}

export function getSessionCookieOptions(requestUrl?: string, forwardedProto?: string | null) {
  const env = getEnv();
  const isHttps =
    forwardedProto === "https" ||
    (requestUrl ? requestUrl.startsWith("https://") : env.APP_URL.startsWith("https://"));

  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
    secure: env.NODE_ENV === "production" && isHttps,
  };
}
