import { Suspense } from "react";
import { connection } from "next/server";
import { getCurrentSession } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { zones } from "@/lib/db/schema";
import { getEmergencyContactsFromDb } from "@/lib/db/queries/reports";
import { EmergencyConsole } from "@/components/emergency/emergency-console";

async function DaruratContent() {
  await connection();
  ensureMigrated();
  const db = getDb();
  const session = await getCurrentSession();
  const contacts = getEmergencyContactsFromDb();
  const allZones = db
    .select({ id: zones.id, slug: zones.slug, name: zones.name, sortOrder: zones.sortOrder })
    .from(zones)
    .all()
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const canMarkDisnaker = Boolean(
    session && session.role !== "teknisi"
  );

  return (
    <EmergencyConsole
      contacts={contacts}
      zones={allZones}
      canMarkDisnaker={canMarkDisnaker}
    />
  );
}

export default function DaruratPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Memuat mode darurat K3...
          </div>
        }
      >
        <DaruratContent />
      </Suspense>
    </div>
  );
}
