# Arsitektur Hazmap

Dokumen ini menjelaskan arsitektur teknis aplikasi monolitik **Hazmap** ("Peta Bengkel Hidup") berbasis **Next.js 16.5.1 (App Router)**, **SQLite + Drizzle ORM**, dan **OmniRoute AI Gateway**.

## 1. Diagram Komponen Sistem

```mermaid
flowchart TB
  subgraph Client["Browser / Ponsel Teknisi & Petugas"]
    QR["Scan QR Zona (/z/[slug])"]
    Lapor["Form Cepat (/lapor) + Offline Outbox"]
    Peta["Denah Bengkel Hidup (/peta) • Poll 15s"]
    Mgmt["Buku Log (/laporan) • Papan (/papan) • KPI (/dashboard) • Inspeksi (/inspeksi)"]
    Darurat["Mode Darurat (/darurat)"]
  end

  subgraph NextServer["Next.js 16 Standalone Server (Node.js 24 LTS)"]
    Proxy["src/proxy.ts (JWT Session Gate)"]
    Routes["App Router Pages & Route Handlers (/api/*)"]
    Domain["Domain Pure Logic (escalation.ts, heatmap.ts, kpi.ts)"]
    Sharp["Image Pipeline (sharp: resize <=1600px, strip EXIF, WebP)"]
    Timer["instrumentation.ts (Migrations + 60s SLA Escalation Check)"]
  end

  subgraph Storage["Volume Persisten (/data)"]
    SQLite[("SQLite + WAL (/data/hazmap.db)")]
    Uploads["Foto WebP (/data/uploads)"]
  end

  OmniRoute["OmniRoute AI Gateway (/v1/chat/completions)"]

  QR --> Routes
  Lapor --> Routes
  Peta --> Routes
  Mgmt --> Proxy --> Routes
  Darurat --> Routes

  Routes --> Domain
  Routes --> Sharp
  Routes --> SQLite
  Sharp --> Uploads
  Timer --> SQLite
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
