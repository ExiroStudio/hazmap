"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MapPin,
  Mic,
  PhoneCall,
  RotateCcw,
  Send,
  ShieldAlert,
  Square,
  WifiOff,
} from "lucide-react";
import {
  ReporterIdentitySheet,
  loadSavedReporterIdentity,
  type SavedReporterIdentity,
} from "@/components/voice/reporter-identity-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { REPORTER_ROLE_LABELS, type UserRole } from "@/lib/domain/constants";
import { mapUserRoleToReporterRole } from "@/lib/domain/reporter";
import {
  enqueueOfflineVoiceReport,
  listOfflineVoiceReports,
  removeOfflineVoiceReport,
} from "@/lib/voice/offline-outbox";

type RecorderPhase =
  | "idle"
  | "requesting"
  | "permission_denied"
  | "insecure_context"
  | "recording"
  | "review"
  | "submitting"
  | "success";

interface VoiceReportScreenProps {
  zone: { slug: string; name: string } | null;
  p3kPhone: string;
  turnstileSiteKey?: string;
  loggedInUser?: {
    name: string;
    role: UserRole;
  } | null;
}

interface SuccessReceipt {
  publicCode: string;
  aiStatus: "menunggu" | "berhasil" | "gagal";
  isSevereEmergency: boolean;
  offlineQueued?: boolean;
}

const MAX_RECORDING_SECONDS = 60;
const WARNING_SECONDS = 50;

function pickSupportedAudioMime(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined;
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/ogg",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return undefined;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function sanitizeTel(phone: string): string {
  return phone.replace(/[^+\d]/g, "");
}

function fileExtensionForMime(mime: string): string {
  if (mime.includes("mp4") || mime.includes("m4a")) return "mp4";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("wav")) return "wav";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  return "webm";
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: { sitekey: string; callback: (token: string) => void }
      ) => string;
    };
  }
}

export function VoiceReportScreen({
  zone,
  p3kPhone,
  turnstileSiteKey = "",
  loggedInUser = null,
}: VoiceReportScreenProps) {
  const [phase, setPhase] = useState<RecorderPhase>("idle");
  const [identity, setIdentity] = useState<SavedReporterIdentity | null>(() => {
    if (loggedInUser) {
      return {
        name: loggedInUser.name,
        role: mapUserRoleToReporterRole(loggedInUser.role),
        contact: "",
      };
    }
    return null;
  });
  const [identitySheetOpen, setIdentitySheetOpen] = useState(false);

  const [elapsedSec, setElapsedSec] = useState(0);
  const [levelBars, setLevelBars] = useState<number[]>([12, 18, 14, 22, 16, 20, 14, 12]);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedMime, setRecordedMime] = useState<string>("audio/webm");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [recordedDuration, setRecordedDuration] = useState(0);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SuccessReceipt | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [offlineBanner, setOfflineBanner] = useState<string | null>(null);
  const [extraPhotoStatus, setExtraPhotoStatus] = useState<string | null>(null);
  const [extraPhotoBusy, setExtraPhotoBusy] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const elapsedRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const turnstileRef = useRef<HTMLDivElement | null>(null);

  // Load persisted reporter identity after hydration
  useEffect(() => {
    if (loggedInUser) return;
    const t = window.setTimeout(() => {
      const saved = loadSavedReporterIdentity();
      if (saved) {
        setIdentity(saved);
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [loggedInUser]);

  // Keep previewUrlRef synced for unmount cleanup
  useEffect(() => {
    previewUrlRef.current = previewUrl;
  }, [previewUrl]);

  // Flush IndexedDB voice outbox when back online
  const flushOfflineQueue = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const queued = await listOfflineVoiceReports();
    setPendingOfflineCount(queued.length);
    if (queued.length === 0) return;

    let sent = 0;
    for (const item of queued) {
      try {
        const fd = new FormData();
        const ext = fileExtensionForMime(item.mimeType);
        fd.append("audio", item.audioBlob, `rekaman-offline.${ext}`);
        fd.append("pelapor_nama", item.reporterName);
        fd.append("pelapor_peran", item.reporterRole);
        if (item.reporterContact) fd.append("pelapor_kontak", item.reporterContact);
        if (item.zoneSlug) fd.append("zona", item.zoneSlug);
        fd.append("durasi", String(item.durationSec));

        const res = await fetch("/api/laporan/suara", { method: "POST", body: fd });
        if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
          await removeOfflineVoiceReport(item.id);
          if (res.ok) sent += 1;
        }
      } catch {
        break;
      }
    }

    const remaining = await listOfflineVoiceReports();
    setPendingOfflineCount(remaining.length);
    if (sent > 0 && remaining.length === 0) {
      setOfflineBanner(`${sent} laporan suara offline berhasil dikirim ke server.`);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      flushOfflineQueue();
    }, 0);
    const onOnline = () => {
      flushOfflineQueue();
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("online", onOnline);
    };
  }, [flushOfflineQueue]);

  // Poll AI status after successful submit while aiStatus === "menunggu"
  useEffect(() => {
    if (!receipt || receipt.offlineQueued || receipt.aiStatus !== "menunggu") return;
    let active = true;
    const interval = window.setInterval(async () => {
      try {
        const res = await fetch(
          `/api/laporan/${encodeURIComponent(receipt.publicCode)}/status`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          aiStatus?: "menunggu" | "berhasil" | "gagal";
          isSevereEmergency?: boolean;
        };
        if (active && data.aiStatus) {
          setReceipt((prev) =>
            prev
              ? {
                  ...prev,
                  aiStatus: data.aiStatus ?? prev.aiStatus,
                  isSevereEmergency: Boolean(data.isSevereEmergency),
                }
              : prev
          );
        }
      } catch {
        // ignore transient poll failure
      }
    }, 3000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [receipt]);

  // Optional Cloudflare Turnstile script when configured
  useEffect(() => {
    if (!turnstileSiteKey || phase !== "review" || !turnstileRef.current) return;
    const renderWidget = () => {
      if (window.turnstile && turnstileRef.current) {
        turnstileRef.current.innerHTML = "";
        window.turnstile.render(turnstileRef.current, {
          sitekey: turnstileSiteKey,
          callback: (tok: string) => setTurnstileToken(tok),
        });
      }
    };
    if (window.turnstile) {
      renderWidget();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = renderWidget;
    document.head.appendChild(script);
  }, [turnstileSiteKey, phase]);

  const releaseRecordingResources = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      releaseRecordingResources();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, [releaseRecordingResources]);

  const stopRecording = useCallback(() => {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate([30, 40, 30]);
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      releaseRecordingResources();
    }
  }, [releaseRecordingResources]);

  async function startRecording() {
    setErrorMsg(null);
    if (
      typeof window === "undefined" ||
      !window.isSecureContext ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setPhase("insecure_context");
      return;
    }

    setPhase("requesting");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;

      if (typeof navigator.vibrate === "function") {
        navigator.vibrate(40);
      }

      // Request Screen Wake Lock while recording
      if ("wakeLock" in navigator && typeof navigator.wakeLock?.request === "function") {
        navigator.wakeLock
          .request("screen")
          .then((sentinel) => {
            wakeLockRef.current = sentinel;
          })
          .catch(() => {});
      }

      // Live audio level meter via AnalyserNode
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          source.connect(analyser);
          const bins = new Uint8Array(analyser.frequencyBinCount);

          const updateLevels = () => {
            analyser.getByteFrequencyData(bins);
            const nextBars: number[] = [];
            for (let i = 0; i < 8; i++) {
              const val = bins[i * 2] ?? 0;
              nextBars.push(Math.max(12, Math.min(100, Math.round((val / 255) * 100))));
            }
            setLevelBars(nextBars);
            rafRef.current = requestAnimationFrame(updateLevels);
          };
          rafRef.current = requestAnimationFrame(updateLevels);
        }
      } catch {
        // Fallback static animation if AudioContext unavailable
      }

      const preferredMime = pickSupportedAudioMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;
      const actualMime = recorder.mimeType || preferredMime || "audio/webm";

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: actualMime });
        if (previewUrlRef.current) {
          URL.revokeObjectURL(previewUrlRef.current);
        }
        const url = URL.createObjectURL(blob);
        setRecordedBlob(blob);
        setRecordedMime(actualMime);
        setPreviewUrl(url);
        setRecordedDuration(Math.max(1, elapsedRef.current));
        releaseRecordingResources();
        setPhase("review");
      };

      recorder.start(250);
      elapsedRef.current = 0;
      setElapsedSec(0);
      setPhase("recording");

      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsedSec(elapsedRef.current);
        if (elapsedRef.current >= MAX_RECORDING_SECONDS) {
          stopRecording();
        }
      }, 1000);
    } catch (err) {
      releaseRecordingResources();
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setPhase("permission_denied");
      } else {
        setErrorMsg("Mikrofon tidak dapat diakses. Pastikan tidak sedang dipakai aplikasi lain.");
        setPhase("idle");
      }
    }
  }

  function resetToIdle() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setRecordedBlob(null);
    setElapsedSec(0);
    setRecordedDuration(0);
    setErrorMsg(null);
    setReceipt(null);
    setExtraPhotoStatus(null);
    setPhase("idle");
  }

  async function submitVoiceReport() {
    if (!recordedBlob || phase === "submitting") return;
    if (!identity) {
      setErrorMsg("Mohon lengkapi Identitas Pelapor terlebih dahulu sebelum mengirim.");
      return;
    }

    setPhase("submitting");
    setErrorMsg(null);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      const queuedOk = await enqueueOfflineVoiceReport({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        audioBlob: recordedBlob,
        mimeType: recordedMime,
        durationSec: recordedDuration,
        reporterName: identity.name,
        reporterRole: identity.role,
        reporterContact: identity.contact,
        zoneSlug: zone?.slug ?? null,
        createdAt: Date.now(),
      });
      if (queuedOk) {
        const list = await listOfflineVoiceReports();
        setPendingOfflineCount(list.length);
        setReceipt({
          publicCode: "MENUNGGU-SINYAL",
          aiStatus: "menunggu",
          isSevereEmergency: false,
          offlineQueued: true,
        });
        setPhase("success");
      } else {
        setErrorMsg("Perangkat sedang offline dan penyimpanan sementara penuh.");
        setPhase("review");
      }
      return;
    }

    try {
      const fd = new FormData();
      const ext = fileExtensionForMime(recordedMime);
      fd.append("audio", recordedBlob, `laporan-suara.${ext}`);
      fd.append("pelapor_nama", identity.name);
      fd.append("pelapor_peran", identity.role);
      if (identity.contact) fd.append("pelapor_kontak", identity.contact);
      if (zone?.slug) fd.append("zona", zone.slug);
      fd.append("durasi", String(recordedDuration));
      if (turnstileToken) fd.append("turnstile_token", turnstileToken);

      const res = await fetch("/api/laporan/suara", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal mengirim laporan suara.");
        setPhase("review");
        return;
      }

      setReceipt({
        publicCode: data.publicCode,
        aiStatus: data.aiStatus ?? "menunggu",
        isSevereEmergency: Boolean(data.isSevereEmergency),
      });
      setPhase("success");
    } catch {
      const queuedOk = await enqueueOfflineVoiceReport({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        audioBlob: recordedBlob,
        mimeType: recordedMime,
        durationSec: recordedDuration,
        reporterName: identity.name,
        reporterRole: identity.role,
        reporterContact: identity.contact,
        zoneSlug: zone?.slug ?? null,
        createdAt: Date.now(),
      });
      if (queuedOk) {
        const list = await listOfflineVoiceReports();
        setPendingOfflineCount(list.length);
        setReceipt({
          publicCode: "MENUNGGU-SINYAL",
          aiStatus: "menunggu",
          isSevereEmergency: false,
          offlineQueued: true,
        });
        setPhase("success");
      } else {
        setErrorMsg("Koneksi gagal. Silakan coba kirim ulang.");
        setPhase("review");
      }
    }
  }

  async function handleAddExtraPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !receipt || receipt.offlineQueued) return;
    setExtraPhotoBusy(true);
    setExtraPhotoStatus(null);
    try {
      const fd = new FormData();
      fd.append("photo", file);
      const res = await fetch(`/api/cek/${encodeURIComponent(receipt.publicCode)}`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setExtraPhotoStatus(data.error || "Gagal mengunggah foto bukti.");
      } else {
        setExtraPhotoStatus("Foto bukti berhasil ditambahkan ke laporan.");
      }
    } catch {
      setExtraPhotoStatus("Gagal mengunggah foto karena gangguan jaringan.");
    } finally {
      setExtraPhotoBusy(false);
    }
  }

  async function copyTrackingCode() {
    if (!receipt || receipt.offlineQueued) return;
    try {
      await navigator.clipboard.writeText(receipt.publicCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  const textReportHref = zone
    ? `/lapor?zona=${encodeURIComponent(zone.slug)}&sumber=qr`
    : "/lapor";

  return (
    <div className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-xl flex-col justify-between px-4 py-5 sm:px-6">
      {/* Top context strip: QR location + reporter chip + offline banner */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="warning">Lapor Suara K3</Badge>
            {zone && (
              <Badge variant="safe" className="gap-1 px-3 py-1 text-xs font-bold">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Lokasi: {zone.name} ✓</span>
              </Badge>
            )}
          </div>
          <Link
            href="/darurat"
            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-red-600/10 px-2.5 text-xs font-bold text-red-700 hover:bg-red-600/20 dark:text-red-400"
          >
            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Darurat Berat</span>
          </Link>
        </div>

        {pendingOfflineCount > 0 && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>
              {pendingOfflineCount} rekaman tersimpan di HP, akan dikirim otomatis saat ada sinyal.
            </span>
          </div>
        )}

        {offlineBanner && (
          <div
            role="status"
            className="rounded-xl border border-teal-400 bg-teal-50 px-3.5 py-2.5 text-xs font-semibold text-teal-900 dark:bg-teal-950/40 dark:text-teal-200"
          >
            {offlineBanner}
          </div>
        )}
      </div>

      {/* Center Stage */}
      <div className="my-6 flex flex-1 flex-col items-center justify-center text-center">
        {/* Live status announcer for screen readers */}
        <div className="sr-only" aria-live="polite">
          {phase === "idle" && "Siap merekam. Ketuk tombol besar untuk memulai."}
          {phase === "requesting" && "Meminta izin mikrofon."}
          {phase === "recording" && `Sedang merekam, ${elapsedSec} detik.`}
          {phase === "review" && "Rekaman selesai. Tinjau lalu tekan Kirim."}
          {phase === "submitting" && "Sedang mengirim laporan suara."}
          {phase === "success" && "Laporan suara berhasil dikirim."}
        </div>

        {/* IDLE / REQUESTING / RECORDING */}
        {(phase === "idle" || phase === "requesting" || phase === "recording") && (
          <div className="flex w-full flex-col items-center gap-6">
            {/* Reporter Identity Chip */}
            {identity && phase === "idle" && (
              <div className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-xs font-semibold text-foreground shadow-xs">
                <span>
                  Pelapor: <strong>{identity.name}</strong> · {REPORTER_ROLE_LABELS[identity.role]}
                </span>
                {!loggedInUser && (
                  <button
                    type="button"
                    onClick={() => setIdentitySheetOpen(true)}
                    className="rounded-md bg-muted px-2 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-500/20 dark:text-amber-300 cursor-pointer"
                  >
                    Ubah
                  </button>
                )}
              </div>
            )}

            {/* Status Text */}
            <div className="space-y-2">
              {phase === "recording" ? (
                <>
                  <p className="font-mono text-5xl font-black tracking-tight text-red-600 tabular-nums dark:text-red-400">
                    {formatTimer(elapsedSec)}
                  </p>
                  <p className="text-sm font-bold text-foreground">
                    {elapsedSec >= WARNING_SECONDS
                      ? `Sisa ${MAX_RECORDING_SECONDS - elapsedSec} detik — berhenti otomatis di 60 detik`
                      : "Sedang merekam... Ketuk tombol merah untuk berhenti"}
                  </p>
                </>
              ) : phase === "requesting" ? (
                <>
                  <h1 className="text-2xl font-extrabold text-foreground">
                    Meminta Izin Mikrofon...
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    Ketuk &ldquo;Izinkan&rdquo; pada dialog browser agar suara dapat direkam.
                  </p>
                </>
              ) : (
                <>
                  <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
                    Ketuk untuk merekam laporan
                  </h1>
                  <p className="mx-auto max-w-sm text-sm text-muted-foreground">
                    Sebut: <strong>di mana</strong>, <strong>apa yang terjadi</strong>,{" "}
                    <strong>ada yang terluka atau tidak</strong>.
                  </p>
                </>
              )}
            </div>

            {/* Live AnalyserNode Meter */}
            {phase === "recording" && (
              <div
                aria-hidden="true"
                className="flex h-12 items-end justify-center gap-1.5"
              >
                {levelBars.map((val, idx) => (
                  <div
                    key={idx}
                    className="w-2.5 rounded-full bg-red-600 transition-all duration-75 dark:bg-red-400"
                    style={{ height: `${Math.max(18, val)}%` }}
                  />
                ))}
              </div>
            )}

            {/* Giant Thumb-Zone Circular Button */}
            <button
              type="button"
              disabled={phase === "requesting"}
              onClick={phase === "recording" ? stopRecording : startRecording}
              aria-label={
                phase === "recording"
                  ? "Hentikan rekaman laporan suara"
                  : "Mulai rekam laporan suara"
              }
              style={{
                width: "min(70vw, 320px)",
                height: "min(70vw, 320px)",
                minWidth: "176px",
                minHeight: "176px",
              }}
              className={`relative flex flex-col items-center justify-center gap-3 rounded-full text-white shadow-xl transition-transform active:scale-95 focus-visible:outline-4 focus-visible:outline-amber-400 cursor-pointer ${
                phase === "recording"
                  ? "bg-red-600 hover:bg-red-700 ring-8 ring-red-500/30 animate-pulse"
                  : "bg-[#D97706] hover:bg-amber-700"
              }`}
            >
              {phase === "requesting" ? (
                <Loader2 className="h-16 w-16 animate-spin" aria-hidden="true" />
              ) : phase === "recording" ? (
                <>
                  <Square className="h-14 w-14 fill-white" aria-hidden="true" />
                  <span className="text-lg font-black tracking-wide uppercase">BERHENTI</span>
                </>
              ) : (
                <>
                  <Mic className="h-16 w-16" aria-hidden="true" />
                  <span className="text-lg font-black tracking-wide uppercase">REKAM</span>
                </>
              )}
            </button>

            {errorMsg && (
              <p
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-800 dark:bg-red-950/60 dark:text-red-200"
              >
                {errorMsg}
              </p>
            )}
          </div>
        )}

        {/* PERMISSION DENIED */}
        {phase === "permission_denied" && (
          <div className="w-full space-y-4 rounded-2xl border border-amber-400 bg-card p-5 text-left shadow-sm">
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h1 className="text-lg font-extrabold">Izin Mikrofon Ditolak</h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Untuk merekam suara, izinkan akses mikrofon dengan langkah berikut:
            </p>
            <div className="space-y-3 text-xs">
              <div className="rounded-xl bg-muted/60 p-3">
                <p className="font-bold text-foreground">Chrome Android:</p>
                <p className="mt-1 text-muted-foreground">
                  Ketuk ikon gembok / pengaturan di bilah alamat → <strong>Izin (Permissions)</strong> →
                  aktifkan <strong>Mikrofon</strong> → muat ulang halaman.
                </p>
              </div>
              <div className="rounded-xl bg-muted/60 p-3">
                <p className="font-bold text-foreground">Safari iOS (iPhone):</p>
                <p className="mt-1 text-muted-foreground">
                  Ketuk <strong>aA / ikon Pengaturan Situs</strong> di bilah alamat Safari →{" "}
                  <strong>Pengaturan Situs Web</strong> → ubah <strong>Mikrofon</strong> ke{" "}
                  <strong>Izinkan</strong>.
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                size="lg"
                onClick={startRecording}
                className="min-h-[56px] flex-1"
              >
                Coba Aktifkan Mikrofon Lagi
              </Button>
              <Link
                href={textReportHref}
                className="inline-flex min-h-[56px] items-center justify-center rounded-xl border border-border px-4 text-sm font-bold hover:bg-muted"
              >
                Tulis Laporan Saja
              </Link>
            </div>
          </div>
        )}

        {/* INSECURE CONTEXT / NO GETUSERMEDIA */}
        {phase === "insecure_context" && (
          <div className="w-full space-y-4 rounded-2xl border border-red-300 bg-card p-5 text-left shadow-sm">
            <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h1 className="text-lg font-extrabold">Mikrofon Memerlukan Koneksi HTTPS</h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Browser ponsel memblokir akses mikrofon pada alamat HTTP non-lokal. Gunakan alamat{" "}
              <code className="font-mono font-bold">https://...</code> atau lanjutkan dengan
              formulir ketik cepat.
            </p>
            <Link
              href={textReportHref}
              className="inline-flex min-h-[56px] w-full items-center justify-center rounded-xl bg-amber-600 px-5 text-base font-bold text-white hover:bg-amber-700"
            >
              Tulis Laporan di Formulir K3 →
            </Link>
          </div>
        )}

        {/* REVIEW / SUBMITTING */}
        {(phase === "review" || phase === "submitting") && (
          <div className="w-full space-y-4 text-left">
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-lg font-extrabold text-foreground">Tinjau Rekaman</h1>
                  <p className="text-xs text-muted-foreground">
                    Durasi: <strong className="font-mono">{formatTimer(recordedDuration)}</strong>
                  </p>
                </div>
                {identity && (
                  <div className="flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold">
                    <span>
                      {identity.name} · {REPORTER_ROLE_LABELS[identity.role]}
                    </span>
                    {!loggedInUser && (
                      <button
                        type="button"
                        onClick={() => setIdentitySheetOpen(true)}
                        className="font-bold text-amber-700 underline dark:text-amber-400 cursor-pointer"
                      >
                        Ubah
                      </button>
                    )}
                  </div>
                )}
              </div>

              {previewUrl && (
                <audio
                  controls
                  src={previewUrl}
                  className="w-full"
                  aria-label="Pemutar pratinjau rekaman suara"
                />
              )}

              <p className="text-xs text-muted-foreground">
                Rekaman suara dan nama Anda disimpan sebagai bukti dan hanya bisa diakses petugas K3.
              </p>
            </div>

            {/* First-time Identity Sheet inline right above KIRIM */}
            {!identity && (
              <ReporterIdentitySheet
                open={true}
                inline={true}
                initialValue={null}
                onSave={(saved) => {
                  setIdentity(saved);
                  setErrorMsg(null);
                }}
              />
            )}

            {turnstileSiteKey && identity && (
              <div ref={turnstileRef} className="flex justify-center" />
            )}

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 dark:bg-red-950/60 dark:text-red-200"
              >
                {errorMsg}
              </div>
            )}

            {identity && (
              <div className="space-y-2.5">
                <Button
                  type="button"
                  size="lg"
                  disabled={phase === "submitting"}
                  onClick={submitVoiceReport}
                  className="min-h-[64px] w-full gap-2 rounded-2xl bg-[#D97706] text-lg font-black text-white hover:bg-amber-700"
                >
                  {phase === "submitting" ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>MENGIRIM LAPORAN...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-5 w-5" />
                      <span>KIRIM LAPORAN</span>
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={phase === "submitting"}
                  onClick={resetToIdle}
                  className="min-h-[56px] w-full gap-2 rounded-2xl text-sm font-bold"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Rekam Ulang</span>
                </Button>
              </div>
            )}
          </div>
        )}

        {/* SUCCESS */}
        {phase === "success" && receipt && (
          <div className="w-full space-y-5 rounded-2xl border border-teal-500/40 bg-card p-6 text-center shadow-sm">
            <div className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-400">
              <CheckCircle2 className="h-10 w-10" aria-hidden="true" />
            </div>

            {receipt.offlineQueued ? (
              <div className="space-y-2">
                <h1 className="text-xl font-extrabold text-foreground">
                  Tersimpan di HP, Akan Dikirim Saat Ada Sinyal
                </h1>
                <p className="text-sm text-muted-foreground">
                  Rekaman dan identitas pelapor aman tersimpan di perangkat. Pengiriman berjalan
                  otomatis saat koneksi kembali.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <h1 className="text-xl font-extrabold text-foreground">
                    Laporan Anda Diterima
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    AI sedang menyusun laporan, Anda tidak perlu menunggu.
                  </p>
                </div>

                <div className="rounded-2xl border border-border bg-muted/50 p-4 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Kode Pelacak Laporan
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <span className="font-mono text-2xl font-black tracking-widest text-foreground sm:text-3xl">
                      {receipt.publicCode}
                    </span>
                    <button
                      type="button"
                      onClick={copyTrackingCode}
                      aria-label="Salin kode pelacak"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card hover:bg-muted cursor-pointer"
                    >
                      {copiedCode ? (
                        <Check className="h-4 w-4 text-teal-600" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Status pemrosesan AI:{" "}
                    <strong>
                      {receipt.aiStatus === "menunggu"
                        ? "Sedang menyusun..."
                        : receipt.aiStatus === "berhasil"
                          ? "Selesai disusun"
                          : "Akan dilengkapi manual Petugas K3"}
                    </strong>
                  </p>
                </div>

                {/* Severe emergency callout if AI detects fatal / heavy injury */}
                {receipt.isSevereEmergency && (
                  <div className="space-y-2 rounded-2xl border-2 border-red-500 bg-red-50 p-4 text-left dark:bg-red-950/50">
                    <p className="text-sm font-extrabold text-red-800 dark:text-red-200">
                      Terindikasi Kecelakaan Berat / Darurat!
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <a
                        href={`tel:${sanitizeTel(p3kPhone)}`}
                        className="inline-flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 text-sm font-extrabold text-white hover:bg-red-700"
                      >
                        <PhoneCall className="h-4 w-4" />
                        <span>Hubungi Petugas P3K ({p3kPhone})</span>
                      </a>
                      <Link
                        href="/darurat"
                        className="inline-flex min-h-[56px] items-center justify-center rounded-xl border border-red-400 bg-card px-4 text-sm font-bold text-red-700 dark:text-red-300"
                      >
                        Buka Mode Darurat
                      </Link>
                    </div>
                  </div>
                )}

                {/* Stage 2 Reminder */}
                <div className="rounded-xl border border-amber-400/60 bg-amber-50/70 px-4 py-3 text-left text-xs text-amber-950 dark:bg-amber-950/35 dark:text-amber-200">
                  <strong>Pengingat Tahap 2 (Alur Resmi):</strong> Segera lakukan{" "}
                  <strong>Lapor Lisan ke Kepala Bengkel</strong> apabila lokasi masih berisiko atau
                  membutuhkan penanganan langsung.
                </div>

                {/* Secondary optional photo upload + track link */}
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-bold text-foreground hover:bg-muted cursor-pointer">
                    <Camera className="h-4 w-4 text-amber-600" />
                    <span>{extraPhotoBusy ? "Mengunggah..." : "Tambah Foto Bukti"}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      className="sr-only"
                      disabled={extraPhotoBusy}
                      onChange={handleAddExtraPhoto}
                    />
                  </label>
                  <Link
                    href={`/cek/${encodeURIComponent(receipt.publicCode)}`}
                    className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-bold text-foreground hover:bg-muted"
                  >
                    <ExternalLink className="h-4 w-4 text-teal-700" />
                    <span>Pantau Status Laporan</span>
                  </Link>
                </div>

                {extraPhotoStatus && (
                  <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                    {extraPhotoStatus}
                  </p>
                )}
              </>
            )}

            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={resetToIdle}
              className="min-h-[56px] w-full font-bold"
            >
              Buat Laporan Suara Lain
            </Button>
          </div>
        )}
      </div>

      {/* Footer link to text form + identity trigger */}
      <div className="space-y-2 border-t border-border pt-4 text-center text-xs text-muted-foreground">
        <p>
          Tidak bisa bicara sekarang?{" "}
          <Link href={textReportHref} className="font-bold text-amber-700 underline dark:text-amber-400">
            Tulis laporan
          </Link>{" "}
          •{" "}
          <Link href="/tentang" className="font-semibold hover:text-foreground">
            Materi K3 &amp; SMK3
          </Link>
        </p>
        {!loggedInUser && !identity && phase === "idle" && (
          <button
            type="button"
            onClick={() => setIdentitySheetOpen(true)}
            className="font-semibold text-foreground underline cursor-pointer"
          >
            Isi Identitas Pelapor Sekarang (Opsional)
          </button>
        )}
      </div>

      {/* Modal sheet for editing/clearing identity */}
      <ReporterIdentitySheet
        open={identitySheetOpen}
        initialValue={identity}
        onSave={(saved) => {
          setIdentity(saved);
          setIdentitySheetOpen(false);
        }}
        onClear={() => {
          setIdentity(null);
          setIdentitySheetOpen(false);
        }}
        onClose={() => setIdentitySheetOpen(false)}
      />
    </div>
  );
}
