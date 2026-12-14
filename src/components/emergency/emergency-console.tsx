"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertOctagon,
  Check,
  CheckCircle2,
  Copy,
  FileWarning,
  PhoneCall,
  Printer,
  ShieldAlert,
} from "lucide-react";
import { SlaBadge } from "@/components/report/sla-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { formatJakartaDateTime } from "@/lib/domain/escalation";

interface EmergencyConsoleProps {
  contacts: {
    p3kPhone: string;
    leaderPhone: string;
    disnakerPhone: string;
  };
  zones: Array<{ id: string; slug: string; name: string }>;
  canMarkDisnaker: boolean;
}

interface GeneratedEmergency {
  reportId: string;
  code: string;
  dueAt: number;
  occurredAt: number;
  usedAi: boolean;
  draft: {
    ringkasan_resmi: string;
    naskah_telepon: string;
    poin_tindakan_segera: string[];
  };
}

const EMERGENCY_STEPS = [
  {
    step: "1",
    title: "Amankan Lokasi Segera",
    detail: "Hentikan kendaraan/lift, pasang pembatas, jauhkan teknisi lain dari area bahaya.",
  },
  {
    step: "2",
    title: "Matikan Sumber Bahaya",
    detail: "Putuskan saklar utama listrik, mesin las, kompresor, atau katup bahan bakar.",
  },
  {
    step: "3",
    title: "Panggil Petugas P3K & Pimpinan",
    detail: "Gunakan tombol telepon langsung di bawah untuk memanggil bantuan medis dan Kepala Bengkel.",
  },
  {
    step: "4",
    title: "Jangan Pindahkan Korban Berat",
    detail: "Kecuali ada ancaman langsung (api, ledakan, atau runtuhan), tunggu petugas medis.",
  },
];

function sanitizeTel(phone: string): string {
  return phone.replace(/[^+\d]/g, "");
}

export function EmergencyConsole({
  contacts,
  zones,
  canMarkDisnaker,
}: EmergencyConsoleProps) {
  const [zoneSlug, setZoneSlug] = useState(zones[0]?.slug ?? "lift-2");
  const [reporterName, setReporterName] = useState("");
  const [victimCondition, setVictimCondition] = useState("");
  const [summary, setSummary] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<GeneratedEmergency | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [disnakerMarked, setDisnakerMarked] = useState(false);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/emergency/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          zoneSlug,
          reporterName,
          victimCondition,
          summary,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyiapkan draf darurat.");
        return;
      }
      setGenerated(data);
      setDisnakerMarked(false);
    } catch {
      setError("Koneksi gagal. Segera hubungi nomor telepon darurat di atas!");
    } finally {
      setLoading(false);
    }
  }

  async function copyText(key: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 2000);
  }

  async function markReportedToDisnaker() {
    if (!generated) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/reports/${generated.reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markDisnakerReported: true }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error || "Gagal menandai pelaporan Disnaker.");
        return;
      }
      setDisnakerMarked(true);
    } catch {
      setError("Gagal menghubungi server untuk mencatat status Disnaker.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Urgent Header Banner */}
      <div className="rounded-2xl border-2 border-red-600 bg-red-600 p-5 text-white shadow-md">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertOctagon className="mt-0.5 h-8 w-8 shrink-0" aria-hidden="true" />
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight">
                MODE DARURAT K3 BENGKEL
              </h1>
              <p className="text-sm text-red-100">
                Batas wajib lapor kecelakaan berat/fatal ke Disnaker:{" "}
                <strong>&lt; 2 × 24 jam</strong> (Permenaker No. 03/MEN/1998).
              </p>
            </div>
          </div>
          <Badge className="w-fit bg-white text-red-700 font-extrabold">
            PRIORITAS SEGERA
          </Badge>
        </div>
      </div>

      {/* 1. Jalur Telepon Langsung */}
      <div className="grid gap-3 sm:grid-cols-3">
        <a
          href={`tel:${sanitizeTel(contacts.p3kPhone)}`}
          className="flex min-h-18 items-center gap-3 rounded-xl border-2 border-red-500 bg-card p-4 shadow-xs transition-colors hover:bg-red-50 dark:hover:bg-red-950/30"
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white">
            <PhoneCall className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-red-700 dark:text-red-400">
              Panggil Petugas P3K
            </p>
            <p className="font-mono text-base font-extrabold text-foreground">
              {contacts.p3kPhone}
            </p>
          </div>
        </a>

        <a
          href={`tel:${sanitizeTel(contacts.leaderPhone)}`}
          className="flex min-h-18 items-center gap-3 rounded-xl border-2 border-amber-500 bg-card p-4 shadow-xs transition-colors hover:bg-amber-50 dark:hover:bg-amber-950/30"
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white">
            <PhoneCall className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-amber-800 dark:text-amber-400">
              Hubungi Pimpinan / Kepala
            </p>
            <p className="font-mono text-base font-extrabold text-foreground">
              {contacts.leaderPhone}
            </p>
          </div>
        </a>

        <a
          href={`tel:${sanitizeTel(contacts.disnakerPhone)}`}
          className="flex min-h-18 items-center gap-3 rounded-xl border-2 border-[#111827] bg-card p-4 shadow-xs transition-colors hover:bg-muted dark:border-slate-500"
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#111827] text-white dark:bg-slate-200 dark:text-slate-900">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-muted-foreground">
              Kontak Resmi Disnaker
            </p>
            <p className="font-mono text-base font-extrabold text-foreground">
              {contacts.disnakerPhone}
            </p>
          </div>
        </a>
      </div>

      {/* 2. Langkah Tanggap Darurat Berurutan */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Langkah Tanggap Darurat Berurutan</CardTitle>
          <CardDescription>Ikuti urutan berikut untuk mencegah cedera lanjutan.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {EMERGENCY_STEPS.map((s) => (
            <div
              key={s.step}
              className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-1"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-red-600 font-mono text-xs font-extrabold text-white">
                {s.step}
              </span>
              <h3 className="text-sm font-extrabold text-foreground">{s.title}</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">{s.detail}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* 3. Pembuat Draf Laporan Resmi Disnaker */}
      <Card className="border-red-300 dark:border-red-900">
        <CardHeader>
          <div className="flex items-center gap-2">
            <FileWarning className="h-5 w-5 text-red-600" />
            <CardTitle>Buat Draf Laporan Resmi Disnaker</CardTitle>
          </div>
          <CardDescription>
            Sistem hanya membantu menyiapkan draf &amp; naskah telepon dan mencatat alarm SLA
            internal. <strong>Laporan tidak pernah dikirim otomatis ke Disnaker.</strong>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {!generated ? (
            <form onSubmit={handleGenerate} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-400 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900"
                >
                  {error}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="emZone">Zona Kejadian</Label>
                  <Select
                    id="emZone"
                    value={zoneSlug}
                    onChange={(e) => setZoneSlug(e.target.value)}
                    className="h-12"
                  >
                    {zones.map((z) => (
                      <option key={z.id} value={z.slug}>
                        {z.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="emReporter">Nama Pelapor / Petugas</Label>
                  <Input
                    id="emReporter"
                    required
                    value={reporterName}
                    onChange={(e) => setReporterName(e.target.value)}
                    placeholder="Nama Anda"
                    className="h-12"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="emVictim">Kondisi Korban &amp; Penanganan Medis</Label>
                <Input
                  id="emVictim"
                  required
                  value={victimCondition}
                  onChange={(e) => setVictimCondition(e.target.value)}
                  placeholder="Misal: 1 teknisi mengalami cedera patah jari, sedang dirujuk ke RS terdekat"
                  className="h-12"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="emSummary">Ringkasan Singkat Kejadian (Siapa, Apa, Di Mana)</Label>
                <Textarea
                  id="emSummary"
                  required
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Jelaskan kejadian secara faktual untuk disusun menjadi draf resmi dan naskah telepon..."
                />
              </div>
              <Button type="submit" variant="destructive" size="xl" className="w-full" disabled={loading}>
                <FileWarning className="h-5 w-5" />
                <span>{loading ? "Menyiapkan Draf..." : "Buat Draf Laporan Resmi Disnaker"}</span>
              </Button>
            </form>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50/70 p-4 dark:border-red-800 dark:bg-red-950/30">
                <div>
                  <p className="font-mono text-xs font-bold text-red-800 dark:text-red-300">
                    KODE DARURAT: {generated.code}
                  </p>
                  <p className="text-sm font-extrabold text-foreground">
                    Batas Keras 2 × 24 Jam: {formatJakartaDateTime(generated.dueAt)} WIB
                  </p>
                </div>
                <SlaBadge
                  slaState={disnakerMarked ? "on_track" : "due_soon"}
                  dueAt={generated.dueAt}
                  escalationLevel="kecelakaan_berat_fatal"
                  status="dilaporkan"
                />
              </div>

              <div className="rounded-xl border border-amber-400 bg-amber-50 p-3.5 text-xs font-semibold text-amber-950">
                PERHATIAN: Draf di bawah ini <strong>belum terkirim ke Disnaker</strong>. Salin
                atau cetak untuk dikirimkan secara resmi oleh Pimpinan / Petugas K3.
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Naskah Telepon Singkat (Pimpinan / Disnaker)</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => copyText("phone", generated.draft.naskah_telepon)}
                  >
                    {copiedField === "phone" ? (
                      <Check className="h-3.5 w-3.5 text-teal-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedField === "phone" ? "Tersalin" : "Salin Naskah"}</span>
                  </Button>
                </div>
                <p className="rounded-xl border border-border bg-muted/40 p-4 text-sm leading-relaxed">
                  {generated.draft.naskah_telepon}
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Draf Laporan Resmi Tertulis</Label>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => copyText("draft", generated.draft.ringkasan_resmi)}
                    >
                      {copiedField === "draft" ? (
                        <Check className="h-3.5 w-3.5 text-teal-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedField === "draft" ? "Tersalin" : "Salin Draf"}</span>
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => window.print()}>
                      <Printer className="h-3.5 w-3.5" />
                      <span>Cetak</span>
                    </Button>
                  </div>
                </div>
                <pre className="whitespace-pre-wrap rounded-xl border border-border bg-card p-4 font-sans text-sm leading-relaxed">
                  {generated.draft.ringkasan_resmi}
                </pre>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {canMarkDisnaker && !disnakerMarked && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    disabled={loading}
                    onClick={markReportedToDisnaker}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Sudah Dilaporkan ke Disnaker (Manual)</span>
                  </Button>
                )}
                {disnakerMarked && (
                  <Badge variant="safe" className="py-2 px-3 text-sm">
                    ✓ Ditandai sudah dilaporkan manual ke Disnaker
                  </Badge>
                )}
                <Link
                  href={`/laporan/${generated.reportId}`}
                  className="inline-flex h-11 items-center rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted"
                >
                  Buka Halaman Laporan {generated.code}
                </Link>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
