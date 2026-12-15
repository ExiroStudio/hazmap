import { Suspense } from "react";
import { connection } from "next/server";
import { requireSession } from "@/lib/auth/guards";
import { getWorkshopMapData } from "@/lib/db/queries/map";
import { WorkshopMap } from "@/components/map/workshop-map";

async function PetaContent() {
  await connection();
  const session = await requireSession("/peta");
  const initialData = getWorkshopMapData(
    {
      range: "30d",
      hazard: "all",
      status: "open",
    },
    session.role
  );

  return <WorkshopMap initialData={initialData} />;
}

export default function PetaPage() {
  return (
    <div className="mx-auto max-w-[1600px] space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="section-bar">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          Denah Bengkel Hidup
        </h1>
        <p className="text-sm text-muted-foreground">
          Pantau titik panas bahaya bengkel secara real-time, periksa status inspeksi mingguan, dan
          buka laporan tiap zona.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
            Memuat Denah Bengkel Hidup...
          </div>
        }
      >
        <PetaContent />
      </Suspense>
    </div>
  );
}
