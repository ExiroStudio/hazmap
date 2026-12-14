import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { AlertTriangle, Flame, FlaskConical, QrCode, Wrench } from "lucide-react";
import { requirePageRole } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import { zones } from "@/lib/db/schema";
import { HAZARD_META } from "@/lib/domain/constants";
import { getEnv } from "@/lib/env";
import { buildZoneQrUrl, generateZoneQrDataUrl } from "@/lib/qr";
import { QrPrintButton } from "@/components/map/qr-print-button";

function HazardMiniIcon({ code }: { code: string }) {
  switch (code) {
    case "lantai_licin":
      return <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />;
    case "alat_angkat":
      return <Wrench className="h-3.5 w-3.5 text-orange-600" aria-hidden="true" />;
    case "bahan_b3":
      return <FlaskConical className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />;
    case "percikan_api":
      return <Flame className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />;
    default:
      return <QrCode className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />;
  }
}

async function QrGridContent({
  searchParams,
}: {
  searchParams: Promise<{ zona?: string }>;
}) {
  await connection();
  await requirePageRole(["kepala_bengkel", "petugas_k3", "manajemen"], "/zona/qr");

  const { zona } = await searchParams;
  ensureMigrated();
  const db = getDb();
  const env = getEnv();

  const allZones = db.select().from(zones).all().sort((a, b) => a.sortOrder - b.sortOrder);
  const targetZones = zona ? allZones.filter((z) => z.slug === zona) : allZones;
  const list = targetZones.length > 0 ? targetZones : allZones;

  const cards = await Promise.all(
    list.map(async (z) => ({
      zone: z,
      url: buildZoneQrUrl(env.APP_URL, z.slug),
      dataUrl: await generateZoneQrDataUrl(env.APP_URL, z.slug),
    }))
  );

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
        <div className="space-y-0.5">
          <p className="text-sm font-bold text-foreground">
            Siap Cetak A4 ({cards.length} Zona)
          </p>
          <p className="text-xs text-muted-foreground">
            URL dasar QR mengikuti <code className="font-mono">APP_URL</code>:{" "}
            <span className="font-mono font-semibold">{env.APP_URL}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {zona && (
            <Link
              href="/zona/qr"
              className="inline-flex h-10 items-center rounded-lg border border-border bg-card px-3 text-xs font-semibold hover:bg-muted"
            >
              Tampilkan Semua Zona
            </Link>
          )}
          <QrPrintButton />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-2 print:gap-3">
        {cards.map(({ zone, url, dataUrl }) => (
          <div
            key={zone.id}
            className="flex flex-col items-center justify-between rounded-xl border-2 border-[#111827] bg-white p-4 text-center text-[#111827] break-inside-avoid"
          >
            <div className="w-full space-y-1 border-b border-slate-200 pb-2">
              <div className="inline-flex items-center gap-1.5 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-900">
                <span>HAZMAP K3 • {env.WORKSHOP_NAME}</span>
              </div>
              <h2 className="text-lg font-extrabold tracking-tight">{zone.name}</h2>
            </div>

            <div className="my-3 flex flex-col items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={dataUrl}
                alt={`Kode QR ${zone.name}`}
                width={176}
                height={176}
                className="h-44 w-44 rounded-lg border border-slate-200 p-1"
              />
              <p className="mt-2 text-sm font-extrabold uppercase tracking-wide text-[#111827]">
                Pindai untuk melapor
              </p>
              <p className="font-mono text-[10px] text-slate-500 break-all">{url}</p>
            </div>

            <div className="flex w-full flex-wrap items-center justify-center gap-1.5 border-t border-slate-200 pt-2">
              {zone.riskTypes.length > 0 ? (
                zone.riskTypes.map((rt) => (
                  <span
                    key={rt}
                    className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-800"
                  >
                    <HazardMiniIcon code={rt} />
                    <span>
                      {HAZARD_META[rt as keyof typeof HAZARD_META]?.shortLabel ?? rt}
                    </span>
                  </span>
                ))
              ) : (
                <span className="text-[11px] font-semibold text-slate-600">
                  Pos Koordinasi &amp; Dukungan K3
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ZonaQrPage({
  searchParams,
}: {
  searchParams: Promise<{ zona?: string }>;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 print:p-0">
      <div className="no-print section-bar">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          Kode QR Zona Bengkel
        </h1>
        <p className="text-sm text-muted-foreground">
          Cetak dan tempel di setiap ruang servis agar teknisi dapat melapor cepat tanpa perlu
          login.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Membuat Kode QR zona...
          </div>
        }
      >
        <QrGridContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
