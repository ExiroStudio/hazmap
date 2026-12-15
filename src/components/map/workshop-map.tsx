"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  MapPin,
  PlusCircle,
  QrCode,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { WorkshopFloorSvg } from "@/components/map/workshop-floor-svg";
import { OverdueBanner } from "@/components/report/overdue-banner";
import { SlaBadge } from "@/components/report/sla-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import {
  HAZARD_META,
  HAZARD_TYPES,
  REPORT_STATUSES,
  STATUS_LABELS,
  VERIFICATION_LABELS,
} from "@/lib/domain/constants";
import { formatJakartaDateTime } from "@/lib/domain/escalation";
import type { MapFilters, WorkshopMapPayload } from "@/lib/db/queries/map";

interface WorkshopMapProps {
  initialData: WorkshopMapPayload;
}

export function WorkshopMap({ initialData }: WorkshopMapProps) {
  const [data, setData] = useState<WorkshopMapPayload>(initialData);
  const [filters, setFilters] = useState<MapFilters>({
    range: "30d",
    hazard: "all",
    status: "open",
  });
  const [selectedSlug, setSelectedSlug] = useState<string>(
    initialData.zones.find((z) => z.heat.tier === "kritis")?.slug ??
      initialData.zones[0]?.slug ??
      "lift-2"
  );
  const [zoom, setZoom] = useState<number>(1);
  const [sidePanel, setSidePanel] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pingingSlugs, setPingingSlugs] = useState<string[]>([]);
  const lastReportTimesRef = useRef<Map<string, number>>(
    new Map(
      initialData.zones.map((z) => [z.slug, z.latestReportedAt ?? 0])
    )
  );

  const fetchMap = useCallback(async (activeFilters: MapFilters, isPoll = false) => {
    setRefreshing(true);
    try {
      const qs = new URLSearchParams({
        range: activeFilters.range ?? "30d",
        hazard: activeFilters.hazard ?? "all",
        status: activeFilters.status ?? "open",
      });
      const res = await fetch(`/api/zones/map?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const next: WorkshopMapPayload = await res.json();

      // Detect zones with newer reports to trigger ping animation during background polling
      if (isPoll) {
        const newlyPinged: string[] = [];
        for (const z of next.zones) {
          const prevTs = lastReportTimesRef.current.get(z.slug) ?? 0;
          const currTs = z.latestReportedAt ?? 0;
          if (currTs > prevTs) {
            newlyPinged.push(z.slug);
            lastReportTimesRef.current.set(z.slug, currTs);
          }
        }
        if (newlyPinged.length > 0) {
          setPingingSlugs(newlyPinged);
          setTimeout(() => setPingingSlugs([]), 4500);
        }
      } else {
        for (const z of next.zones) {
          lastReportTimesRef.current.set(z.slug, z.latestReportedAt ?? 0);
        }
      }

      setData(next);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      fetchMap(filters, true);
    }, 15_000);
    return () => clearInterval(timer);
  }, [fetchMap, filters]);

  function updateFilter<K extends keyof MapFilters>(key: K, value: MapFilters[K]) {
    const next = { ...filters, [key]: value };
    setFilters(next);
    fetchMap(next, false);
  }

  const selectedZone = useMemo(
    () => data.zones.find((z) => z.slug === selectedSlug) ?? data.zones[0],
    [data.zones, selectedSlug]
  );

  return (
    <div className="space-y-5">
      <OverdueBanner alerts={data.overdueAlerts} />

      {/* Top Controls & Summary */}
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-lg bg-muted px-3 py-1.5">
            <span className="text-xs text-muted-foreground">Laporan Terbuka: </span>
            <span className="font-mono text-sm font-extrabold text-foreground">
              {data.totals.openReports}
            </span>
          </div>
          <div className="rounded-lg bg-red-50 px-3 py-1.5 dark:bg-red-950/40">
            <span className="text-xs text-red-700 dark:text-red-300">Lewat SLA: </span>
            <span className="font-mono text-sm font-extrabold text-red-700 dark:text-red-300">
              {data.totals.overdueReports}
            </span>
          </div>
          <div className="rounded-lg bg-amber-50 px-3 py-1.5 dark:bg-amber-950/40">
            <span className="text-xs text-amber-800 dark:text-amber-300">Zona Panas: </span>
            <span className="font-mono text-sm font-extrabold text-amber-800 dark:text-amber-300">
              {data.totals.hotZones}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4 lg:flex lg:flex-wrap lg:items-center">
          <Select
            aria-label="Filter rentang waktu"
            value={filters.range}
            onChange={(e) =>
              updateFilter("range", e.target.value as MapFilters["range"])
            }
            className="h-9 text-xs"
          >
            <option value="today">Hari Ini</option>
            <option value="7d">7 Hari Terakhir</option>
            <option value="30d">30 Hari Terakhir</option>
            <option value="all">Semua Waktu</option>
          </Select>

          <Select
            aria-label="Filter jenis bahaya"
            value={filters.hazard}
            onChange={(e) => updateFilter("hazard", e.target.value)}
            className="h-9 text-xs"
          >
            <option value="all">Semua Bahaya</option>
            {HAZARD_TYPES.map((h) => (
              <option key={h} value={h}>
                {HAZARD_META[h].label}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter status laporan"
            value={filters.status}
            onChange={(e) => updateFilter("status", e.target.value)}
            className="h-9 text-xs"
          >
            <option value="open">Belum Selesai (Aktif)</option>
            <option value="all">Semua Status</option>
            {REPORT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </Select>

          <div className="flex flex-wrap items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.2).toFixed(1))))}
              aria-label="Perkecil denah"
            >
              <ZoomOut className="h-4 w-4" />
            </Button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title="Reset zoom 100%"
              className="h-9 rounded-lg border border-border bg-card px-2 font-mono text-xs font-semibold text-muted-foreground hover:bg-muted cursor-pointer"
            >
              {Math.round(zoom * 100)}%
            </button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(1))))}
              aria-label="Perbesar denah"
            >
              <ZoomIn className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="hidden h-9 xl:inline-flex"
              onClick={() => setSidePanel((v) => !v)}
            >
              <span>{sidePanel ? "Denah Lebar Penuh" : "Panel Samping"}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9"
              onClick={() => fetchMap(filters)}
              disabled={refreshing}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span>Segarkan</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Main Blueprint Map + Zone Drawer */}
      <div
        className={
          sidePanel
            ? "grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start"
            : "space-y-5"
        }
      >
        <WorkshopFloorSvg
          zones={data.zones}
          selectedSlug={selectedZone?.slug ?? null}
          pingingSlugs={pingingSlugs}
          onSelectZone={(slug) => setSelectedSlug(slug)}
          zoom={zoom}
        />

        {selectedZone && (
          <Card className={sidePanel ? "xl:sticky xl:top-20" : ""}>
            <CardHeader className="border-b border-border pb-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-amber-600" aria-hidden="true" />
                    <span className="font-mono text-xs font-semibold text-muted-foreground">
                      /{selectedZone.slug}
                    </span>
                  </div>
                  <CardTitle className="mt-1 text-lg">{selectedZone.name}</CardTitle>
                </div>
                <Badge
                  variant={
                    selectedZone.heat.tier === "kritis"
                      ? "destructive"
                      : selectedZone.heat.tier === "waspada"
                        ? "warning"
                        : "safe"
                  }
                >
                  {selectedZone.heat.tierLabel} (Skor {selectedZone.heat.score})
                </Badge>
              </div>
              <CardDescription>{selectedZone.description}</CardDescription>

              <div className="flex flex-wrap gap-1.5 pt-2">
                {selectedZone.riskTypes.length > 0 ? (
                  selectedZone.riskTypes.map((rt) => (
                    <Badge key={rt} variant="outline">
                      {HAZARD_META[rt as keyof typeof HAZARD_META]?.label ?? rt}
                    </Badge>
                  ))
                ) : (
                  <Badge variant="outline">Area Koordinasi / Dukungan</Badge>
                )}
                <Badge
                  variant={
                    selectedZone.inspectionStatus === "aman"
                      ? "safe"
                      : selectedZone.inspectionStatus === "temuan"
                        ? "warning"
                        : "outline"
                  }
                >
                  Inspeksi {data.weekKey}:{" "}
                  {selectedZone.inspectionStatus === "aman"
                    ? "Aman"
                    : selectedZone.inspectionStatus === "temuan"
                      ? "Ada Temuan"
                      : "Belum Diperiksa"}
                </Badge>
              </div>

              <div className={sidePanel ? "flex flex-wrap gap-2 pt-3" : "flex flex-wrap gap-2 pt-3 sm:max-w-md"}>
                <Link
                  href={`/lapor?zona=${encodeURIComponent(selectedZone.slug)}`}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 text-xs font-bold text-white transition-colors hover:bg-amber-700"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Lapor di Zona Ini</span>
                </Link>
                <Link
                  href={`/zona/qr?zona=${encodeURIComponent(selectedZone.slug)}`}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  <span>QR Zona</span>
                </Link>
              </div>
            </CardHeader>

            <CardContent className="max-h-[430px] space-y-3 overflow-y-auto pt-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Laporan di Zona ({selectedZone.reports.length})
                </h4>
              </div>

              {selectedZone.reports.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
                  Tidak ada laporan yang cocok dengan filter di zona ini.
                </div>
              ) : (
                <div className={sidePanel ? "space-y-3" : "grid gap-3 md:grid-cols-2 xl:grid-cols-3"}>
                  {selectedZone.reports.map((rep) => (
                    <Link
                      key={rep.id}
                      href={`/laporan/${rep.id}`}
                      className="block rounded-lg border border-border bg-background p-3 transition-colors hover:border-amber-500/60 hover:bg-muted/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-muted-foreground">
                          {rep.code}
                        </span>
                        <SlaBadge
                          slaState={rep.slaState}
                          dueAt={rep.dueAt}
                          escalationLevel={rep.escalationLevel}
                          status={rep.status}
                        />
                      </div>
                      <p className="mt-1.5 text-sm font-semibold leading-snug text-foreground">
                        {rep.title}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={
                            rep.verificationStatus === "terverifikasi"
                              ? "safe"
                              : rep.verificationStatus === "tidak_terbukti"
                                ? "outline"
                                : rep.verificationStatus === "perlu_info"
                                  ? "destructive"
                                  : "warning"
                          }
                          className="text-[10px]"
                        >
                          {VERIFICATION_LABELS[rep.verificationStatus]}
                        </Badge>
                        {rep.needsManualReview && (
                          <Badge variant="destructive" className="text-[10px]">
                            Perlu Tinjau
                          </Badge>
                        )}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                        <span>
                          {STATUS_LABELS[rep.status]} • {formatJakartaDateTime(rep.reportedAt)}
                        </span>
                        <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700 dark:text-amber-400">
                          Detail <ArrowRight className="h-3 w-3" />
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}

              {selectedZone.heat.overdueCount > 0 && (
                <div className="flex items-center gap-2 rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-800 dark:bg-red-950/50 dark:text-red-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    Zona ini memiliki {selectedZone.heat.overdueCount} laporan melewati batas SLA.
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
