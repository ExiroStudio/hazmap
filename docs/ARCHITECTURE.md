# Arsitektur Hazmap

Dokumen ini menjelaskan arsitektur teknis aplikasi monolitik **Hazmap** ("Peta Bengkel Hidup") berbasis **Next.js 16.5.1 (App Router)**, **SQLite + Drizzle ORM**, dan **OmniRoute AI Gateway**.

## 1. Diagram Komponen Sistem

```mermaid
flowchart TB
  subgraph Client["Browser / Ponsel Teknisi & Petugas"]
    QR["Scan QR Zona (/z/[slug]) → /rekam?zona=..."]
    Suara["Layar Rekam Satu Tombol (/ & /rekam) + IndexedDB Outbox"]
    Lapor["Form Teks (/lapor) + Offline Outbox"]
    Cek["Lacak Publik Tersanitasi (/cek/[kode])"]
    Peta["Denah Bengkel Hidup (/peta) • Poll 15s"]
    Mgmt["Buku Log (/laporan) • Papan (/papan) • KPI (/dashboard) • Inspeksi (/inspeksi)"]
    Darurat["Mode Darurat (/darurat)"]
  end

  subgraph NextServer["Next.js 16 Standalone Server (Node.js 24 LTS)"]
    Proxy["src/proxy.ts (JWT Session Gate)"]
    Routes["App Router Pages & Route Handlers (/api/*)"]
    Domain["Domain Pure Logic (escalation.ts, credibility.ts, heatmap.ts, kpi.ts, reporter.ts)"]
    Media["Media Pipeline (sharp WebP & ffmpeg mono 16kHz MP3, strip metadata)"]
    Timer["instrumentation.ts (Migrations + 60s SLA Escalation + Daily Audio Retention)"]
  end

  subgraph Storage["Volume Persisten (/data)"]
    SQLite[("SQLite + WAL (/data/hazmap.db)")]
    Uploads["Foto WebP & Audio MP3 (/data/uploads)"]
  end

  OmniRoute["OmniRoute AI Gateway (/v1/chat/completions • Text / Vision / Audio)"]

  QR --> Routes
  Suara --> Routes
  Lapor --> Routes
  Cek --> Routes
  Peta --> Routes
  Mgmt --> Proxy --> Routes
  Darurat --> Routes

  Routes --> Domain
  Routes --> Media
  Routes --> SQLite
  Media --> Uploads
  Timer --> SQLite
  Timer --> Uploads
  Routes -->|Server-only, tanpa PII, fallback jika mati| OmniRoute
```

## 2. Alur Pelaporan & Eskalasi SLA

```mermaid
sequenceDiagram
  actor Teknisi
  participant Lapor as "/lapor (+ AI Opsional)"
  participant API as "POST /api/reports"
  participant Domain as "escalation.ts"
  participant DB as "SQLite (reports + report_events)"
  participant Map as "/peta & /dashboard"

  Teknisi->>Lapor: Pindai QR (/z/lift-2) & isi kronologi/foto
  opt AI_ENABLED=true
    Lapor->>API: POST /api/ai/intake (tanpa identitas pelapor)
    API-->>Lapor: Draf terstruktur + reconcileEscalation()
  end
  Teknisi->>API: Kirim laporan (multipart/form-data)
  API->>Domain: computeDueAt(level, reportedAt, workdaySettings)
  API->>DB: Simpan report + attachments WebP + event "created"
  API-->>Teknisi: Kode HZ-YYYY-NNNN + countdown SLA + pengingat Tahap 2
  Map->>DB: Polling 15s / baca data -> escalateOverdueReports()
  alt Melewati dueAt
    DB->>DB: Set escalatedAt & catat event "escalated" (idempoten)
    Map-->>Teknisi: Tampilkan OverdueBanner & denyut zona merah
  end
```

## 3. Alur Lapor Suara, Keterpercayaan & Verifikasi

```mermaid
sequenceDiagram
  actor Pelapor
  participant Rekam as "/ & /rekam (Identity di localStorage)"
  participant VoiceAPI as "POST /api/laporan/suara"
  participant Media as "ffmpeg + ffprobe"
  participant DB as "SQLite + /data/uploads/audio"
  participant AI as "OmniRoute Audio AI (Zero PII)"
  actor PetugasK3 as "Petugas K3"

  Pelapor->>Rekam: Rekam suara (≤ 60 dtk) & isi identitas sekali
  Rekam->>VoiceAPI: Multipart audio + identitas + zona opsional
  VoiceAPI->>Media: Validasi magic bytes, durasi ≤ 65s, normalisasi MP3 mono 16kHz (strip metadata) & SHA-256
  VoiceAPI->>DB: Simpan segera (source="suara", aiStatus="menunggu", SLA sementara 1x24j)
  VoiceAPI-->>Pelapor: Kode Pelacak publik acak + pengingat Tahap 2
  par Tugas latar belakang in-process
    VoiceAPI->>AI: Kirim hanya MP3 base64 & zona (tanpa nama/kontak)
    AI-->>VoiceAPI: VoiceIntakeResult (transkrip, kategori, eskalasi, detail_spesifik, indikasi_iseng)
    VoiceAPI->>DB: reconcileEscalation(), tautkan laporan serupa 72j, hitung credibilityScore (0-100)
  end
  PetugasK3->>DB: Putar audio (/api/lampiran/[id]), lihat identitas & transkrip, verifikasi lapangan + konfirmasi identitas
  Pelapor->>DB: Cek progres lewat /cek/[kode] (status tersanitasi tanpa identitas/audio)
```
