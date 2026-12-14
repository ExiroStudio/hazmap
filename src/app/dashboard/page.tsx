import { Suspense } from "react";
import { connection } from "next/server";
import { requireSession } from "@/lib/auth/guards";
import { getDashboardData } from "@/lib/db/queries/dashboard";
import { KpiDashboardClient } from "@/components/dashboard/kpi-dashboard-client";

async function DashboardContent() {
  await connection();
  await requireSession("/dashboard");
  const data = getDashboardData();
  return <KpiDashboardClient data={data} />;
}

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="section-bar">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          Dashboard KPI &amp; Analitik K3
        </h1>
        <p className="text-sm text-muted-foreground">
          Target kinerja K3: 0 kecelakaan berat, 100% temuan ditindaklanjuti, dan 1× inspeksi
          rutin mingguan per zona.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Menghitung KPI bengkel...
          </div>
        }
      >
        <DashboardContent />
      </Suspense>
    </div>
  );
}
