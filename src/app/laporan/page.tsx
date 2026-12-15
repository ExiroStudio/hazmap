import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { PlusCircle } from "lucide-react";
import { requireSession } from "@/lib/auth/guards";
import { listReportsWithMeta } from "@/lib/db/queries/reports";
import { ReportLogTable } from "@/components/report/report-log-table";

async function LaporanListContent({
  searchParams,
}: {
  searchParams: Promise<{ sla?: string }>;
}) {
  await connection();
  const session = await requireSession("/laporan");
  const params = await searchParams;
  const { items, zones } = listReportsWithMeta({}, session.role);

  return (
    <ReportLogTable
      initialItems={items}
      zones={zones}
      initialSla={params.sla ?? "all"}
      viewerRole={session.role}
    />
  );
}

export default function LaporanPage({
  searchParams,
}: {
  searchParams: Promise<{ sla?: string }>;
}) {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="section-bar">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            Buku Log K3 Digital
          </h1>
          <p className="text-sm text-muted-foreground">
            Catatan terpadu seluruh temuan, insiden hampir celaka, dan kecelakaan kerja di bengkel.
          </p>
        </div>
        <Link
          href="/lapor"
          className="no-print inline-flex h-11 items-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-bold text-white shadow-xs transition-colors hover:bg-amber-700"
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          <span>Tambah Laporan</span>
        </Link>
      </div>

      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Memuat Buku Log K3...
          </div>
        }
      >
        <LaporanListContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
