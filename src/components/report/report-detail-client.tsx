"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileAudio,
  GitMerge,
  MessageCircle,
  MessageSquare,
  Phone,
  Plus,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Wrench,
} from "lucide-react";
import { InvestigatePanel } from "@/components/report/investigate-panel";
import { NeutralCheckPanel } from "@/components/report/neutral-check-panel";
import { SlaBadge } from "@/components/report/sla-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import type { CredibilityFactorItem } from "@/lib/db/schema";
import {
  CATEGORY_META,
  CONTROL_LEVELS,
  CONTROL_LEVEL_META,
  ESCALATION_LEVELS,
  HAZARD_META,
  HAZARD_TYPES,
  REPORT_CATEGORIES,
  REPORT_STATUSES,
  REPORTER_ROLE_LABELS,
  ROLE_LABELS,
  SOURCE_LABELS,
  STATUS_LABELS,
  VERIFICATION_LABELS,
  VERIFICATION_STATUSES,
  type AiReportStatus,
  type AttachmentKind,
  type ControlLevel,
  type EscalationLevel,
  type ReportCategory,
  type ReportSource,
  type ReportStatus,
  type ReporterRole,
  type UserRole,
  type VerificationStatus,
} from "@/lib/domain/constants";
import {
  CREDIBILITY_BAND_LABELS,
  CREDIBILITY_DISCLAIMER,
  getCredibilityBand,
} from "@/lib/domain/credibility";
import { ESCALATION_MATRIX, formatJakartaDateTime, type SlaState } from "@/lib/domain/escalation";

interface ReportDetailProps {
  detail: {
    report: {
      id: string;
      code: string;
      publicCode: string | null;
      title: string;
      category: ReportCategory;
      escalationLevel: EscalationLevel;
      hazardType: string;
      reporterName: string;
      reporterRef: string | null;
      reporterRole: ReporterRole | null;
      reporterContact: string | null;
      reporterIdentityConfirmed: boolean;
      qrOrigin: boolean;
      occurredAt: number;
      reportedAt: number;
      chronology: string;
      chronologyNeutralized: string | null;
      transcript: string | null;
      aiStatus: AiReportStatus | null;
      needsManualReview: boolean;
      credibilityScore: number | null;
      credibilityFactors: CredibilityFactorItem[] | null;
      verificationStatus: VerificationStatus;
      verificationNote: string | null;
      verifiedAt: number | null;
      duplicateGroupId: string | null;
      hasVictim: boolean;
      injuryDescription: string | null;
      ppeNotes: string | null;
      status: ReportStatus;
      dueAt: number;
      recipientRole: UserRole;
      escalatedAt: number | null;
      disnakerReportedAt: number | null;
      closedAt: number | null;
      closeReason: string | null;
      source: ReportSource;
    };
    zone: { id: string; slug: string; name: string } | null;
    slaState: SlaState;
    attachments: Array<{
      id: string;
      kind: AttachmentKind;
      path: string;
      width: number;
      height: number;
      durationSec: number | null;
      aiDescription: string | null;
    }>;
    events: Array<{
      id: string;
      type: string;
      actor: string;
      payload: Record<string, unknown>;
      createdAt: number;
    }>;
    investigation: {
      id: string;
      status: string;
      whys: Array<{ question: string; answer: string }>;
      rootCause: string | null;
      equipmentEvaluation: string | null;
    } | null;
    actions: Array<{
      id: string;
      controlLevel: ControlLevel;
      description: string;
      assignee: string;
      dueDate: number | null;
      status: "todo" | "doing" | "done";
      doneAt: number | null;
      evidenceNote: string | null;
    }>;
    verifiedByName: string | null;
    similarReports: Array<{
      id: string;
      code: string;
      title: string;
      status: ReportStatus;
      verificationStatus: VerificationStatus;
      reportedAt: number;
      reporterName: string;
    }>;
  };
  userRole: UserRole;
  zones?: Array<{ id: string; slug: string; name: string }>;
}

const EVENT_LABELS: Record<string, string> = {
  created: "Laporan Dibuat",
  status_changed: "Perubahan Status",
  escalated: "Eskalasi SLA Otomatis",
  commented: "Catatan / Pembaruan",
  ai_used: "Asisten AI Digunakan",
  attachment_added: "Bukti Dilampirkan",
  emergency_triggered: "Protokol Darurat / Disnaker",
  verified: "Verifikasi Lapangan",
};

function toWhatsAppDigits(contact: string): string {
  const digits = contact.replace(/[^0-9]/g, "");
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return digits;
}

export function ReportDetailClient({ detail, userRole, zones }: ReportDetailProps) {
  const router = useRouter();
  const {
    report,
    zone,
    slaState,
    attachments,
    events,
    investigation,
    actions,
    verifiedByName,
    similarReports,
  } = detail;
  const canManage = userRole !== "teknisi";

  const audioAttachments = attachments.filter((a) => a.kind === "audio");
  const photoAttachments = attachments.filter((a) => a.kind !== "audio");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5>(1);

  const [selectedStatus, setSelectedStatus] = useState<ReportStatus>(report.status);
  const [closeReason, setCloseReason] = useState(report.closeReason ?? "");
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Verification panel state
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>(
    report.verificationStatus
  );
  const [verificationNote, setVerificationNote] = useState(report.verificationNote ?? "");
  const [confirmIdentity, setConfirmIdentity] = useState(report.reporterIdentityConfirmed);

  // Manual AI draft correction state
  const [showAiCorrection, setShowAiCorrection] = useState(false);
  const [corrTitle, setCorrTitle] = useState(report.title);
  const [corrCategory, setCorrCategory] = useState<ReportCategory>(report.category);
  const [corrEscalation, setCorrEscalation] = useState<EscalationLevel>(report.escalationLevel);
  const [corrHazard, setCorrHazard] = useState(report.hazardType);
  const [corrZoneSlug, setCorrZoneSlug] = useState(zone?.slug ?? zones?.[0]?.slug ?? "lift-1");
  const [corrChronology, setCorrChronology] = useState(report.chronology);

  // Action creation form state
  const [actionLevel, setActionLevel] = useState<ControlLevel>("eliminasi");
  const [actionDesc, setActionDesc] = useState("");
  const [actionAssignee, setActionAssignee] = useState("Petugas K3");

  const rule = ESCALATION_MATRIX[report.escalationLevel];

  function handlePlaybackRate(rate: 1 | 1.5) {
    setPlaybackRate(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }

  async function submitVerification(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/reports/${report.id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          verificationStatus,
          verificationNote: verificationNote.trim(),
          confirmIdentity,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", msg: data.error || "Gagal menyimpan verifikasi lapangan." });
        return;
      }
      setFeedback({ type: "ok", msg: "Hasil verifikasi lapangan berhasil disimpan." });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function submitAiCorrection(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/reports/${report.id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "correct_ai",
          title: corrTitle.trim(),
          category: corrCategory,
          escalationLevel: corrEscalation,
          hazardType: corrHazard,
          zoneSlug: corrZoneSlug,
          chronology: corrChronology.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", msg: data.error || "Gagal menyimpan koreksi hasil AI." });
        return;
      }
      setShowAiCorrection(false);
      setFeedback({ type: "ok", msg: "Koreksi klasifikasi & kronologi disimpan." });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus() {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/reports/${report.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: selectedStatus,
          closeReason: closeReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", msg: data.error || "Gagal memperbarui status." });
        return;
      }
      setFeedback({ type: "ok", msg: "Status laporan berhasil diperbarui." });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function markDisnakerReported() {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/reports/${report.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markDisnakerReported: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", msg: data.error || "Gagal mencatat pelaporan Disnaker." });
        return;
      }
      setFeedback({
        type: "ok",
        msg: "Tanda konfirmasi manual 'Sudah dilaporkan ke Disnaker' dicatat.",
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function submitComment(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/reports/${report.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comment: comment.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", msg: data.error || "Gagal mengirim catatan." });
        return;
      }
      setComment("");
      setFeedback({ type: "ok", msg: "Catatan ditambahkan ke timeline." });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function addAction(e: React.FormEvent) {
    e.preventDefault();
    if (actionDesc.trim().length < 5) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/reports/${report.id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          controlLevel: actionLevel,
          description: actionDesc.trim(),
          assignee: actionAssignee.trim() || "Petugas K3",
          investigationId: investigation?.id ?? null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", msg: data.error || "Gagal menambahkan tindak lanjut." });
        return;
      }
      setActionDesc("");
      setFeedback({ type: "ok", msg: "Tindak lanjut ditambahkan." });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function changeActionStatus(actionId: string, nextStatus: "todo" | "doing" | "done") {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/reports/${report.id}/actions`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionId, status: nextStatus }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setFeedback({ type: "err", msg: data?.error || "Gagal memperbarui status tindak lanjut." });
        return;
      }
      router.refresh();
    } catch {
      setFeedback({ type: "err", msg: "Gagal menghubungi server saat memperbarui tindak lanjut." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/laporan"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Buku Log K3</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="font-mono">
            {report.code}
          </Badge>
          {canManage && report.publicCode && (
            <Badge variant="outline" className="font-mono text-[11px]">
              Pelacak: {report.publicCode}
            </Badge>
          )}
          <Badge
            variant={
              report.verificationStatus === "terverifikasi"
                ? "safe"
                : report.verificationStatus === "tidak_terbukti"
                  ? "outline"
                  : report.verificationStatus === "perlu_info"
                    ? "destructive"
                    : "warning"
            }
          >
            {VERIFICATION_LABELS[report.verificationStatus]}
          </Badge>
          {report.needsManualReview && (
            <Badge variant="destructive">Perlu Tinjau Manual</Badge>
          )}
          <Badge variant={report.status === "selesai" ? "safe" : "warning"}>
            {STATUS_LABELS[report.status]}
          </Badge>
          <SlaBadge
            slaState={slaState}
            dueAt={report.dueAt}
            escalationLevel={report.escalationLevel}
            status={report.status}
          />
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-xl border px-4 py-3 text-sm font-semibold ${
            feedback.type === "err"
              ? "border-red-400 bg-red-50 text-red-900 dark:bg-red-950/60 dark:text-red-200"
              : "border-teal-400 bg-teal-50 text-teal-900 dark:bg-teal-950/50 dark:text-teal-200"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {report.needsManualReview && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-400 bg-amber-50 p-3.5 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <div>
            <p className="font-bold">Laporan Ditandai untuk Peninjauan Manual</p>
            <p className="text-xs text-amber-900/90 dark:text-amber-200/90">
              {report.aiStatus === "gagal"
                ? "Pemrosesan AI gagal atau melewati batas waktu. Silakan dengarkan rekaman suara lalu lengkapi klasifikasi secara manual."
                : "Sistem menandai laporan ini perlu dicek petugas agar tidak ada potensi bahaya nyata yang terlewat."}
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.45fr_1fr]">
        {/* Left column: Official 4 Components, Voice Evidence, Investigation, Actions */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>{zone?.name ?? "Zona Bengkel"}</span>
                <span>•</span>
                <span>{CATEGORY_META[report.category]?.label}</span>
                <span>•</span>
                <span>{HAZARD_META[report.hazardType as keyof typeof HAZARD_META]?.label ?? report.hazardType}</span>
                <span>•</span>
                <span>Via {SOURCE_LABELS[report.source]}</span>
                {report.qrOrigin && (
                  <>
                    <span>•</span>
                    <span className="font-semibold text-teal-700 dark:text-teal-400">
                      Pindai QR Zona
                    </span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <CardTitle className="text-xl font-extrabold">{report.title}</CardTitle>
                {canManage && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowAiCorrection((v) => !v)}
                  >
                    {showAiCorrection ? "Tutup Koreksi" : "Koreksi Hasil AI"}
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {showAiCorrection && canManage && (
                <form
                  onSubmit={submitAiCorrection}
                  className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/60 p-4 text-sm dark:border-amber-800 dark:bg-amber-950/30"
                >
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-900 dark:text-amber-200">
                    Koreksi Manual Klasifikasi &amp; Draf AI
                  </p>
                  <div className="space-y-1">
                    <Label htmlFor="corrTitle">Judul Singkat</Label>
                    <Input
                      id="corrTitle"
                      value={corrTitle}
                      onChange={(e) => setCorrTitle(e.target.value)}
                      required
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="corrCat">Kategori</Label>
                      <Select
                        id="corrCat"
                        value={corrCategory}
                        onChange={(e) => setCorrCategory(e.target.value as ReportCategory)}
                      >
                        {REPORT_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {CATEGORY_META[c].label}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="corrEsc">Tingkat Eskalasi</Label>
                      <Select
                        id="corrEsc"
                        value={corrEscalation}
                        onChange={(e) => setCorrEscalation(e.target.value as EscalationLevel)}
                      >
                        {ESCALATION_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {ESCALATION_MATRIX[lvl].categoryLabel}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="corrHaz">Jenis Bahaya</Label>
                      <Select
                        id="corrHaz"
                        value={corrHazard}
                        onChange={(e) => setCorrHazard(e.target.value)}
                      >
                        {[...HAZARD_TYPES, "lainnya" as const].map((h) => (
                          <option key={h} value={h}>
                            {HAZARD_META[h]?.label ?? h}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="corrZone">Zona Lokasi</Label>
                      <Select
                        id="corrZone"
                        value={corrZoneSlug}
                        onChange={(e) => setCorrZoneSlug(e.target.value)}
                      >
                        {(zones && zones.length > 0
                          ? zones
                          : zone
                            ? [zone]
                            : []
                        ).map((z) => (
                          <option key={z.slug} value={z.slug}>
                            {z.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="corrChrono">Kronologi Objektif</Label>
                    <Textarea
                      id="corrChrono"
                      rows={3}
                      value={corrChronology}
                      onChange={(e) => setCorrChronology(e.target.value)}
                      required
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowAiCorrection(false)}
                    >
                      Batal
                    </Button>
                    <Button type="submit" size="sm" disabled={saving}>
                      Simpan Koreksi
                    </Button>
                  </div>
                </form>
              )}

              <div className="grid gap-3 rounded-xl bg-muted/40 p-4 text-sm sm:grid-cols-2">
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-muted-foreground">
                    1. Identitas Pelapor
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-bold text-foreground">
                      {report.reporterName}{" "}
                      {report.reporterRef ? `(${report.reporterRef})` : ""}
                    </p>
                    {canManage && report.reporterRole && (
                      <Badge variant="outline" className="text-[11px]">
                        {REPORTER_ROLE_LABELS[report.reporterRole]}
                      </Badge>
                    )}
                  </div>
                  {canManage && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <Badge
                        variant={report.reporterIdentityConfirmed ? "safe" : "outline"}
                        className="text-[10px]"
                      >
                        <UserCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                        {report.reporterIdentityConfirmed
                          ? "Identitas Terkonfirmasi"
                          : "Dinyatakan Sendiri"}
                      </Badge>
                      {report.reporterContact && (
                        <>
                          <a
                            href={`tel:${report.reporterContact}`}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-semibold text-foreground hover:bg-muted"
                          >
                            <Phone className="h-3 w-3 text-teal-700" aria-hidden="true" />
                            <span>{report.reporterContact}</span>
                          </a>
                          <a
                            href={`https://wa.me/${toWhatsAppDigits(report.reporterContact)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-teal-500/40 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 dark:bg-teal-950/40 dark:text-teal-200"
                          >
                            <MessageCircle className="h-3 w-3" aria-hidden="true" />
                            <span>WhatsApp</span>
                          </a>
                        </>
                      )}
                    </div>
                  )}
                </div>
                <div>
                  <span className="text-xs font-semibold text-muted-foreground">
                    2. Waktu &amp; Lokasi
                  </span>
                  <p className="font-bold text-foreground">
                    {formatJakartaDateTime(report.occurredAt)} WIB • {zone?.name}
                  </p>
                </div>
              </div>

              {(audioAttachments.length > 0 || report.source === "suara" || report.transcript) && (
                <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileAudio className="h-4 w-4 text-amber-600" aria-hidden="true" />
                      <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Bukti Rekaman Suara &amp; Transkrip
                      </span>
                    </div>
                    {report.aiStatus && (
                      <Badge
                        variant={
                          report.aiStatus === "berhasil"
                            ? "safe"
                            : report.aiStatus === "gagal"
                              ? "destructive"
                              : "warning"
                        }
                        className="text-[11px]"
                      >
                        AI Suara:{" "}
                        {report.aiStatus === "berhasil"
                          ? "Selesai"
                          : report.aiStatus === "gagal"
                            ? "Gagal (Perlu Manual)"
                            : "Menunggu"}
                      </Badge>
                    )}
                  </div>

                  {canManage && audioAttachments.length > 0 && (
                    <div className="space-y-2">
                      {audioAttachments.map((att) =>
                        att.path === "contoh" ||
                        att.aiDescription?.toLowerCase().includes("contoh") ? (
                          <div
                            key={att.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-background px-3 py-2 text-xs text-muted-foreground"
                          >
                            <span>
                              Lampiran audio contoh (simulasi seed)
                              {att.durationSec ? ` • ${att.durationSec} detik` : ""}
                            </span>
                            <Badge variant="outline">Contoh</Badge>
                          </div>
                        ) : (
                          <div
                            key={att.id}
                            className="space-y-2 rounded-lg border border-border bg-background p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-foreground">
                                Rekaman Asli Pelapor{" "}
                                {att.durationSec ? `(${att.durationSec} dtk)` : ""}
                              </span>
                              <div className="flex items-center gap-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={playbackRate === 1 ? "default" : "outline"}
                                  className="h-7 px-2 text-xs"
                                  onClick={() => handlePlaybackRate(1)}
                                >
                                  1×
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={playbackRate === 1.5 ? "default" : "outline"}
                                  className="h-7 px-2 text-xs"
                                  onClick={() => handlePlaybackRate(1.5)}
                                >
                                  1.5×
                                </Button>
                              </div>
                            </div>
                            <audio
                              ref={audioRef}
                              controls
                              preload="metadata"
                              src={`/api/lampiran/${att.id}`}
                              className="w-full"
                              onLoadedMetadata={(e) => {
                                e.currentTarget.playbackRate = playbackRate;
                              }}
                            />
                          </div>
                        )
                      )}
                    </div>
                  )}

                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Transkrip Apa Adanya (Bukti Tertulis)
                      </span>
                      <p className="whitespace-pre-line rounded-lg border border-border bg-background p-3 text-xs leading-relaxed text-foreground">
                        {report.transcript ||
                          (report.aiStatus === "menunggu"
                            ? "Sedang memproses transkrip suara..."
                            : "Transkrip belum tersedia.")}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Draf Kronologi Netral AI / Petugas
                      </span>
                      <p className="whitespace-pre-line rounded-lg border border-border bg-background p-3 text-xs leading-relaxed text-foreground">
                        {report.chronologyNeutralized || report.chronology}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  3. Kronologi Fakta
                </span>
                <p className="whitespace-pre-line rounded-xl border border-border bg-background p-4 text-sm leading-relaxed">
                  {report.chronologyNeutralized || report.chronology}
                </p>
                {canManage && (
                  <NeutralCheckPanel
                    chronology={report.chronologyNeutralized || report.chronology}
                    onApplyNeutral={async (neutralText) => {
                      const res = await fetch(`/api/reports/${report.id}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ chronologyNeutralized: neutralText }),
                      });
                      if (!res.ok) {
                        const data = (await res.json().catch(() => null)) as { error?: string } | null;
                        setFeedback({
                          type: "err",
                          msg: data?.error || "Gagal menyimpan versi kronologi netral.",
                        });
                        return;
                      }
                      setFeedback({
                        type: "ok",
                        msg: "Versi kronologi netral disimpan ke laporan.",
                      });
                      router.refresh();
                    }}
                  />
                )}
              </div>

              {(report.hasVictim || report.ppeNotes) && (
                <div className="grid gap-3 rounded-xl border border-border p-4 text-sm sm:grid-cols-2">
                  <div>
                    <span className="text-xs font-semibold text-muted-foreground">
                      Korban / Cedera
                    </span>
                    <p className="font-medium text-foreground">
                      {report.hasVictim
                        ? report.injuryDescription || "Terdapat cedera"
                        : "Tidak ada korban cedera"}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-muted-foreground">Catatan APD</span>
                    <p className="font-medium text-foreground">{report.ppeNotes || "—"}</p>
                  </div>
                </div>
              )}

              {/* 4. Bukti Visual */}
              <div className="space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  4. Bukti Visual ({photoAttachments.length})
                </span>
                {photoAttachments.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Tidak ada foto terlampir.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {photoAttachments.map((att) => (
                      <a
                        key={att.id}
                        href={`/api/attachments/${att.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="group overflow-hidden rounded-xl border border-border bg-muted"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/api/attachments/${att.id}`}
                          alt="Bukti visual laporan"
                          className="h-36 w-full object-cover transition-transform group-hover:scale-105"
                        />
                        {att.aiDescription && (
                          <p className="p-2 text-[11px] text-muted-foreground">
                            {att.aiDescription}
                          </p>
                        )}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Investigasi 5 Mengapa & Evaluasi Alat */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Wrench className="h-5 w-5 text-amber-600" aria-hidden="true" />
                <CardTitle>Investigasi 5 Mengapa &amp; Evaluasi Alat</CardTitle>
              </div>
              <CardDescription>
                Wawancara netral fokus fakta sistem dan kelayakan alat tanpa menyalahkan individu.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <InvestigatePanel
                reportId={report.id}
                initialInvestigation={investigation}
                canManage={canManage}
              />
            </CardContent>
          </Card>

          {/* Tindak Lanjut (Hierarki Pengendalian 3 Tingkat) */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <ClipboardList className="h-5 w-5 text-teal-700 dark:text-teal-400" />
                <CardTitle>Tindak Lanjut (Hierarki Pengendalian)</CardTitle>
              </div>
              <CardDescription>
                Urutan prioritas: 1) Eliminasi Bahaya → 2) Rekayasa Teknis → 3) Administratif &amp;
                APD.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {actions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Belum ada rencana tindak lanjut tercatat.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {actions.map((act) => (
                    <div
                      key={act.id}
                      className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant={
                              act.controlLevel === "eliminasi"
                                ? "safe"
                                : act.controlLevel === "rekayasa_teknis"
                                  ? "warning"
                                  : "outline"
                            }
                          >
                            #{CONTROL_LEVEL_META[act.controlLevel].priority}{" "}
                            {CONTROL_LEVEL_META[act.controlLevel].label}
                          </Badge>
                          <span className="text-xs text-muted-foreground">PJ: {act.assignee}</span>
                        </div>
                        <p className="text-sm font-medium text-foreground">{act.description}</p>
                      </div>

                      {canManage ? (
                        <Select
                          aria-label="Ubah status tindak lanjut"
                          value={act.status}
                          disabled={saving}
                          onChange={(e) =>
                            changeActionStatus(
                              act.id,
                              e.target.value as "todo" | "doing" | "done"
                            )
                          }
                          className="h-9 w-32 text-xs font-semibold"
                        >
                          <option value="todo">Rencana</option>
                          <option value="doing">Dikerjakan</option>
                          <option value="done">Selesai</option>
                        </Select>
                      ) : (
                        <Badge variant={act.status === "done" ? "safe" : "outline"}>
                          {act.status === "done"
                            ? "Selesai"
                            : act.status === "doing"
                              ? "Dikerjakan"
                              : "Rencana"}
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {canManage && (
                <form
                  onSubmit={addAction}
                  className="space-y-3 rounded-xl border border-dashed border-border bg-muted/30 p-4"
                >
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Tambah Tindakan Perbaikan
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Select
                      value={actionLevel}
                      onChange={(e) => setActionLevel(e.target.value as ControlLevel)}
                    >
                      {CONTROL_LEVELS.map((cl) => (
                        <option key={cl} value={cl}>
                          #{CONTROL_LEVEL_META[cl].priority} {CONTROL_LEVEL_META[cl].label}
                        </option>
                      ))}
                    </Select>
                    <Input
                      value={actionAssignee}
                      onChange={(e) => setActionAssignee(e.target.value)}
                      placeholder="Penanggung jawab"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={actionDesc}
                      onChange={(e) => setActionDesc(e.target.value)}
                      placeholder="Deskripsi tindakan pengendalian bahaya..."
                      required
                    />
                    <Button type="submit" disabled={saving}>
                      <Plus className="h-4 w-4" />
                      <span>Tambah</span>
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right column: Verification, Credibility, Similar Reports, SLA Card, Audit Timeline */}
        <div className="space-y-6">
          {/* Panel Verifikasi Lapangan */}
          <Card className="border-amber-500/30">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="h-5 w-5 text-amber-600" aria-hidden="true" />
                  <CardTitle>Verifikasi Lapangan</CardTitle>
                </div>
                <Badge
                  variant={
                    report.verificationStatus === "terverifikasi"
                      ? "safe"
                      : report.verificationStatus === "tidak_terbukti"
                        ? "outline"
                        : report.verificationStatus === "perlu_info"
                          ? "destructive"
                          : "warning"
                  }
                >
                  {VERIFICATION_LABELS[report.verificationStatus]}
                </Badge>
              </div>
              <CardDescription>
                Tahap &ldquo;Ditinjau&rdquo;: kebenaran dipastikan dari kondisi lapangan &amp; bukti,
                bukan dari siapa pelapornya.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {report.verificationNote && (
                <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
                  <p className="font-semibold text-muted-foreground">
                    Catatan Petugas{verifiedByName ? ` (${verifiedByName})` : ""}
                    {report.verifiedAt ? ` • ${formatJakartaDateTime(report.verifiedAt)} WIB` : ""}
                  </p>
                  <p className="mt-1 text-foreground">{report.verificationNote}</p>
                </div>
              )}

              {canManage && (
                <form onSubmit={submitVerification} className="space-y-3 border-t border-border pt-3">
                  <div className="space-y-1">
                    <Label htmlFor="verStatus">Status Verifikasi</Label>
                    <Select
                      id="verStatus"
                      value={verificationStatus}
                      onChange={(e) => setVerificationStatus(e.target.value as VerificationStatus)}
                    >
                      {VERIFICATION_STATUSES.map((vs) => (
                        <option key={vs} value={vs}>
                          {VERIFICATION_LABELS[vs]}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="verNote">Catatan Kondisi Lapangan (Wajib)</Label>
                    <Textarea
                      id="verNote"
                      rows={2}
                      value={verificationNote}
                      onChange={(e) => setVerificationNote(e.target.value)}
                      placeholder="Apa yang ditemukan saat pengecekan langsung di lokasi?"
                    />
                  </div>
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-muted/30 p-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={confirmIdentity}
                      onChange={(e) => setConfirmIdentity(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-teal-700"
                    />
                    <span className="font-medium text-foreground">
                      Identitas pelapor terkonfirmasi (sudah dihubungi atau bertemu langsung untuk
                      tindak lanjut)
                    </span>
                  </label>
                  <Button type="submit" className="w-full" disabled={saving}>
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Simpan Verifikasi Lapangan</span>
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          {/* Kartu Skor Keterpercayaan */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">Skor Keterpercayaan</CardTitle>
                {report.credibilityScore !== null && (() => {
                  const band = getCredibilityBand(report.credibilityScore);
                  return (
                    <Badge
                      variant={
                        band === "tinggi" ? "safe" : band === "sedang" ? "warning" : "destructive"
                      }
                    >
                      {CREDIBILITY_BAND_LABELS[band]} ({report.credibilityScore}/100)
                    </Badge>
                  );
                })()}
              </div>
              <CardDescription className="text-xs">{CREDIBILITY_DISCLAIMER}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {report.credibilityFactors && report.credibilityFactors.length > 0 ? (
                <ul className="space-y-1.5">
                  {report.credibilityFactors.map((f, idx) => (
                    <li
                      key={`${f.key}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/20 px-2.5 py-1.5"
                    >
                      <span className="text-foreground">{f.label}</span>
                      <span
                        className={`shrink-0 font-mono font-bold ${
                          f.delta >= 0
                            ? "text-teal-700 dark:text-teal-400"
                            : "text-red-700 dark:text-red-400"
                        }`}
                      >
                        {f.delta >= 0 ? `+${f.delta}` : f.delta}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">
                  {report.aiStatus === "menunggu"
                    ? "Skor sedang dihitung setelah pemrosesan AI selesai."
                    : "Belum ada faktor skor keterpercayaan tercatat."}
                </p>
              )}
            </CardContent>
          </Card>

          {/* Laporan Serupa (72 Jam) */}
          {similarReports.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <GitMerge className="h-4 w-4 text-teal-700" aria-hidden="true" />
                    <CardTitle className="text-base">Laporan Serupa (72 Jam)</CardTitle>
                  </div>
                  <Badge variant="outline">
                    Dikuatkan {similarReports.length} laporan lain
                  </Badge>
                </div>
                <CardDescription className="text-xs">
                  Temuan di zona &amp; bahaya sama. Petugas memutuskan apakah perlu ditangani
                  terpisah atau digabung.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {similarReports.map((sim) => (
                  <Link
                    key={sim.id}
                    href={`/laporan/${sim.id}`}
                    className="block rounded-lg border border-border bg-background p-2.5 transition-colors hover:border-amber-500/60 hover:bg-muted/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-400">
                        {sim.code}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {VERIFICATION_LABELS[sim.verificationStatus]}
                      </Badge>
                    </div>
                    <p className="mt-1 font-semibold text-foreground">{sim.title}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {STATUS_LABELS[sim.status]} • {formatJakartaDateTime(sim.reportedAt)} WIB
                      {canManage ? ` • ${sim.reporterName}` : ""}
                    </p>
                  </Link>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-amber-600" />
                <CardTitle>Kartu Eskalasi &amp; SLA</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tingkat</span>
                <span className="font-bold">{rule.categoryLabel}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Penerima</span>
                <span className="font-bold">{ROLE_LABELS[report.recipientRole]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Media Resmi</span>
                <span className="font-medium">{rule.mediaLabel}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Batas Waktu</span>
                <span className="font-mono font-bold">
                  {formatJakartaDateTime(report.dueAt)} WIB
                </span>
              </div>

              {report.escalationLevel === "kecelakaan_berat_fatal" && (
                <div className="rounded-xl border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950/40">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <div className="space-y-2 text-xs">
                      <p className="font-bold text-red-900 dark:text-red-200">
                        Wajib Lapor Disnaker &lt; 2 × 24 Jam (Permenaker 03/MEN/1998)
                      </p>
                      {report.disnakerReportedAt ? (
                        <p className="font-semibold text-teal-800 dark:text-teal-300">
                          <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                          Ditandai sudah dilaporkan ke Disnaker pada{" "}
                          {formatJakartaDateTime(report.disnakerReportedAt)}
                        </p>
                      ) : canManage ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={saving}
                          onClick={markDisnakerReported}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>Tandai Sudah Dilaporkan ke Disnaker</span>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              )}

              {canManage && (
                <div className="space-y-3 border-t border-border pt-3">
                  <Label htmlFor="statusSelect">Ubah Tahap / Status Laporan</Label>
                  <Select
                    id="statusSelect"
                    value={selectedStatus}
                    onChange={(e) => setSelectedStatus(e.target.value as ReportStatus)}
                  >
                    {REPORT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </Select>
                  {selectedStatus === "selesai" && (
                    <Textarea
                      rows={2}
                      value={closeReason}
                      onChange={(e) => setCloseReason(e.target.value)}
                      placeholder="Catatan verifikasi penutupan (wajib bila belum ada tindak lanjut berstatus Selesai)..."
                    />
                  )}
                  <Button
                    type="button"
                    className="w-full"
                    disabled={saving}
                    onClick={updateStatus}
                  >
                    Simpan Status
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Timeline Audit */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-teal-700 dark:text-teal-400" />
                <CardTitle>Timeline Audit ({events.length})</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <ol className="relative space-y-4 border-l-2 border-border pl-4">
                {events.map((ev) => (
                  <li key={ev.id} className="space-y-0.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-foreground">
                        {EVENT_LABELS[ev.type] ?? ev.type}
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {formatJakartaDateTime(ev.createdAt)}
                      </span>
                    </div>
                    <p className="text-muted-foreground">Oleh: {ev.actor}</p>
                    {typeof ev.payload.message === "string" && (
                      <p className="rounded bg-muted/50 p-2 text-foreground">{ev.payload.message}</p>
                    )}
                    {typeof ev.payload.to === "string" && (
                      <p className="text-foreground">
                        Status: {String(ev.payload.from)} → <strong>{String(ev.payload.to)}</strong>
                      </p>
                    )}
                    {typeof ev.payload.note === "string" && (
                      <p className="text-foreground">{ev.payload.note}</p>
                    )}
                  </li>
                ))}
              </ol>

              <form onSubmit={submitComment} className="space-y-2 border-t border-border pt-3">
                <Label htmlFor="commentBox">Tambah Catatan</Label>
                <div className="flex gap-2">
                  <Input
                    id="commentBox"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Tulis catatan koordinasi..."
                  />
                  <Button type="submit" variant="outline" disabled={saving}>
                    Kirim
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
