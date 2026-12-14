"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  MapPin,
  Mic,
  MicOff,
  PhoneCall,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  WifiOff,
} from "lucide-react";
import { NeutralCheckPanel } from "@/components/report/neutral-check-panel";
import { SlaBadge } from "@/components/report/sla-badge";
import type { IntakeResult, VisionAnalysisResult } from "@/lib/ai/schemas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import {
  CATEGORY_META,
  HAZARD_META,
  HAZARD_TYPES,
  REPORT_CATEGORIES,
  type EscalationLevel,
  type ExtendedHazardType,
  type ReportCategory,
  type ReportSource,
} from "@/lib/domain/constants";
import { ESCALATION_MATRIX, formatJakartaDateTime, requiresPhoto } from "@/lib/domain/escalation";

export interface ZoneOption {
  id: string;
  slug: string;
  name: string;
  riskTypes: string[];
}

interface QuickReportFormProps {
  zones: ZoneOption[];
  initialZoneSlug?: string;
  initialSource?: ReportSource;
  defaultReporterName?: string;
  inspectionWeek?: string;
}

interface DraftState {
  zoneSlug: string;
  reporterName: string;
  reporterRef: string;
  story: string;
  title: string;
  category: ReportCategory;
  escalationLevel: EscalationLevel;
  hazardType: ExtendedHazardType;
  hasVictim: boolean;
  injuryDescription: string;
  ppeNotes: string;
  areaSecured: boolean;
}

interface SubmittedReceipt {
  id: string;
  code: string;
  title: string;
  zoneName: string;
  escalationLevel: EscalationLevel;
  recipientLabel: string;
  dueAt: number;
  reportedAt: number;
}

const DRAFT_STORAGE_KEY = "hazmap_lapor_draft_v1";
const OUTBOX_STORAGE_KEY = "hazmap_lapor_outbox_v1";

export function QuickReportForm({
  zones,
  initialZoneSlug,
  initialSource = "form",
  defaultReporterName = "",
  inspectionWeek,
}: QuickReportFormProps) {
  const validInitialZone = zones.find((z) => z.slug === initialZoneSlug)?.slug ?? "";

  const [areaSecured, setAreaSecured] = useState(false);
  const [zoneSlug, setZoneSlug] = useState(validInitialZone);
  const [reporterName, setReporterName] = useState(defaultReporterName);
  const [reporterRef, setReporterRef] = useState("");
  const [story, setStory] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ReportCategory>("kondisi_tidak_aman");
  const [escalationLevel, setEscalationLevel] =
    useState<EscalationLevel>("bahaya_hampir_celaka");
  const [hazardType, setHazardType] = useState<ExtendedHazardType>("lantai_licin");
  const [hasVictim, setHasVictim] = useState(false);
  const [injuryDescription, setInjuryDescription] = useState("");
  const [ppeNotes, setPpeNotes] = useState("");
  const [occurredTime, setOccurredTime] = useState("");

  const [photos, setPhotos] = useState<Array<{ file: File; previewUrl: string }>>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmittedReceipt | null>(null);
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null);
  const [outboxCount, setOutboxCount] = useState(0);
  const [listening, setListening] = useState(false);
  const [aiStatus, setAiStatus] = useState<{
    loaded: boolean;
    textEnabled: boolean;
    visionEnabled: boolean;
    reason?: string;
    missing?: string[];
  }>({
    loaded: false,
    textEnabled: false,
    visionEnabled: false,
  });
  const [aiIntakeLoading, setAiIntakeLoading] = useState(false);
  const [aiDraftMeta, setAiDraftMeta] = useState<IntakeResult | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [visionLoading, setVisionLoading] = useState(false);
  const [visionResult, setVisionResult] = useState<VisionAnalysisResult | null>(null);

  useEffect(() => {
    fetch("/api/ai/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setAiStatus({
            loaded: true,
            textEnabled: Boolean(d.textEnabled),
            visionEnabled: Boolean(d.visionEnabled),
            reason: typeof d.reason === "string" ? d.reason : undefined,
            missing: Array.isArray(d.missing) ? d.missing : undefined,
          });
        }
      })
      .catch(() => {});
  }, []);

  async function runAiIntake() {
    if (story.trim().length < 5) {
      setAiNotice("Ceritakan kejadian minimal 5 karakter sebelum dirapikan oleh AI.");
      return;
    }
    setAiIntakeLoading(true);
    setAiNotice(null);
    try {
      const res = await fetch("/api/ai/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: story, zoneSlug: zoneSlug || null }),
      });
      const data = await res.json();
      if (!data.ok) {
        setAiNotice(data.error || "AI tidak tersedia, silakan lanjutkan manual.");
        return;
      }
      const d = data.draft as IntakeResult;
      setAiDraftMeta(d);
      setTitle(d.judul);
      setCategory(d.kategori);
      setEscalationLevel(d.tingkat_eskalasi);
      setHazardType(d.jenis_bahaya);
      if (d.zona_slug && zones.some((z) => z.slug === d.zona_slug)) {
        setZoneSlug(d.zona_slug);
      }
      if (d.waktu_kejadian_iso) {
        const parsed = new Date(d.waktu_kejadian_iso);
        if (Number.isFinite(parsed.getTime())) {
          const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60_000);
          setOccurredTime(local.toISOString().slice(0, 16));
        }
      }
      setStory(d.kronologi_objektif);
      setHasVictim(d.ada_korban);
      if (d.deskripsi_cedera) setInjuryDescription(d.deskripsi_cedera);
      if (d.apd_terkait.length > 0) setPpeNotes(d.apd_terkait.join(", "));
      setAiNotice(
        `Draf AI diterapkan (keyakinan ${Math.round(d.kepercayaan * 100)}%). Mohon periksa & edit sebelum mengirim.`
      );
    } catch {
      setAiNotice("Gagal menghubungi asisten AI. Lanjutkan pengisian manual.");
    } finally {
      setAiIntakeLoading(false);
    }
  }

  async function runVisionAnalyze() {
    if (!photos[0]) return;
    setVisionLoading(true);
    setAiNotice(null);
    try {
      const fd = new FormData();
      fd.append("photo", photos[0].file);
      const res = await fetch("/api/ai/analyze-photo", { method: "POST", body: fd });
      const data = await res.json();
      if (!data.ok) {
        setAiNotice(data.error || "Analisis foto AI tidak tersedia.");
        return;
      }
      const v = data.analysis as VisionAnalysisResult;
      setVisionResult(v);
      setCategory(v.kategori_disarankan);
      setHazardType(v.jenis_bahaya_disarankan);
      if (!ppeNotes && v.apd_terlihat) setPpeNotes(v.apd_terlihat);
      if (!story.trim()) setStory(v.deskripsi_objektif);
    } catch {
      setAiNotice("Gagal menganalisis foto dengan AI.");
    } finally {
      setVisionLoading(false);
    }
  }

  const speechSupported = useSyncExternalStore(
    () => () => {},
    () => {
      const w = window as unknown as {
        SpeechRecognition?: unknown;
        webkitSpeechRecognition?: unknown;
      };
      return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
    },
    () => false
  );

  // Restore draft from localStorage after hydration
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const now = new Date();
      now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
      setOccurredTime((prev) => prev || now.toISOString().slice(0, 16));
      try {
        const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<DraftState>;
          if (!validInitialZone && parsed.zoneSlug) setZoneSlug(parsed.zoneSlug);
          if (!defaultReporterName && parsed.reporterName) setReporterName(parsed.reporterName);
          if (parsed.reporterRef) setReporterRef(parsed.reporterRef);
          if (parsed.story) setStory(parsed.story);
          if (parsed.title) setTitle(parsed.title);
          if (parsed.category) setCategory(parsed.category);
          if (parsed.escalationLevel) setEscalationLevel(parsed.escalationLevel);
          if (parsed.hazardType) setHazardType(parsed.hazardType);
          if (typeof parsed.hasVictim === "boolean") setHasVictim(parsed.hasVictim);
          if (parsed.injuryDescription) setInjuryDescription(parsed.injuryDescription);
          if (parsed.ppeNotes) setPpeNotes(parsed.ppeNotes);
          if (typeof parsed.areaSecured === "boolean") setAreaSecured(parsed.areaSecured);
        }
        const rawOutbox = localStorage.getItem(OUTBOX_STORAGE_KEY);
        if (rawOutbox) {
          const arr = JSON.parse(rawOutbox) as unknown[];
          setOutboxCount(arr.length);
        }
      } catch {
        // ignore invalid localStorage
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [validInitialZone, defaultReporterName]);

  // Persist draft in localStorage
  useEffect(() => {
    if (receipt) return;
    try {
      const draft: DraftState = {
        zoneSlug,
        reporterName,
        reporterRef,
        story,
        title,
        category,
        escalationLevel,
        hazardType,
        hasVictim,
        injuryDescription,
        ppeNotes,
        areaSecured,
      };
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // ignore quota errors
    }
  }, [
    zoneSlug,
    reporterName,
    reporterRef,
    story,
    title,
    category,
    escalationLevel,
    hazardType,
    hasVictim,
    injuryDescription,
    ppeNotes,
    areaSecured,
    receipt,
  ]);

  // Flush offline outbox when online
  const flushOutbox = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      const raw = localStorage.getItem(OUTBOX_STORAGE_KEY);
      if (!raw) return;
      const items = JSON.parse(raw) as Array<Record<string, unknown>>;
      if (items.length === 0) return;

      const remaining: Array<Record<string, unknown>> = [];
      let rejectedError: string | null = null;
      for (const item of items) {
        try {
          const res = await fetch("/api/reports", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(item),
          });
          if (!res.ok) {
            if (res.status === 429 || res.status >= 500) {
              remaining.push(item);
            } else {
              const errData = (await res.json().catch(() => null)) as { error?: string } | null;
              rejectedError =
                errData?.error || "Salah satu laporan antrean ditolak server karena data tidak valid.";
            }
          }
        } catch {
          remaining.push(item);
        }
      }
      localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(remaining));
      setOutboxCount(remaining.length);
      if (rejectedError) {
        setError(rejectedError);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void flushOutbox();
    }, 50);
    window.addEventListener("online", flushOutbox);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", flushOutbox);
    };
  }, [flushOutbox]);

  function startDictation() {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = "id-ID";
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setStory((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const next = [...photos];
    for (const file of files) {
      if (next.length >= 5) break;
      next.push({ file, previewUrl: URL.createObjectURL(file) });
    }
    setPhotos(next);
    e.target.value = "";
  }

  function removePhoto(idx: number) {
    setPhotos((prev) => {
      const target = prev[idx];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== idx);
    });
  }

  const rule = useMemo(() => ESCALATION_MATRIX[escalationLevel], [escalationLevel]);
  const photoMandatory = requiresPhoto(escalationLevel);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setQueuedNotice(null);

    if (!zoneSlug) {
      setError("Silakan pilih zona bengkel tempat kejadian berlangsung.");
      return;
    }

    if (reporterName.trim().length < 2) {
      setError("Nama pelapor wajib diisi (minimal 2 karakter).");
      return;
    }

    const effectiveChronology = story.trim();
    if (effectiveChronology.length < 5) {
      setError("Mohon ceritakan kronologi kejadian minimal 5 karakter.");
      return;
    }

    const effectiveTitle =
      title.trim() ||
      effectiveChronology.split(/[.!?\n]/)[0]?.trim().slice(0, 80) ||
      "Temuan K3 Bengkel";

    if (photoMandatory && photos.length === 0) {
      setError(
        "Tingkat Kerusakan Alat Berat mewajibkan minimal 1 foto bukti kondisi alat."
      );
      return;
    }

    const occurredTimestamp = occurredTime ? new Date(occurredTime).getTime() : Date.now();

    // Offline fallback queue (for reports without binary files)
    if (!navigator.onLine && photos.length === 0) {
      const payload = {
        title: effectiveTitle,
        category,
        escalationLevel,
        hazardType,
        zoneSlug,
        reporterName: reporterName.trim(),
        reporterRef: reporterRef.trim() || null,
        occurredAt: Number.isFinite(occurredTimestamp) ? occurredTimestamp : Date.now(),
        chronology: effectiveChronology,
        hasVictim,
        injuryDescription: injuryDescription.trim() || null,
        ppeNotes: ppeNotes.trim() || null,
        source: initialSource,
        inspectionWeek: inspectionWeek || null,
      };
      const existing = JSON.parse(localStorage.getItem(OUTBOX_STORAGE_KEY) || "[]") as unknown[];
      existing.push(payload);
      localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(existing));
      setOutboxCount(existing.length);
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      setQueuedNotice(
        "Sinyal sedang offline. Laporan disimpan ke antrean perangkat dan akan terkirim otomatis saat koneksi kembali."
      );
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("title", effectiveTitle);
      formData.append("category", category);
      formData.append("escalationLevel", escalationLevel);
      formData.append("hazardType", hazardType);
      formData.append("zoneSlug", zoneSlug);
      formData.append("reporterName", reporterName.trim());
      if (reporterRef.trim()) formData.append("reporterRef", reporterRef.trim());
      formData.append(
        "occurredAt",
        String(Number.isFinite(occurredTimestamp) ? occurredTimestamp : Date.now())
      );
      formData.append("chronology", effectiveChronology);
      formData.append("hasVictim", String(hasVictim));
      if (injuryDescription.trim())
        formData.append("injuryDescription", injuryDescription.trim());
      if (ppeNotes.trim()) formData.append("ppeNotes", ppeNotes.trim());
      formData.append("source", initialSource);
      if (inspectionWeek) formData.append("inspectionWeek", inspectionWeek);

      for (const p of photos) {
        formData.append("photos", p.file);
      }

      const res = await fetch("/api/reports", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan laporan.");
        return;
      }

      localStorage.removeItem(DRAFT_STORAGE_KEY);
      for (const p of photos) URL.revokeObjectURL(p.previewUrl);
      setPhotos([]);
      setReceipt(data.report);
    } catch {
      if (photos.length === 0) {
        try {
          const fallbackPayload = {
            title: effectiveTitle,
            category,
            escalationLevel,
            hazardType,
            zoneSlug,
            reporterName: reporterName.trim(),
            reporterRef: reporterRef.trim() || null,
            occurredAt: Number.isFinite(occurredTimestamp) ? occurredTimestamp : Date.now(),
            chronology: effectiveChronology,
            hasVictim,
            injuryDescription: injuryDescription.trim() || null,
            ppeNotes: ppeNotes.trim() || null,
            source: initialSource,
            inspectionWeek: inspectionWeek || null,
          };
          const existing = JSON.parse(
            localStorage.getItem(OUTBOX_STORAGE_KEY) || "[]"
          ) as unknown[];
          existing.push(fallbackPayload);
          localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(existing));
          setOutboxCount(existing.length);
          localStorage.removeItem(DRAFT_STORAGE_KEY);
          setQueuedNotice(
            "Koneksi terputus. Laporan disimpan ke antrean perangkat dan akan terkirim otomatis saat online."
          );
          return;
        } catch {
          // fall through to generic error
        }
      }
      setError("Koneksi terputus saat mengirim laporan. Draf Anda tetap tersimpan aman.");
    } finally {
      setSubmitting(false);
    }
  }

  if (receipt) {
    return (
      <Card className="mx-auto max-w-2xl border-teal-500/40">
        <CardHeader className="space-y-3 border-b border-border bg-teal-50/70 dark:bg-teal-950/30">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="safe">Laporan Tercatat</Badge>
            <span className="font-mono text-sm font-extrabold text-foreground">
              {receipt.code}
            </span>
          </div>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-1 h-7 w-7 shrink-0 text-teal-700 dark:text-teal-400" />
            <div>
              <CardTitle className="text-xl font-extrabold">{receipt.title}</CardTitle>
              <CardDescription className="mt-1">
                Zona: <strong className="text-foreground">{receipt.zoneName}</strong> • Penerima:{" "}
                <strong className="text-foreground">{receipt.recipientLabel}</strong>
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 pt-5">
          <div className="rounded-xl border border-border bg-muted/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Batas Waktu Penanganan (SLA)
              </span>
              <SlaBadge
                slaState="on_track"
                dueAt={receipt.dueAt}
                escalationLevel={receipt.escalationLevel}
                status="dilaporkan"
              />
            </div>
            <p className="mt-2 font-mono text-sm font-bold text-foreground">
              Tenggat: {formatJakartaDateTime(receipt.dueAt)} WIB
            </p>
          </div>

          <div className="rounded-xl border border-amber-400/60 bg-amber-50 p-4 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
            <div className="flex items-start gap-2.5">
              <PhoneCall className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
              <div className="space-y-1">
                <p className="text-sm font-bold">
                  Pengingat Tahap 2 Alur Resmi: Lapor Lisan ke Kepala Bengkel
                </p>
                <p className="text-xs leading-relaxed">
                  Segera beri tahu Kepala Bengkel atau Petugas K3 secara langsung bila risiko masih
                  memerlukan pengamanan area. Terima kasih telah menjaga keselamatan tim tanpa
                  saling menyalahkan!
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              size="lg"
              onClick={() => {
                setReceipt(null);
                setStory("");
                setTitle("");
                setCategory("kondisi_tidak_aman");
                setEscalationLevel("bahaya_hampir_celaka");
                setHazardType("lantai_licin");
                setInjuryDescription("");
                setPpeNotes("");
                setHasVictim(false);
                setAiDraftMeta(null);
                setAiNotice(null);
                setVisionResult(null);
              }}
            >
              Buat Laporan Lain
            </Button>
            <Link
              href={`/laporan/${receipt.id}`}
              className="inline-flex h-12 items-center justify-center rounded-xl border border-border bg-card px-5 text-sm font-semibold hover:bg-muted"
            >
              Lihat Detail Laporan
            </Link>
            <Link
              href="/peta"
              className="inline-flex h-12 items-center justify-center rounded-xl border border-border bg-card px-5 text-sm font-semibold hover:bg-muted"
            >
              Buka Denah Hidup
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-3xl space-y-5">
      {/* Offline Outbox Notice */}
      {outboxCount > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950">
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4" />
            <span>{outboxCount} laporan menunggu koneksi internet untuk dikirim otomatis.</span>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={flushOutbox}>
            Coba Kirim Sekarang
          </Button>
        </div>
      )}

      {queuedNotice && (
        <div className="rounded-xl border border-teal-400 bg-teal-50 p-4 text-sm font-semibold text-teal-950">
          {queuedNotice}
        </div>
      )}

      {/* 1. Banner Tanggap Darurat (Tahap 1) */}
      <div className="rounded-xl border-2 border-amber-500/60 bg-amber-50/80 p-4 dark:bg-amber-950/30">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={areaSecured}
              onChange={(e) => setAreaSecured(e.target.checked)}
              className="mt-1 h-5 w-5 shrink-0 rounded border-amber-600 accent-amber-600"
            />
            <span className="text-sm leading-snug">
              <strong className="block font-extrabold text-amber-950 dark:text-amber-200">
                Tahap 1 — Tanggap Darurat: Sudah mengamankan lokasi sekitar?
              </strong>
              <span className="text-xs text-amber-900/90 dark:text-amber-300/90">
                Matikan sumber bahaya, beri tanda area licin, atau hentikan alat bermasalah sebelum
                mengisi formulir.
              </span>
            </span>
          </label>
          <Link
            href="/darurat"
            className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 text-xs font-bold text-white shadow-xs transition-colors hover:bg-red-700"
          >
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            <span>Ada Korban Berat? Tekan DARURAT</span>
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-400 bg-red-50 px-4 py-3 text-sm font-semibold text-red-900 dark:bg-red-950/60 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {/* 2. Pemilih Zona Bengkel (Komponen 2: Lokasi) */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-amber-600" aria-hidden="true" />
              <CardTitle>Lokasi / Zona Bengkel</CardTitle>
            </div>
            {initialSource === "qr" && zoneSlug && (
              <Badge variant="safe">Terisi Otomatis dari QR</Badge>
            )}
          </div>
          <CardDescription>
            Pilih area kerja tempat kondisi atau kejadian ditemukan (target sentuh besar).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {zones.map((z) => {
              const selected = zoneSlug === z.slug;
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => setZoneSlug(z.slug)}
                  className={`flex min-h-12 flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-all cursor-pointer ${
                    selected
                      ? "border-amber-600 bg-amber-500/15 ring-2 ring-amber-500/40"
                      : "border-border bg-background hover:bg-muted"
                  }`}
                >
                  <span className="text-xs font-bold text-foreground sm:text-sm">{z.name}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">/{z.slug}</span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* 3. Kotak Cerita Besar + Dikte Suara (Komponen 3: Kronologi Fakta) */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Ceritakan Apa yang Terjadi</CardTitle>
              <CardDescription>
                Tulis singkat dengan bahasa sehari-hari. Fokus pada fakta dan kondisi kerja, bukan
                menyalahkan rekan.
              </CardDescription>
            </div>
            {speechSupported && (
              <Button
                type="button"
                variant={listening ? "destructive" : "outline"}
                size="sm"
                onClick={startDictation}
                className="h-10"
              >
                {listening ? (
                  <>
                    <MicOff className="h-4 w-4" />
                    <span>Mendengarkan...</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" />
                    <span>Dikte Suara</span>
                  </>
                )}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="story">Kronologi Kejadian (Wajib)</Label>
              {aiStatus.textEnabled ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={aiIntakeLoading}
                  onClick={runAiIntake}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{aiIntakeLoading ? "Merapikan..." : "Rapikan dengan AI"}</span>
                </Button>
              ) : aiStatus.loaded ? (
                <span className="text-[11px] text-muted-foreground">
                  {aiStatus.reason === "disabled"
                    ? "Mode Manual (AI_ENABLED=false)"
                    : aiStatus.missing && aiStatus.missing.length > 0
                      ? `Mode Manual (belum diatur: ${aiStatus.missing.join(", ")})`
                      : "Mode Manual (AI belum aktif)"}
                </span>
              ) : null}
            </div>
            <Textarea
              id="story"
              required
              rows={4}
              value={story}
              onChange={(e) => setStory(e.target.value)}
              placeholder="Contoh: Tadi oli mesin menetes dekat Lift 2, lantai jadi licin dan teknisi hampir terpeleset..."
              className="text-base"
            />
          </div>

          {aiNotice && (
            <div className="rounded-lg border border-teal-400/60 bg-teal-50/70 px-3 py-2 text-xs font-semibold text-teal-900 dark:bg-teal-950/30 dark:text-teal-200">
              {aiNotice}
            </div>
          )}

          {aiDraftMeta && (aiDraftMeta.info_kurang.length > 0 || aiDraftMeta.tindakan_segera_disarankan.length > 0) && (
            <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/60 p-3 text-xs dark:border-amber-800 dark:bg-amber-950/20">
              {aiDraftMeta.tindakan_segera_disarankan.length > 0 && (
                <div>
                  <p className="font-bold text-foreground">Tindakan Segera Disarankan:</p>
                  <ul className="list-disc pl-4 text-muted-foreground">
                    {aiDraftMeta.tindakan_segera_disarankan.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}
              {aiDraftMeta.info_kurang.length > 0 && (
                <div>
                  <p className="font-bold text-amber-900 dark:text-amber-300">
                    Hal yang perlu dilengkapi/dikonfirmasi:
                  </p>
                  <ul className="list-disc pl-4 text-amber-800 dark:text-amber-200">
                    {aiDraftMeta.info_kurang.map((info, i) => (
                      <li key={i}>{info}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {aiStatus.textEnabled && (
            <NeutralCheckPanel
              chronology={story}
              onApplyNeutral={(txt) => setStory(txt)}
            />
          )}

          <div className="space-y-1.5">
            <Label htmlFor="title">Ringkasan Judul Laporan (Opsional, otomatis diisi bila kosong)</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Misal: Tumpahan oli dekat Lift Hidrolik 2"
            />
          </div>
        </CardContent>
      </Card>

      {/* 4. Detail 4 Komponen Formulir & Klasifikasi Matriks */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Komponen Formulir Resmi &amp; Klasifikasi SLA</CardTitle>
          <CardDescription>
            Melengkapi 4 komponen formulir: Identitas Pelapor, Waktu &amp; Lokasi, Kronologi, dan
            Bukti Visual.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Komponen 1: Identitas Pelapor */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="reporterName">Nama Pelapor (Wajib)</Label>
              <Input
                id="reporterName"
                required
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
                placeholder="Nama lengkap Anda"
                className="h-12 text-base"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reporterRef">Shift / Bagian (Opsional)</Label>
              <Input
                id="reporterRef"
                value={reporterRef}
                onChange={(e) => setReporterRef(e.target.value)}
                placeholder="Misal: Shift Pagi / Servis Umum"
                className="h-12"
              />
            </div>
          </div>

          {/* Komponen 2: Waktu Kejadian & Jenis Bahaya */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="occurredTime">Waktu Kejadian</Label>
              <Input
                id="occurredTime"
                type="datetime-local"
                value={occurredTime}
                onChange={(e) => setOccurredTime(e.target.value)}
                className="h-12"
              />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="hazardType">Potensi Bahaya Bengkel</Label>
              <Select
                id="hazardType"
                value={hazardType}
                onChange={(e) => setHazardType(e.target.value as ExtendedHazardType)}
                className="h-12 truncate"
              >
                {HAZARD_TYPES.map((h) => (
                  <option key={h} value={h}>
                    {HAZARD_META[h].label} — {HAZARD_META[h].description}
                  </option>
                ))}
                <option value="lainnya">Lainnya</option>
              </Select>
            </div>
          </div>

          {/* Kategori Kejadian & Tingkat Eskalasi */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="category">Kategori Kejadian</Label>
              <Select
                id="category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ReportCategory)}
                className="h-12 truncate"
              >
                {REPORT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_META[c].label} (Cth: {CATEGORY_META[c].example})
                  </option>
                ))}
              </Select>
            </div>

            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="escalationLevel">Tingkat Eskalasi &amp; Batas Waktu</Label>
              <Select
                id="escalationLevel"
                value={escalationLevel}
                onChange={(e) => setEscalationLevel(e.target.value as EscalationLevel)}
                className="h-12 truncate"
              >
                {Object.values(ESCALATION_MATRIX).map((m) => (
                  <option key={m.level} value={m.level}>
                    {m.categoryLabel} ({m.deadlineLabel})
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {/* Matriks Info Box */}
          <div className="rounded-xl border border-border bg-muted/50 p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
                <Clock className="h-4 w-4 text-amber-600" />
                <span>Batas Waktu: {rule.deadlineLabel}</span>
              </span>
              <span className="font-semibold text-teal-700 dark:text-teal-400">
                Penerima: {rule.recipientLabel} • Media: {rule.mediaLabel}
              </span>
            </div>
          </div>

          {/* Korban & APD */}
          <div className="space-y-3 rounded-xl border border-border p-3.5">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold">
              <input
                type="checkbox"
                checked={hasVictim}
                onChange={(e) => setHasVictim(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-amber-600"
              />
              <span>Terdapat teknisi/staf yang mengalami cedera fisik</span>
            </label>

            {hasVictim && (
              <div className="space-y-1.5">
                <Label htmlFor="injuryDescription">Deskripsi Cedera &amp; Penanganan Awal</Label>
                <Input
                  id="injuryDescription"
                  value={injuryDescription}
                  onChange={(e) => setInjuryDescription(e.target.value)}
                  placeholder="Misal: Luka gores di tangan kanan, sudah dibersihkan di Pos P3K"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="ppeNotes">Catatan APD Terkait (Opsional)</Label>
              <Input
                id="ppeNotes"
                value={ppeNotes}
                onChange={(e) => setPpeNotes(e.target.value)}
                placeholder="Misal: Sepatu safety & sarung tangan terpakai"
              />
            </div>
          </div>

          {/* Komponen 4: Bukti Visual */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>
                Bukti Visual / Foto Area {photoMandatory ? "(WAJIB untuk Kerusakan Alat Berat)" : "(Opsional)"}
              </Label>
              <span className="text-xs text-muted-foreground">Maks 5 foto • 5 MB/foto</span>
            </div>

            {photoMandatory && photos.length === 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Sesuai matriks K3, Kerusakan Alat Berat wajib melampirkan foto (Formulir &amp; Foto).</span>
              </div>
            )}

            <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-input bg-muted/30 px-4 py-3 text-sm font-semibold text-foreground transition-colors hover:border-amber-500 hover:bg-muted/60">
              <Camera className="h-5 w-5 text-amber-600" aria-hidden="true" />
              <span>Ambil Foto Kamera / Pilih Gambar</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                multiple
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            {photos.length > 0 && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {photos.map((p, idx) => (
                    <div
                      key={p.previewUrl}
                      className="relative overflow-hidden rounded-lg border border-border bg-muted"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.previewUrl}
                        alt={`Foto bukti ${idx + 1}`}
                        className="h-24 w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removePhoto(idx)}
                        aria-label={`Hapus foto ${idx + 1}`}
                        className="absolute top-1 right-1 inline-flex h-7 w-7 items-center justify-center rounded-full bg-red-600 text-white shadow-xs cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {aiStatus.visionEnabled && (
                  <div className="space-y-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={visionLoading}
                      onClick={runVisionAnalyze}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{visionLoading ? "Menganalisis Foto..." : "Analisis Foto dengan AI"}</span>
                    </Button>
                    {visionResult && (
                      <div className="rounded-xl border border-teal-400/50 bg-teal-50/50 p-3 text-xs space-y-1 dark:bg-teal-950/25">
                        <p className="font-bold text-foreground">Hasil Analisis Visual AI:</p>
                        <p className="text-foreground">{visionResult.deskripsi_objektif}</p>
                        <p className="text-muted-foreground">
                          Bahaya terlihat: {visionResult.bahaya_terlihat.join(", ") || "—"} • APD:{" "}
                          {visionResult.apd_terlihat}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Button type="submit" size="xl" className="w-full" disabled={submitting}>
        <Send className="h-5 w-5" aria-hidden="true" />
        <span>{submitting ? "Mengirim Laporan..." : "Kirim Laporan K3"}</span>
      </Button>
    </form>
  );
}
