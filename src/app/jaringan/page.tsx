import { Suspense } from "react";
import { connection } from "next/server";
import { requireSession } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { getWorkshopMapData } from "@/lib/db/queries/map";
import { branches } from "@/lib/db/schema";
import { BranchNetworkView } from "@/components/network/branch-network-view";

async function JaringanContent() {
  await connection();
  await requireSession("/jaringan");
  ensureMigrated();
  const db = getDb();

  const rows = db.select().from(branches).all();
  const mapData = getWorkshopMapData({ range: "30d", hazard: "all", status: "open" });

  // Sync primary branch risk score with real live open reports in this workshop
  const liveScore = mapData.zones.reduce((sum, z) => sum + z.heat.score, 0);
  const liveOpen = mapData.totals.openReports;

  const enriched = rows.map((b, idx) =>
    idx === 0 && !b.isDisnaker
      ? { ...b, riskScore: liveScore, openReportsCount: liveOpen }
      : b
  );

  return <BranchNetworkView branches={enriched} />;
}

export default function JaringanPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="section-bar">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          Peta Jaringan Bengkel (Data Contoh)
        </h1>
        <p className="text-sm text-muted-foreground">
          Simulasi pemantauan risiko K3 lintas cabang bengkel dan titik koordinasi Disnaker
          menggunakan OpenStreetMap.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Memuat peta jaringan...
          </div>
        }
      >
        <JaringanContent />
      </Suspense>
    </div>
  );
}
