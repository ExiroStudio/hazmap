import { Suspense } from "react";
import { connection } from "next/server";
import { getCurrentSession } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { zones } from "@/lib/db/schema";
import { REPORT_SOURCES, type ReportSource } from "@/lib/domain/constants";
import { QuickReportForm } from "@/components/report/quick-report-form";

async function LaporContent({
  searchParams,
}: {
  searchParams: Promise<{ zona?: string; sumber?: string; inspeksiWeek?: string }>;
}) {
  await connection();
  const params = await searchParams;
  ensureMigrated();
  const db = getDb();
  const session = await getCurrentSession();

  const allZones = db
    .select()
    .from(zones)
    .all()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((z) => ({
      id: z.id,
      slug: z.slug,
      name: z.name,
      riskTypes: z.riskTypes,
    }));

  const source: ReportSource = REPORT_SOURCES.includes(params.sumber as ReportSource)
    ? (params.sumber as ReportSource)
    : "form";

  return (
    <QuickReportForm
      zones={allZones}
      initialZoneSlug={params.zona}
      initialSource={source}
      defaultReporterName={session?.name ?? ""}
      inspectionWeek={params.inspeksiWeek}
    />
  );
}

export default function LaporPage({
  searchParams,
}: {
  searchParams: Promise<{ zona?: string; sumber?: string; inspeksiWeek?: string }>;
}) {
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="section-bar">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          Lapor Bahaya &amp; Insiden Cepat
        </h1>
        <p className="text-sm text-muted-foreground">
          Laporkan kondisi tidak aman, tindakan tidak aman, hampir celaka, atau kecelakaan kerja
          dalam 30 detik. Tidak perlu login.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Memuat formulir pelaporan...
          </div>
        }
      >
        <LaporContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
