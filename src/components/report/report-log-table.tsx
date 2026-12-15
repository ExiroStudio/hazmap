"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Download, Printer, Search } from "lucide-react";
import { SlaBadge } from "@/components/report/sla-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import type { ReportListItem } from "@/lib/db/queries/reports";
import {
  CATEGORY_META,
  HAZARD_META,
  REPORT_CATEGORIES,
  REPORT_STATUSES,
  SOURCE_LABELS,
  STATUS_LABELS,
  VERIFICATION_LABELS,
  VERIFICATION_STATUSES,
  type ReportCategory,
  type ReportSource,
  type UserRole,
  type VerificationStatus,
} from "@/lib/domain/constants";
import { ESCALATION_MATRIX, formatJakartaDateTime } from "@/lib/domain/escalation";
import { canViewReporterIdentity } from "@/lib/domain/reporter";

interface ReportLogTableProps {
  initialItems: ReportListItem[];
  zones: Array<{ id: string; slug: string; name: string }>;
  initialSla?: string;
  viewerRole: UserRole;
}

const VERIFY_BADGE_VARIANT: Record<VerificationStatus, "outline" | "safe" | "destructive" | "warning"> = {
  belum_diverifikasi: "outline",
  terverifikasi: "safe",
  tidak_terbukti: "destructive",
  perlu_info: "warning",
};

export function ReportLogTable({
  initialItems,
  zones,
  initialSla = "all",
  viewerRole,
}: ReportLogTableProps) {
  const [zone, setZone] = useState("all");
  const [category, setCategory] = useState("all");
  const [level, setLevel] = useState("all");
  const [status, setStatus] = useState("all");
  const [sla, setSla] = useState(initialSla);
  const [verification, setVerification] = useState("all");
  const [reviewTab, setReviewTab] = useState<"all" | "review">("all");
  const [query, setQuery] = useState("");
  const showIdentity = canViewReporterIdentity(viewerRole);

  const reviewCount = useMemo(
    () => initialItems.filter((i) => i.needsManualReview).length,
    [initialItems]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialItems.filter((item) => {
      if (reviewTab === "review" && !item.needsManualReview) return false;
      if (zone !== "all" && item.zoneSlug !== zone) return false;
      if (category !== "all" && item.category !== category) return false;
      if (level !== "all" && item.escalationLevel !== level) return false;
      if (status !== "all" && item.status !== status) return false;
      if (sla !== "all" && item.slaState !== sla) return false;
      if (verification !== "all" && item.verificationStatus !== verification) return false;
      if (q) {
        const hay = `${item.code} ${item.publicCode ?? ""} ${item.title} ${item.zoneName} ${
          showIdentity ? item.reporterName : ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    initialItems,
    reviewTab,
    zone,
    category,
    level,
    status,
    sla,
    verification,
    query,
    showIdentity,
  ]);

  const csvHref = useMemo(() => {
    const params = new URLSearchParams({
      format: "csv",
      zone,
      category,
      level,
      status,
      sla,
      verification,
      reviewOnly: reviewTab === "review" ? "true" : "false",
      q: query,
    });
    return `/api/reports?${params.toString()}`;
  }, [zone, category, level, status, sla, verification, reviewTab, query]);

  return (
    <div className="space-y-4">
      {/* Tabs: Semua vs Perlu Ditinjau */}
      <div className="no-print flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant={reviewTab === "all" ? "default" : "outline"}
          onClick={() => setReviewTab("all")}
        >
          Semua Laporan ({initialItems.length})
        </Button>
        <Button
          type="button"
          size="sm"
          variant={reviewTab === "review" ? "default" : "outline"}
          onClick={() => setReviewTab("review")}
        >
          Perlu Ditinjau ({reviewCount})
        </Button>
      </div>

      {/* Filter & Export Bar */}
      <Card className="no-print">
        <CardContent className="space-y-3 pt-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-3.5 left-3 h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  showIdentity
                    ? "Cari kode (HZ-...), kode pelacak, judul, zona, atau pelapor..."
                    : "Cari kode (HZ-...), judul, atau zona..."
                }
                className="pl-9"
                aria-label="Cari laporan"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={csvHref}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Ekspor CSV</span>
              </a>
              <Button
                type="button"
                variant="outline"
                size="default"
                onClick={() => window.print()}
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>Cetak Buku Log</span>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Select value={zone} onChange={(e) => setZone(e.target.value)} aria-label="Filter zona">
              <option value="all">Semua Zona</option>
              {zones.map((z) => (
                <option key={z.id} value={z.slug}>
                  {z.name}
                </option>
              ))}
            </Select>

            <Select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter kategori"
            >
              <option value="all">Semua Kategori</option>
              {REPORT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].label}
                </option>
              ))}
            </Select>

            <Select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              aria-label="Filter tingkat"
            >
              <option value="all">Semua Tingkat</option>
              {Object.values(ESCALATION_MATRIX).map((m) => (
                <option key={m.level} value={m.level}>
                  {m.categoryLabel}
                </option>
              ))}
            </Select>

            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              aria-label="Filter status"
            >
              <option value="all">Semua Status</option>
              {REPORT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </Select>

            <Select
              value={verification}
              onChange={(e) => setVerification(e.target.value)}
              aria-label="Filter verifikasi"
            >
              <option value="all">Semua Verifikasi</option>
              {VERIFICATION_STATUSES.map((v) => (
                <option key={v} value={v}>
                  {VERIFICATION_LABELS[v]}
                </option>
              ))}
            </Select>

            <Select value={sla} onChange={(e) => setSla(e.target.value)} aria-label="Filter SLA">
              <option value="all">Semua SLA</option>
              <option value="overdue">Lewat SLA (Overdue)</option>
              <option value="due_soon">Mendesak (Due Soon)</option>
              <option value="on_track">Sesuai Target</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
        <span>
          Menampilkan <strong className="text-foreground">{filtered.length}</strong> dari{" "}
          {initialItems.length} laporan
        </span>
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/60 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Kode</th>
              <th className="px-4 py-3">Temuan / Insiden</th>
              <th className="px-4 py-3">Zona</th>
              <th className="px-4 py-3">Kategori &amp; Tingkat</th>
              <th className="px-4 py-3">{showIdentity ? "Pelapor & Waktu" : "Waktu Lapor"}</th>
              <th className="px-4 py-3">Status &amp; Verifikasi</th>
              <th className="px-4 py-3">SLA</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                  Tidak ada laporan yang cocok dengan filter.
                </td>
              </tr>
            ) : (
              filtered.map((item) => (
                <tr key={item.id} className="transition-colors hover:bg-muted/30">
                  <td className="px-4 py-3 align-top font-mono text-xs font-bold">
                    <Link
                      href={`/laporan/${item.id}`}
                      className="text-amber-700 hover:underline dark:text-amber-400"
                    >
                      {item.code}
                    </Link>
                    {item.needsManualReview && (
                      <div className="mt-1">
                        <Badge variant="warning">Perlu Tinjau</Badge>
                      </div>
                    )}
                  </td>
                  <td className="max-w-xs px-4 py-3 align-top">
                    <Link
                      href={`/laporan/${item.id}`}
                      className="font-semibold text-foreground hover:text-amber-700 dark:hover:text-amber-400"
                    >
                      {item.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Bahaya: {HAZARD_META[item.hazardType as keyof typeof HAZARD_META]?.label ?? item.hazardType} •{" "}
                      {SOURCE_LABELS[item.source as ReportSource] ?? item.source}
                    </p>
                  </td>
                  <td className="px-4 py-3 align-top text-xs font-medium">{item.zoneName}</td>
                  <td className="px-4 py-3 align-top text-xs">
                    <div className="font-semibold text-foreground">
                      {CATEGORY_META[item.category as ReportCategory]?.label ?? item.category}
                    </div>
                    <div className="text-muted-foreground">
                      {ESCALATION_MATRIX[item.escalationLevel]?.categoryLabel}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top text-xs">
                    {showIdentity && (
                      <div className="font-medium text-foreground">{item.reporterName}</div>
                    )}
                    <div className="text-muted-foreground">
                      {formatJakartaDateTime(item.reportedAt)}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="flex flex-col items-start gap-1">
                      <Badge variant={item.status === "selesai" ? "safe" : "outline"}>
                        {STATUS_LABELS[item.status]}
                      </Badge>
                      <Badge variant={VERIFY_BADGE_VARIANT[item.verificationStatus]}>
                        {VERIFICATION_LABELS[item.verificationStatus]}
                      </Badge>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <SlaBadge
                      slaState={item.slaState}
                      dueAt={item.dueAt}
                      escalationLevel={item.escalationLevel}
                      status={item.status}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="space-y-3 md:hidden">
        {filtered.map((item) => (
          <Link
            key={item.id}
            href={`/laporan/${item.id}`}
            className="block rounded-xl border border-border bg-card p-4 transition-colors hover:border-amber-500/50"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400">
                {item.code}
              </span>
              <SlaBadge
                slaState={item.slaState}
                dueAt={item.dueAt}
                escalationLevel={item.escalationLevel}
                status={item.status}
              />
            </div>
            <p className="mt-1.5 text-sm font-bold text-foreground">{item.title}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Badge variant={VERIFY_BADGE_VARIANT[item.verificationStatus]}>
                {VERIFICATION_LABELS[item.verificationStatus]}
              </Badge>
              {item.needsManualReview && <Badge variant="warning">Perlu Tinjau</Badge>}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {item.zoneName} • {STATUS_LABELS[item.status]} •{" "}
              {formatJakartaDateTime(item.reportedAt)}
            </p>
          </Link>
        ))}
      </div>
    </div>
  );
}
