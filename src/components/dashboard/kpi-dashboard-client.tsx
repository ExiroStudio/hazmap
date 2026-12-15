"use client";

import { useState, useSyncExternalStore } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CheckCircle2,
  Flame,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  XCircle,
} from "lucide-react";
import { OverdueBanner } from "@/components/report/overdue-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { WeeklySummaryResult } from "@/lib/ai/schemas";
import type { DashboardPayload } from "@/lib/db/queries/dashboard";
import { CONTROL_LEVEL_META } from "@/lib/domain/constants";

interface KpiDashboardClientProps {
  data: DashboardPayload;
}

const HIERARCHY_COLORS = ["#0F766E", "#D97706", "#334155"];

export function KpiDashboardClient({ data }: KpiDashboardClientProps) {
  const { kpi, weeklyCategories, zoneCounts, overdueAlerts, cachedWeeklySummary, aiEnabled } =
    data;

  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const [weeklySummary, setWeeklySummary] = useState<WeeklySummaryResult | null>(
    cachedWeeklySummary
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);

  async function refreshSummary(force: boolean) {
    setAiLoading(true);
    setAiMessage(null);
    try {
      const res = await fetch("/api/ai/weekly-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const json = await res.json();
      if (!json.ok) {
        setAiMessage(json.error || "Ringkasan AI sedang tidak tersedia.");
        return;
      }
      setWeeklySummary(json.summary);
    } catch {
      setAiMessage("Gagal memuat ringkasan mingguan AI.");
    } finally {
      setAiLoading(false);
    }
  }

  const slaPieData = [
    { name: "Tepat Waktu (Aktif)", value: kpi.slaCompliance.onTrack, color: "#0F766E" },
    { name: "Mendesak", value: kpi.slaCompliance.dueSoon, color: "#D97706" },
    { name: "Lewat SLA", value: kpi.slaCompliance.overdue, color: "#DC2626" },
    { name: "Tuntas Tepat Waktu", value: kpi.slaCompliance.closedOnTime, color: "#14B8A6" },
    { name: "Tuntas Terlambat", value: kpi.slaCompliance.closedLate, color: "#94A3B8" },
  ].filter((d) => d.value > 0);

  const hierarchyData = [
    {
      name: CONTROL_LEVEL_META.eliminasi.label,
      jumlah: kpi.hierarchyDistribution.eliminasi,
    },
    {
      name: CONTROL_LEVEL_META.rekayasa_teknis.label,
      jumlah: kpi.hierarchyDistribution.rekayasa_teknis,
    },
    {
      name: CONTROL_LEVEL_META.administratif_apd.label,
      jumlah: kpi.hierarchyDistribution.administratif_apd,
    },
  ];

  return (
    <div className="space-y-6">
      <OverdueBanner alerts={overdueAlerts} />

      {/* 3 Big KPI Cards per Slide Section 2.9 */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-2 border-[#111827]/15 dark:border-slate-700">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                KPI 1 • Target: 0
              </span>
              <Badge variant={kpi.fatalAchieved ? "safe" : "destructive"}>
                {kpi.fatalAchieved ? "Tercapai" : "Perlu Perhatian"}
              </Badge>
            </div>
            <CardTitle className="text-base">Kecelakaan Berat / Fatal</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-5xl font-black tracking-tight text-foreground">
                {kpi.fatalCount}
              </span>
              <span className="text-sm font-semibold text-muted-foreground">
                kasus tercatat ({kpi.fatalOpenCount} aktif)
              </span>
            </div>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {kpi.fatalAchieved ? (
                <CheckCircle2 className="h-4 w-4 text-teal-600" />
              ) : (
                <XCircle className="h-4 w-4 text-red-600" />
              )}
              <span>Batas lapor Disnaker &lt; 2 × 24 jam (Permenaker 03/MEN/1998)</span>
            </p>
          </CardContent>
        </Card>

        <Card className="border-2 border-[#111827]/15 dark:border-slate-700">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                KPI 2 • Target: 100%
              </span>
              <Badge variant={kpi.followedUpAchieved ? "safe" : "warning"}>
                {kpi.followedUpAchieved ? "Tercapai" : "Berjalan"}
              </Badge>
            </div>
            <CardTitle className="text-base">Temuan Ditindaklanjuti</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-5xl font-black tracking-tight text-amber-600 dark:text-amber-400">
                {kpi.followedUpPercent}%
              </span>
              <span className="text-sm font-semibold text-muted-foreground">
                ({kpi.followedUpCount}/{kpi.totalReports} laporan)
              </span>
            </div>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Target className="h-4 w-4 text-amber-600" />
              <span>
                Rata-rata waktu tutup:{" "}
                <strong>{kpi.avgCloseHours !== null ? `${kpi.avgCloseHours} jam` : "—"}</strong>
              </span>
            </p>
          </CardContent>
        </Card>

        <Card className="border-2 border-[#111827]/15 dark:border-slate-700">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                KPI 3 • Target: 1×/Minggu
              </span>
              <Badge variant={kpi.inspectionAchieved ? "safe" : "warning"}>
                {kpi.inspectionAchieved ? "Tercapai" : "Belum Lengkap"}
              </Badge>
            </div>
            <CardTitle className="text-base">Inspeksi Rutin Mingguan</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-5xl font-black tracking-tight text-teal-700 dark:text-teal-400">
                {kpi.inspectionPercent}%
              </span>
              <span className="text-sm font-semibold text-muted-foreground">
                ({kpi.inspectedZonesThisWeek}/{kpi.totalZones} zona • {kpi.currentWeekKey})
              </span>
            </div>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Flame className="h-4 w-4 text-amber-600" />
              <span>
                Streak penuh: <strong>{kpi.inspectionStreak} minggu berturut-turut</strong>
              </span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Ringkasan Verifikasi Lapangan */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-bold uppercase tracking-wider">
              Laporan Terverifikasi
            </CardDescription>
            <CardTitle className="text-base">Kepastian Kondisi Lapangan</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-4xl font-black text-teal-700 dark:text-teal-400">
                {kpi.verification.verified}
              </span>
              <span className="text-xs font-semibold text-muted-foreground">
                ({kpi.verification.verifiedPercent}% dari {kpi.verification.total} laporan)
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Belum diverifikasi: <strong>{kpi.verification.unverified}</strong> • Perlu info:{" "}
              <strong>{kpi.verification.needsInfo}</strong>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-bold uppercase tracking-wider">
              Menunggu Verifikasi &amp; SLA
            </CardDescription>
            <CardTitle className="text-base">Antrean Pemeriksaan Petugas</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-4xl font-black text-amber-700 dark:text-amber-400">
                {kpi.verification.unverified + kpi.verification.needsInfo}
              </span>
              <span className="text-xs font-semibold text-muted-foreground">laporan terbuka</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Lewat SLA:{" "}
              <strong className="text-red-700 dark:text-red-400">
                {kpi.verification.awaitingVerificationOverdue}
              </strong>{" "}
              • Mendekati batas: <strong>{kpi.verification.awaitingVerificationDueSoon}</strong>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-bold uppercase tracking-wider">
              Rasio Tidak Terbukti
            </CardDescription>
            <CardTitle className="text-base">Arsip Pemeriksaan Negatif</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-4xl font-black text-foreground">
                {kpi.verification.disprovenPercent}%
              </span>
              <span className="text-xs font-semibold text-muted-foreground">
                ({kpi.verification.disproven} dari {kpi.verification.total})
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Disimpan beserta catatan lapangan, tidak dihitung pada beban risiko peta.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Ringkasan Mingguan AI */}
      <Card className="border-teal-500/30">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-600" aria-hidden="true" />
              <div>
                <CardTitle>Ringkasan Mingguan untuk Kepala Bengkel (AI)</CardTitle>
                <CardDescription>
                  Disusun dari statistik agregat minggu {kpi.currentWeekKey} tanpa identitas pelapor.
                </CardDescription>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={aiLoading || !aiEnabled}
              onClick={() => refreshSummary(true)}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${aiLoading ? "animate-spin" : ""}`} />
              <span>{aiLoading ? "Menyusun..." : "Perbarui"}</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {aiMessage && (
            <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
              {aiMessage}
            </p>
          )}
          {weeklySummary ? (
            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <div className="space-y-3">
                <p className="text-sm leading-relaxed text-foreground">{weeklySummary.narasi}</p>
                <div className="rounded-lg bg-amber-50/70 p-3 text-xs dark:bg-amber-950/30">
                  <span className="font-bold text-amber-900 dark:text-amber-300">
                    Zona Perlu Perhatian Utama:{" "}
                  </span>
                  <span className="font-semibold text-foreground">
                    {weeklySummary.zona_perhatian}
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/40 p-3.5">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  3 Rekomendasi Prioritas
                </p>
                <ol className="list-decimal space-y-1.5 pl-4 text-xs font-medium text-foreground">
                  {weeklySummary.rekomendasi_prioritas.map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ol>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <span>
                {aiEnabled
                  ? "Ringkasan mingguan AI belum dibuat untuk minggu ini."
                  : "Layanan AI sedang nonaktif (AI_ENABLED=false atau kunci belum dikonfigurasi). Seluruh KPI dan grafik tetap berjalan dari data nyata."}
              </span>
              {aiEnabled && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={aiLoading}
                  onClick={() => refreshSummary(false)}
                >
                  Buat Ringkasan Minggu Ini
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Charts Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Laporan per Minggu &amp; Kategori</CardTitle>
            <CardDescription>Tren 5 minggu terakhir di seluruh area bengkel.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              {mounted && (
                <ResponsiveContainer width="100%" height={270} minWidth={200}>
                  <BarChart data={weeklyCategories}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                    <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="kondisi_tidak_aman"
                      name="Kondisi Tidak Aman"
                      stackId="a"
                      fill="#D97706"
                    />
                    <Bar
                      dataKey="tindakan_tidak_aman"
                      name="Tindakan Tidak Aman"
                      stackId="a"
                      fill="#F59E0B"
                    />
                    <Bar
                      dataKey="hampir_celaka"
                      name="Hampir Celaka"
                      stackId="a"
                      fill="#0F766E"
                    />
                    <Bar
                      dataKey="kecelakaan_kerja"
                      name="Kecelakaan Kerja"
                      stackId="a"
                      fill="#DC2626"
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Laporan per Zona Bengkel</CardTitle>
            <CardDescription>Total temuan dibandingkan dengan laporan yang masih terbuka.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              {mounted && (
                <ResponsiveContainer width="100%" height={270} minWidth={200}>
                  <BarChart data={zoneCounts} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis
                      type="category"
                      dataKey="zone"
                      width={120}
                      tick={{ fontSize: 10 }}
                    />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="total" name="Total" fill="#111827" radius={[0, 4, 4, 0]} />
                    <Bar dataKey="open" name="Terbuka" fill="#D97706" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Kepatuhan SLA Matriks</CardTitle>
            <CardDescription>Distribusi status tenggat laporan aktif dan selesai.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              {mounted && (
                <ResponsiveContainer width="100%" height={245} minWidth={200}>
                  <PieChart>
                    <Pie
                      data={slaPieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {slaPieData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-teal-700 dark:text-teal-400" />
              <CardTitle>Tindak Lanjut per Hierarki Pengendalian</CardTitle>
            </div>
            <CardDescription>
              Prioritas pengendalian: Eliminasi Bahaya → Rekayasa Teknis → Administratif &amp; APD.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              {mounted && (
                <ResponsiveContainer width="100%" height={245} minWidth={200}>
                  <BarChart data={hierarchyData}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="jumlah" name="Jumlah Tindak Lanjut" radius={[6, 6, 0, 0]}>
                      {hierarchyData.map((_, idx) => (
                        <Cell
                          key={idx}
                          fill={HIERARCHY_COLORS[idx % HIERARCHY_COLORS.length]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
