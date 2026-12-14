import Link from "next/link";
import { AlertTriangle, ArrowRight } from "lucide-react";
import type { OverdueAlertItem } from "@/lib/db/queries/map";

export function OverdueBanner({ alerts }: { alerts: OverdueAlertItem[] }) {
  if (alerts.length === 0) return null;

  const top = alerts.slice(0, 3);
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-400/70 bg-red-50 px-4 py-3 text-red-950 shadow-xs dark:border-red-800 dark:bg-red-950/50 dark:text-red-100"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p className="text-sm font-bold">
              {alerts.length} Laporan Melewati Batas Waktu SLA (Dieskalasi Otomatis)
            </p>
            <p className="text-xs text-red-800 dark:text-red-200">
              {top.map((a) => `${a.code} (${a.zoneName})`).join(" • ")}
              {alerts.length > 3 ? ` • +${alerts.length - 3} lainnya` : ""}
            </p>
          </div>
        </div>
        <Link
          href="/laporan?sla=overdue"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-xs font-bold text-white transition-colors hover:bg-red-700"
        >
          <span>Tindak Lanjuti Sekarang</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
