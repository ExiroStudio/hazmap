import { eq } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { zones } from "@/lib/db/schema";
import { resolveRedirectUrl } from "@/lib/http";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  await connection();
  const { slug } = await params;

  ensureMigrated();
  const db = getDb();
  const zone = db.select().from(zones).where(eq(zones.slug, slug)).get();

  const target = zone
    ? `/rekam?zona=${encodeURIComponent(zone.slug)}&sumber=qr`
    : "/rekam?sumber=qr";

  return NextResponse.redirect(resolveRedirectUrl(target, request));
}
