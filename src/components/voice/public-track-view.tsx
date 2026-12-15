"use client";

import Link from "next/link";
import { useState } from "react";
import { Camera, CheckCircle2, ClipboardCheck, Send, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import {
  CONTROL_LEVEL_META,
  type AiReportStatus,
  type ControlLevel,
  type ReportStatus,
  type VerificationStatus,
} from "@/lib/domain/constants";

interface PublicTrackViewProps {
  initialData: {
    publicCode: string;
    status: ReportStatus;
    aiStatus: AiReportStatus | null;
    verificationStatus: VerificationStatus;
    verificationLabel: string;
    infoQuestion: string | null;
    actionsSummary: Array<{
      controlLevel: ControlLevel;
      status: "todo" | "doing" | "done";
      doneAt: number | null;
    }>;
  };
}

const PUBLIC_STAGES: Array<{ key: ReportStatus; label: string }> = [
  { key: "dilaporkan", label: "Diterima" },
  { key: "ditinjau", label: "Ditinjau" },
  { key: "investigasi", label: "Investigasi" },
  { key: "tindak_lanjut", label: "Tindak lanjut" },
  { key: "selesai", label: "Selesai" },
];

export function PublicTrackView({ initialData }: PublicTrackViewProps) {
  const [data, setData] = useState(initialData);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeStageIdx = PUBLIC_STAGES.findIndex((s) => s.key === data.status);

  async function submitExtraInfo(e: React.FormEvent) {
    e.preventDefault();
    if (!photo && note.trim().length < 3) {
      setError("Isi keterangan singkat atau lampirkan foto bukti.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const fd = new FormData();
      if (photo) fd.append("photo", photo);
      if (note.trim()) fd.append("note", note.trim());

      const res = await fetch(`/api/cek/${encodeURIComponent(data.publicCode)}`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Gagal mengirim informasi tambahan.");
        return;
      }

      const refreshed = await fetch(`/api/cek/${encodeURIComponent(data.publicCode)}`, {
        cache: "no-store",
      });
      if (refreshed.ok) {
        const next = await refreshed.json();
        setData({
          publicCode: next.publicCode,
          status: next.status,
          aiStatus: next.aiStatus,
          verificationStatus: next.verificationStatus,
          verificationLabel: next.verificationLabel,
          infoQuestion: next.infoQuestion,
          actionsSummary: next.actionsSummary,
        });
      }
      setNote("");
      setPhoto(null);
      setFeedback("Informasi tambahan berhasil dikirim ke Petugas K3.");
    } catch {
      setError("Koneksi bermasalah saat mengirim informasi tambahan.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
      <div className="section-bar space-y-1">
        <span className="font-mono text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Kode Pelacak Publik
        </span>
        <h1 className="font-mono text-3xl font-black tracking-widest text-foreground">
          {data.publicCode}
        </h1>
        <p className="text-xs text-muted-foreground">
          Halaman ini hanya menampilkan status penanganan untuk menjaga kerahasiaan pelapor dan
          detail insiden.
        </p>
      </div>

      {/* 5-Stage Progress */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Tahap Penanganan K3</CardTitle>
            <Badge
              variant={
                data.verificationStatus === "terverifikasi"
                  ? "safe"
                  : data.verificationStatus === "perlu_info"
                    ? "warning"
                    : "outline"
              }
            >
              {data.verificationLabel}
            </Badge>
          </div>
          {data.aiStatus === "menunggu" && (
            <CardDescription>Laporan suara sedang dirapikan oleh sistem AI.</CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <ol className="grid grid-cols-5 gap-1.5 sm:gap-2">
            {PUBLIC_STAGES.map((stage, idx) => {
              const reached = idx <= activeStageIdx;
              const current = idx === activeStageIdx;
              return (
                <li
                  key={stage.key}
                  className={`flex flex-col items-center rounded-xl border p-2 text-center ${
                    current
                      ? "border-amber-500 bg-amber-500/10"
                      : reached
                        ? "border-teal-500/40 bg-teal-500/10"
                        : "border-border bg-muted/30"
                  }`}
                >
                  <span
                    className={`mb-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold ${
                      reached
                        ? "bg-teal-700 text-white"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {reached ? <CheckCircle2 className="h-3.5 w-3.5" /> : idx + 1}
                  </span>
                  <span className="text-[10px] font-bold leading-tight sm:text-xs">
                    {stage.label}
                  </span>
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>

      {/* Officer question when perlu_info */}
      {data.verificationStatus === "perlu_info" && (
        <Card className="border-amber-400 bg-amber-50/40 dark:bg-amber-950/20">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Permintaan Informasi Tambahan dari Petugas</CardTitle>
            {data.infoQuestion && (
              <CardDescription className="rounded-xl border border-amber-300 bg-card p-3 font-medium text-foreground">
                {data.infoQuestion}
              </CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <form onSubmit={submitExtraInfo} className="space-y-3">
              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800"
                >
                  {error}
                </div>
              )}
              {feedback && (
                <div
                  role="status"
                  className="rounded-xl border border-teal-400 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900"
                >
                  {feedback}
                </div>
              )}
              <Textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Tulis penjelasan tambahan (misal posisi pasti di area servis atau waktu kejadian)..."
              />
              <label className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-xs font-bold hover:bg-muted">
                <Camera className="h-4 w-4 text-amber-600" />
                <span>{photo ? `Foto dipilih: ${photo.name}` : "Lampirkan Foto Bukti (Opsional)"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                />
              </label>
              <Button type="submit" size="lg" className="min-h-[52px] w-full gap-2" disabled={submitting}>
                <Send className="h-4 w-4" />
                <span>{submitting ? "Mengirim..." : "Kirim Informasi Tambahan"}</span>
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Sanitized Follow-up Summary */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-teal-700 dark:text-teal-400" />
            <CardTitle className="text-base">Ringkasan Tindak Lanjut Pengendalian</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {data.actionsSummary.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Tindakan perbaikan sedang disusun oleh tim K3 bengkel.
            </p>
          ) : (
            <ul className="space-y-2">
              {data.actionsSummary.map((act, idx) => (
                <li
                  key={idx}
                  className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-bold text-foreground">
                    {CONTROL_LEVEL_META[act.controlLevel]?.label ?? act.controlLevel}
                  </span>
                  <Badge variant={act.status === "done" ? "safe" : "outline"}>
                    {act.status === "done"
                      ? "Selesai"
                      : act.status === "doing"
                        ? "Dikerjakan"
                        : "Direncanakan"}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="flex items-center justify-between rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-teal-700" />
          Budaya lapor tanpa saling menyalahkan.
        </span>
        <Link href="/rekam" className="font-bold text-amber-700 underline dark:text-amber-400">
          Kembali ke Lapor Suara
        </Link>
      </div>
    </div>
  );
}
