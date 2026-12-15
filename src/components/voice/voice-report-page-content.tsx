import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { connection } from "next/server";
import { VoiceReportScreen } from "@/components/voice/voice-report-screen";
import { getCurrentSession } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { getEmergencyContactsFromDb } from "@/lib/db/queries/reports";
import { zones } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";

async function VoiceScreenInner({
  searchParams,
}: {
  searchParams: Promise<{ zona?: string }>;
}) {
  await connection();
  const params = await searchParams;
  ensureMigrated();
  const db = getDb();
  const env = getEnv();
  const session = await getCurrentSession();
  const contacts = getEmergencyContactsFromDb();

  let matchedZone: { slug: string; name: string } | null = null;
  if (params.zona) {
    const row = db
      .select({ slug: zones.slug, name: zones.name })
      .from(zones)
      .where(eq(zones.slug, params.zona))
      .get();
    if (row) matchedZone = row;
  }

  return (
    <VoiceReportScreen
      zone={matchedZone}
      p3kPhone={contacts.p3kPhone}
      turnstileSiteKey={env.TURNSTILE_SITE_KEY}
      loggedInUser={session ? { name: session.name, role: session.role } : null}
    />
  );
}

export function VoiceReportPageContent({
  searchParams,
}: {
  searchParams: Promise<{ zona?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-xl px-4 py-12 text-center text-sm text-muted-foreground">
          Memuat layar rekam cepat K3...
        </div>
      }
    >
      <VoiceScreenInner searchParams={searchParams} />
    </Suspense>
  );
}
