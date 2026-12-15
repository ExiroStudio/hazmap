import { Suspense } from "react";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { connection } from "next/server";
import { PublicTrackView } from "@/components/voice/public-track-view";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { actions, reports } from "@/lib/db/schema";
import { PUBLIC_VERIFICATION_LABELS } from "@/lib/domain/constants";

async function CekContent({ params }: { params: Promise<{ kode: string }> }) {
  await connection();
  const { kode } = await params;
  const normalized = kode.trim().toUpperCase();

  ensureMigrated();
  const db = getDb();
  const report = db
    .select()
    .from(reports)
    .where(eq(reports.publicCode, normalized))
    .get();

  if (!report || !report.publicCode) {
    notFound();
  }

  const reportActions = db
    .select({
      controlLevel: actions.controlLevel,
      status: actions.status,
      doneAt: actions.doneAt,
    })
    .from(actions)
    .where(eq(actions.reportId, report.id))
    .all();

  return (
    <PublicTrackView
      initialData={{
        publicCode: report.publicCode,
        status: report.status,
        aiStatus: report.aiStatus,
        verificationStatus: report.verificationStatus,
        verificationLabel: PUBLIC_VERIFICATION_LABELS[report.verificationStatus],
        infoQuestion:
          report.verificationStatus === "perlu_info" ? report.verificationNote : null,
        actionsSummary: reportActions,
      }}
    />
  );
}

export default function CekPublicPage({
  params,
}: {
  params: Promise<{ kode: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-2xl px-4 py-12 text-center text-sm text-muted-foreground">
          Memuat status laporan...
        </div>
      }
    >
      <CekContent params={params} />
    </Suspense>
  );
}
