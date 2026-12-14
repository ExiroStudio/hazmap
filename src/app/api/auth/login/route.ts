import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyPassword } from "@/lib/auth/password";
import { getSessionCookieOptions, signSessionToken } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { users } from "@/lib/db/schema";
import { USER_ROLES } from "@/lib/domain/constants";
import { getEnv } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const loginSchema = z.union([
  z.object({
    mode: z.literal("credentials").optional(),
    email: z.string().email("Format email tidak valid."),
    password: z.string().min(1, "Kata sandi wajib diisi."),
  }),
  z.object({
    mode: z.literal("demo"),
    role: z.enum(USER_ROLES),
  }),
]);

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`auth:login:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak percobaan masuk. Coba lagi dalam 1 menit." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Format payload JSON tidak valid." }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Data masuk tidak lengkap.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  ensureMigrated();
  const db = getDb();
  const env = getEnv();

  let userRecord:
    | { id: string; name: string; email: string; passwordHash: string; role: (typeof USER_ROLES)[number] }
    | undefined;

  if ("mode" in parsed.data && parsed.data.mode === "demo") {
    if (!env.DEMO_MODE) {
      return NextResponse.json(
        { error: "Mode demo dinonaktifkan pada lingkungan ini." },
        { status: 403 }
      );
    }
    userRecord = db
      .select()
      .from(users)
      .where(eq(users.role, parsed.data.role))
      .get();
    if (!userRecord) {
      return NextResponse.json(
        { error: "Akun demo untuk peran tersebut belum tersedia (jalankan seed)." },
        { status: 404 }
      );
    }
  } else if ("email" in parsed.data) {
    const emailNormalized = parsed.data.email.trim().toLowerCase();
    userRecord = db.select().from(users).where(eq(users.email, emailNormalized)).get();
    if (!userRecord) {
      return NextResponse.json(
        { error: "Email atau kata sandi tidak sesuai." },
        { status: 401 }
      );
    }
    const valid = await verifyPassword(parsed.data.password, userRecord.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Email atau kata sandi tidak sesuai." },
        { status: 401 }
      );
    }
  }

  if (!userRecord) {
    return NextResponse.json({ error: "Gagal memverifikasi pengguna." }, { status: 401 });
  }

  const token = await signSessionToken({
    userId: userRecord.id,
    name: userRecord.name,
    email: userRecord.email,
    role: userRecord.role,
  });

  const cookieOpts = getSessionCookieOptions(
    request.url,
    request.headers.get("x-forwarded-proto")
  );

  const response = NextResponse.json({
    ok: true,
    user: {
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      role: userRecord.role,
    },
  });

  response.cookies.set(cookieOpts.name, token, {
    httpOnly: cookieOpts.httpOnly,
    sameSite: cookieOpts.sameSite,
    path: cookieOpts.path,
    maxAge: cookieOpts.maxAge,
    secure: cookieOpts.secure,
  });

  return response;
}
