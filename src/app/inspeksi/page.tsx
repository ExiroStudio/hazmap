import { Suspense } from "react";
import { connection } from "next/server";
import { requireSession } from "@/lib/auth/guards";
import { getWeeklyInspectionData } from "@/lib/db/queries/dashboard";
import { WeeklyInspectionClient } from "@/components/inspection/weekly-inspection-client";

async function InspeksiContent() {
  await connection();
  await requireSession("/inspeksi");
  const data = getWeeklyInspectionData();
  return <WeeklyInspectionClient {...data} />;
}

export default function InspeksiPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="section-bar">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          Checklist Inspeksi Rutin Mingguan
        </h1>
        <p className="text-sm text-muted-foreground">
          Periksa setiap zona bengkel minimal 1× setiap minggu. Jika ditemukan bahaya, langsung
          tautkan ke laporan K3.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Memuat checklist inspeksi mingguan...
          </div>
        }
      >
        <InspeksiContent />
      </Suspense>
    </div>
  );
}
