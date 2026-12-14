import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { UserRole } from "@/lib/domain/constants";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
  type SessionPayload,
} from "./session";

export async function getCurrentSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function requireSession(nextPath?: string): Promise<SessionPayload> {
  const session = await getCurrentSession();
  if (!session) {
    const target = nextPath ? `/masuk?next=${encodeURIComponent(nextPath)}` : "/masuk";
    redirect(target);
  }
  return session;
}

export async function requirePageRole(
  allowedRoles: UserRole[],
  nextPath?: string
): Promise<SessionPayload> {
  const session = await requireSession(nextPath);
  if (!allowedRoles.includes(session.role)) {
    redirect("/masuk?error=akses_ditolak");
  }
  return session;
}

export async function requireApiSession(): Promise<
  { ok: true; session: SessionPayload } | { ok: false; response: Response }
> {
  const session = await getCurrentSession();
  if (!session) {
    return {
      ok: false,
      response: Response.json(
        { error: "Autentikasi diperlukan. Silakan masuk terlebih dahulu." },
        { status: 401 }
      ),
    };
  }
  return { ok: true, session };
}

export async function requireApiRole(
  allowedRoles: UserRole[]
): Promise<{ ok: true; session: SessionPayload } | { ok: false; response: Response }> {
  const auth = await requireApiSession();
  if (!auth.ok) return auth;
  if (!allowedRoles.includes(auth.session.role)) {
    return {
      ok: false,
      response: Response.json(
        { error: "Anda tidak memiliki izin peran untuk tindakan ini." },
        { status: 403 }
      ),
    };
  }
  return auth;
}
