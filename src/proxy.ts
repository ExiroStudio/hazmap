import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth/session";
import { resolveRedirectUrl } from "@/lib/http";

const PROTECTED_PREFIXES = [
  "/peta",
  "/laporan",
  "/papan",
  "/dashboard",
  "/inspeksi",
  "/zona/qr",
  "/jaringan",
];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const requiresAuth = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (!requiresAuth) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (!session) {
    const loginUrl = resolveRedirectUrl("/masuk", request);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (
    (pathname === "/zona/qr" || pathname.startsWith("/zona/qr/")) &&
    session.role !== "kepala_bengkel" &&
    session.role !== "petugas_k3" &&
    session.role !== "manajemen"
  ) {
    const loginUrl = resolveRedirectUrl("/masuk", request);
    loginUrl.searchParams.set("error", "akses_ditolak");
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/peta/:path*",
    "/laporan/:path*",
    "/papan/:path*",
    "/dashboard/:path*",
    "/inspeksi/:path*",
    "/zona/qr/:path*",
    "/jaringan/:path*",
  ],
};
