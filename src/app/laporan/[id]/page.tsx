import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireSession } from "@/lib/auth/guards";
import { getReportDetailById } from "@/lib/db/queries/reports";
import { ReportDetailClient } from "@/components/report/report-detail-client";

async function ReportDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const session = await requireSession(`/laporan/${id}`);
  const detail = getReportDetailById(id, session.role);

  if (!detail) {
    notFound();
  }

  return <ReportDetailClient detail={detail} userRole={session.role} />;
}

export default function LaporanDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Memuat detail laporan...
          </div>
        }
      >
        <ReportDetailContent params={params} />
      </Suspense>
    </div>
  );
}
