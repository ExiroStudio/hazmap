"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Flame } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { ZoneInspectionRow } from "@/lib/db/queries/dashboard";
import { HAZARD_META } from "@/lib/domain/constants";
import { formatJakartaDateTime } from "@/lib/domain/escalation";

interface WeeklyInspectionClientProps {
  currentWeekKey: string;
  weekKeys: string[];
  streak: number;
  inspectedCount: number;
  totalZones: number;
  rows: ZoneInspectionRow[];
}

export function WeeklyInspectionClient({
  currentWeekKey,
  streak,
  inspectedCount,
  totalZones,
  rows,
}: WeeklyInspectionClientProps) {
  const router = useRouter();
  const [notesByZone, setNotesByZone] = useState<Record<string, string>>({});
  const [savingZone, setSavingZone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submitInspection(zoneId: string, result: "aman" | "temuan") {
    setSavingZone(zoneId);
    setError(null);
    try {
      const res = await fetch("/api/inspections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          zoneId,
          result,
          weekKey: currentWeekKey,
          notes:
            notesByZone[zoneId]?.trim() ||
            (result === "aman"
              ? "Area bersih, APD dan peralatan layak pakai."
              : "Terdapat temuan inspeksi."),
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        setError(d.error || "Gagal menyimpan hasil inspeksi.");
        return;
      }
      router.refresh();
    } finally {
      setSavingZone(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Progress & Streak Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Minggu Berjalan</CardDescription>
            <CardTitle className="font-mono text-2xl font-extrabold">
              {currentWeekKey}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Target: 1× inspeksi rutin per zona bengkel setiap minggu.
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Progres Minggu Ini</CardDescription>
            <CardTitle className="font-mono text-2xl font-extrabold text-teal-700 dark:text-teal-400">
              {inspectedCount} / {totalZones} Zona
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {inspectedCount >= totalZones
              ? "Seluruh zona telah diperiksa minggu ini!"
              : `${totalZones - inspectedCount} zona belum diperiksa minggu ini.`}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Streak Kepatuhan Mingguan</CardDescription>
            <CardTitle className="flex items-center gap-2 font-mono text-2xl font-extrabold text-amber-600 dark:text-amber-400">
              <Flame className="h-6 w-6" aria-hidden="true" />
              <span>{streak} Minggu</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Jumlah minggu berturut-turut dengan cakupan inspeksi 100%.
          </CardContent>
        </Card>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-400 bg-red-50 px-4 py-3 text-sm font-semibold text-red-900"
        >
          {error}
        </div>
      )}

      {/* Zone Checklist */}
      <div className="space-y-3">
        {rows.map((row) => {
          const isSaving = savingZone === row.zoneId;
          const curr = row.currentInspection;

          return (
            <Card key={row.zoneId}>
              <CardContent className="flex flex-col gap-4 pt-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <ClipboardCheck className="h-4 w-4 text-amber-600" aria-hidden="true" />
                    <h3 className="text-base font-extrabold text-foreground">{row.zoneName}</h3>
                    {curr ? (
                      <Badge variant={curr.result === "aman" ? "safe" : "warning"}>
                        {curr.result === "aman" ? "Aman" : "Ada Temuan"}
                      </Badge>
                    ) : (
                      <Badge variant="outline">Belum Diperiksa</Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                    {row.riskTypes.map((rt) => (
                      <span
                        key={rt}
                        className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium"
                      >
                        {HAZARD_META[rt as keyof typeof HAZARD_META]?.shortLabel ?? rt}
                      </span>
                    ))}
                    {curr && (
                      <span>
                        • Diperiksa {formatJakartaDateTime(curr.inspectedAt)} WIB
                      </span>
                    )}
                    {curr?.linkedReportId && (
                      <Link
                        href={`/laporan/${curr.linkedReportId}`}
                        className="font-semibold text-amber-700 hover:underline dark:text-amber-400"
                      >
                        • Lihat Laporan Terkait
                      </Link>
                    )}
                  </div>

                  {/* 4-week mini history */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      4 Minggu:
                    </span>
                    {row.recentWeeks.map((rw) => (
                      <span
                        key={rw.weekKey}
                        title={`${rw.weekKey}: ${rw.result ?? "Belum diperiksa"}`}
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          rw.result === "aman"
                            ? "bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
                            : rw.result === "temuan"
                              ? "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
                              : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {rw.weekKey.split("-")[1]}{" "}
                        {rw.result === "aman" ? "✓" : rw.result === "temuan" ? "!" : "—"}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Input
                    value={notesByZone[row.zoneId] ?? curr?.notes ?? ""}
                    onChange={(e) =>
                      setNotesByZone((prev) => ({ ...prev, [row.zoneId]: e.target.value }))
                    }
                    placeholder="Catatan singkat inspeksi..."
                    aria-label={`Catatan inspeksi ${row.zoneName}`}
                    className="h-10 sm:w-56"
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="default"
                      disabled={isSaving}
                      onClick={() => submitInspection(row.zoneId, "aman")}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Tandai Aman</span>
                    </Button>
                    <Link
                      href={`/lapor?zona=${encodeURIComponent(
                        row.zoneSlug
                      )}&inspeksiWeek=${encodeURIComponent(currentWeekKey)}`}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-amber-500/60 bg-amber-50 px-3 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200"
                    >
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      <span>Catat Temuan</span>
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
