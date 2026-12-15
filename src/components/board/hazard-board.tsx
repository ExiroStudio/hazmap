"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Camera, Plus, StickyNote } from "lucide-react";
import { OverdueBanner } from "@/components/report/overdue-banner";
import { SlaBadge } from "@/components/report/sla-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import type { OverdueAlertItem } from "@/lib/db/queries/map";
import type { ReportListItem } from "@/lib/db/queries/reports";
import {
  HAZARD_META,
  HAZARD_TYPES,
  REPORT_STATUSES,
  STATUS_LABELS,
  VERIFICATION_LABELS,
  type ExtendedHazardType,
  type ReportStatus,
  type UserRole,
} from "@/lib/domain/constants";

interface HazardBoardProps {
  items: ReportListItem[];
  zones: Array<{ id: string; slug: string; name: string }>;
  overdueAlerts: OverdueAlertItem[];
  reporterName: string;
  userRole: UserRole;
}

export function HazardBoard({
  items,
  zones,
  overdueAlerts,
  reporterName,
  userRole,
}: HazardBoardProps) {
  const router = useRouter();
  const canManage = userRole !== "teknisi";

  const [title, setTitle] = useState("");
  const [zoneSlug, setZoneSlug] = useState(zones[0]?.slug ?? "area-ganti-oli");
  const [hazardType, setHazardType] = useState<ExtendedHazardType>("lantai_licin");
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const map = new Map<ReportStatus, ReportListItem[]>();
    for (const s of REPORT_STATUSES) map.set(s, []);
    for (const item of items) {
      map.get(item.status)?.push(item);
    }
    return map;
  }, [items]);

  async function addQuickCard(e: React.FormEvent) {
    e.preventDefault();
    if (title.trim().length < 3) {
      setError("Judul temuan harian minimal 3 karakter.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("title", title.trim());
      fd.append("category", "kondisi_tidak_aman");
      fd.append("escalationLevel", "bahaya_hampir_celaka");
      fd.append("hazardType", hazardType);
      fd.append("zoneSlug", zoneSlug);
      fd.append("reporterName", reporterName);
      fd.append("chronology", `${title.trim()} (ditempel via Papan Bahaya harian).`);
      fd.append("hasVictim", "false");
      fd.append("source", "board");
      if (photo) fd.append("photos", photo);

      const res = await fetch("/api/reports", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menempel kartu temuan.");
        return;
      }
      setTitle("");
      setPhoto(null);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function moveStatus(reportId: string, nextStatus: ReportStatus) {
    const res = await fetch(`/api/reports/${reportId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: nextStatus,
        closeReason:
          nextStatus === "selesai" ? "Diselesaikan melalui tinjauan Papan Bahaya." : undefined,
      }),
    });
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Gagal memindahkan status.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <OverdueBanner alerts={overdueAlerts} />

      {/* Quick Daily Card Form */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <StickyNote className="h-5 w-5 text-amber-600" aria-hidden="true" />
            <CardTitle>Tempel Kartu Temuan Harian</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={addQuickCard} className="space-y-3">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-400 bg-red-50 px-3 py-2 text-xs font-semibold text-red-900"
              >
                {error}
              </div>
            )}
            <div className="grid gap-2.5 md:grid-cols-[1.6fr_1fr_1fr_auto_auto]">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Judul temuan cepat (mis. Tumpahan oli dekat pit 2)..."
                aria-label="Judul kartu temuan harian"
                required
              />
              <Select
                value={zoneSlug}
                onChange={(e) => setZoneSlug(e.target.value)}
                aria-label="Zona temuan"
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.slug}>
                    {z.name}
                  </option>
                ))}
              </Select>
              <Select
                value={hazardType}
                onChange={(e) => setHazardType(e.target.value as ExtendedHazardType)}
                aria-label="Jenis bahaya"
              >
                {HAZARD_TYPES.map((h) => (
                  <option key={h} value={h}>
                    {HAZARD_META[h].label}
                  </option>
                ))}
              </Select>
              <label className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-input bg-card px-3 text-xs font-semibold hover:bg-muted">
                <Camera className="h-4 w-4 text-amber-600" aria-hidden="true" />
                <span>{photo ? "1 Foto" : "Foto"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
              </label>
              <Button type="submit" disabled={submitting} className="h-11">
                <Plus className="h-4 w-4" />
                <span>{submitting ? "Menempel..." : "Tempel Kartu"}</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Kanban Columns */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        {REPORT_STATUSES.map((status) => {
          const list = grouped.get(status) ?? [];
          const displayList = status === "selesai" ? list.slice(0, 8) : list;
          return (
            <div
              key={status}
              className="flex flex-col rounded-xl border border-border bg-muted/35 p-3"
            >
              <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
                <h2 className="text-sm font-extrabold text-foreground">
                  {STATUS_LABELS[status]}
                </h2>
                <Badge variant={status === "selesai" ? "safe" : "outline"}>
                  {list.length}
                </Badge>
              </div>

              <div className="space-y-2.5">
                {displayList.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    Kosong
                  </p>
                ) : (
                  displayList.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-border bg-card p-3 shadow-2xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <Link
                          href={`/laporan/${item.id}`}
                          className="font-mono text-[11px] font-bold text-amber-700 hover:underline dark:text-amber-400"
                        >
                          {item.code}
                        </Link>
                        <SlaBadge
                          slaState={item.slaState}
                          dueAt={item.dueAt}
                          escalationLevel={item.escalationLevel}
                          status={item.status}
                          showCountdown={false}
                        />
                      </div>

                      <Link
                        href={`/laporan/${item.id}`}
                        className="block text-xs font-bold leading-snug text-foreground hover:text-amber-700 dark:hover:text-amber-400"
                      >
                        {item.title}
                      </Link>

                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
                        <span>{item.zoneName}</span>
                        <span>{HAZARD_META[item.hazardType as keyof typeof HAZARD_META]?.shortLabel ?? item.hazardType}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        <Badge
                          variant={
                            item.verificationStatus === "terverifikasi"
                              ? "safe"
                              : item.verificationStatus === "tidak_terbukti"
                                ? "outline"
                                : item.verificationStatus === "perlu_info"
                                  ? "destructive"
                                  : "warning"
                          }
                          className="text-[10px]"
                        >
                          {VERIFICATION_LABELS[item.verificationStatus]}
                        </Badge>
                        {item.needsManualReview && (
                          <Badge variant="destructive" className="text-[10px]">
                            Perlu Tinjau
                          </Badge>
                        )}
                      </div>

                      {canManage && status !== "selesai" && (
                        <Select
                          aria-label={`Pindahkan status ${item.code}`}
                          value={item.status}
                          onChange={(e) =>
                            moveStatus(item.id, e.target.value as ReportStatus)
                          }
                          className="h-8 text-[11px]"
                        >
                          {REPORT_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              → {STATUS_LABELS[s]}
                            </option>
                          ))}
                        </Select>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
