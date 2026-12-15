import { Suspense } from "react";
import { connection } from "next/server";
import { requireSession } from "@/lib/auth/guards";
import { getWorkshopMapData } from "@/lib/db/queries/map";
import { listReportsWithMeta } from "@/lib/db/queries/reports";
import { HazardBoard } from "@/components/board/hazard-board";

async function PapanContent() {
  await connection();
  const session = await requireSession("/papan");
  const { items, zones } = listReportsWithMeta({}, session.role);
  const mapData = getWorkshopMapData(
    { range: "all", hazard: "all", status: "open" },
    session.role
  );

  return (
    <HazardBoard
      items={items}
      zones={zones}
      overdueAlerts={mapData.overdueAlerts}
      reporterName={session.name}
      userRole={session.role}
    />
  );
}

export default function PapanPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="section-bar">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          Papan Bahaya Tim
        </h1>
        <p className="text-sm text-muted-foreground">
          Papan kartu temuan harian berdasarkan tahap penanganan K3 dari laporan masuk hingga
          selesai.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Memuat Papan Bahaya...
          </div>
        }
      >
        <PapanContent />
      </Suspense>
    </div>
  );
}
