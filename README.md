# Hazmap — Peta Bengkel Hidup & Sistem Pelaporan K3 Bengkel Mobil

**Hazmap** (*Hazard + Map*) adalah aplikasi web prototype edukasi untuk **Sistem Pelaporan K3 Bengkel Mobil**, menggabungkan **denah bengkel SVG interaktif yang hidup**, eskalasi SLA otomatis, dan asisten AI (*OmniRoute*, opsional dengan fallback manual penuh) yang berfokus pada **"budaya lapor tanpa saling menyalahkan"**.

> Mengacu pada **Permenaker No. 03/MEN/1998** (batas wajib lapor kecelakaan kerja ke Disnaker **2 × 24 jam**) dan **PP No. 50 Tahun 2012** (SMK3). Aplikasi ini adalah prototype edukasi dan bukan pengganti konsultasi resmi dengan ahli K3 atau Disnaker.

---

## Fitur Utama

- **Lapor Suara Satu Tombol (`/` & `/rekam`)**: Layar pelaporan publik tanpa login dengan satu tombol bulat besar di zona jempol (`≥ 176px`), pengukur level mikrofon (`AnalyserNode`), henti otomatis 60 detik, Screen Wake Lock, dan antrean offline `IndexedDB`. Komponen **Identitas Pelapor** diisi sekali lalu diingat di perangkat (`localStorage`), dan tidak pernah dikirim ke AI.
- **Pipeline Audio & Verifikasi Keterpercayaan**: Normalisasi `ffmpeg` (mono 16 kHz ~32 kbps MP3 tanpa metadata), transkrip + draf AI audio (`OMNIROUTE_MODEL_AUDIO`), deteksi laporan serupa 72 jam, skor keterpercayaan deterministik (0–100 + alasan), status verifikasi lapangan oleh Petugas K3, serta halaman lacak publik tersanitasi `/cek/[kode]`.
- **Denah Bengkel Hidup (`/peta`)**: Peta SVG interaktif `1200×700` dengan 10 zona bengkel, skor risiko berbobot status verifikasi, arsiran non-warna + badge angka + denyut zona kritis, polling 15 detik dengan animasi ping, drawer detail zona, dan filter waktu/bahaya/status.
- **Pelaporan Teks Ramah Ponsel (`/lapor` & `/z/[slug]`)**: Tidak wajib login. Target sentuh besar untuk teknisi, checklist *Tanggap Darurat* 1 baris, dikte suara (Web Speech API), unggah & kompresi foto ke WebP tanpa EXIF (`sharp`), penyimpanan draf + antrean offline (`localStorage`), dan pengingat *Lapor Lisan* di layar sukses.
- **5+ Fitur AI OmniRoute (Server-Only, Opsional)**:
  1. *Intake Teks & Suara*: Mengubah cerita bebas maupun rekaman MP3 menjadi draf 4 komponen formulir + transkrip apa adanya + rekonsiliasi aturan eskalasi deterministik.
  2. *Pemeriksa Bahasa Netral*: Mendeteksi kalimat menyalahkan individu dan menawarkan versi objektif 1 klik.
  3. *Analisis Foto* (aktif bila `OMNIROUTE_MODEL_VISION` diisi): Deskripsi objektif bahaya & APD terlihat.
  4. *Investigator 5 Mengapa*: Chat terpandu + Evaluasi Alat + konversi rekomendasi 1 klik sesuai **Hierarki Pengendalian** (*Eliminasi → Rekayasa Teknis → Administratif & APD*).
  5. *Ringkasan Mingguan Kepala Bengkel*: Narasi agregat 7 hari (termasuk statistik verifikasi tanpa identitas) + 3 rekomendasi prioritas.
- **Eskalasi SLA & Mode Darurat (`/darurat`)**: Countdown tenggat otomatis sesuai matriks 4 tingkat, banner eskalasi otomatis, panduan tanggap darurat, tombol telepon `tel:`, dan generator draf laporan Disnaker + naskah telepon (selalu memerlukan pengiriman & konfirmasi manual).
- **Buku Log K3 (`/laporan`), Papan Bahaya (`/papan`), Checklist Inspeksi (`/inspeksi`), Cetak QR (`/zona/qr`), Dashboard KPI (`/dashboard`), & Peta Jaringan (`/jaringan`)**.

---

## Stack Teknologi

- **Framework**: Next.js `16.5.1` (App Router, `cacheComponents: true`, `reactCompiler: true`, `output: 'standalone'`)
- **Bahasa & UI**: TypeScript strict, React `19.3.1`, Tailwind CSS `4.3.3`, `lucide-react`, Recharts, Leaflet (OSM)
- **Database**: SQLite (`better-sqlite3` + Drizzle ORM, WAL mode, volume `/data`)
- **Media, Keamanan & Auth**: `ffmpeg` / `ffprobe`, `sharp`, `jose` (cookie sesi `HttpOnly`), `bcryptjs`, `zod`, rate limit `HMAC(IP)` harian di memori, dukungan opsional Cloudflare Turnstile
- **Runtime & Package Manager**: Node.js `24 LTS` + `bun@1.4.3`
- **Testing**: Vitest (domain/AI/auth/upload/voice pipeline/retention) & Playwright (e2e smoke & voice test)

---

## Setup Lokal

1. Salin berkas lingkungan:
   ```bash
   cp .env.example .env
   ```
   Isi `SESSION_SECRET` (minimal 32 karakter acak) dan `SEED_DEMO_PASSWORD`. Pastikan `ffmpeg` dan `ffprobe` terpasang di sistem (`apt install ffmpeg` atau `brew install ffmpeg`).
2. Pasang dependensi:
   ```bash
   bun install
   ```
3. Jalankan migrasi & seed demo:
   ```bash
   bun run db:migrate
   bun run db:seed
   ```
   Untuk mengosongkan data laporan, investigasi, tindak lanjut, inspeksi, & foto sambil mempertahankan akun `users` (dan `zones`/`settings`):
   ```bash
   bun run db:reset-data
   # atau di dalam container Docker:
   docker compose exec hazmap node scripts/reset-data.mjs
   ```
4. Jalankan server pengembangan:
   ```bash
   bun run dev
   ```
   Buka `http://localhost:3000`.

### Perintah Verifikasi
```bash
bun run lint       # ESLint
bun run typecheck  # next typegen + tsc --noEmit
bun run test       # Vitest unit/domain/voice tests
bun run build      # Production build (standalone)
bun run test:e2e   # Playwright end-to-end smoke & voice tests
```

### Akun Demo (`DEMO_MODE=true`)
Saat `DEMO_MODE=true`, halaman `/masuk` menampilkan pemilih peran cepat untuk:
- `teknisi@hazmap.local` (`teknisi`)
- `kepala@hazmap.local` (`kepala_bengkel`)
- `k3@hazmap.local` (`petugas_k3`)
- `manajemen@hazmap.local` (`manajemen`)

Semua kata sandi demo mengikuti `SEED_DEMO_PASSWORD` pada `.env`. **Wajib set `DEMO_MODE=false` di produksi.**

---

## Variabel Lingkungan (`.env.example`)

| Variabel | Keterangan | Contoh / Default |
|---|---|---|
| `APP_URL` | URL publik untuk pembuatan Kode QR (`https://...` di produksi) | `http://localhost:3000` |
| `SESSION_SECRET` | Kunci tanda tangan cookie JWT (wajib di produksi, min 32 char) | — |
| `DATABASE_URL` | Lokasi SQLite | `file:./data/hazmap.db` (Docker: `file:/data/hazmap.db`) |
| `UPLOAD_DIR` | Direktori simpan foto WebP & audio MP3 | `./data/uploads` (Docker: `/data/uploads`) |
| `WORKSHOP_NAME` | Nama bengkel di header & QR | `Bengkel Contoh Nusantara` |
| `WORKDAY_END` | Jam akhir kerja (WIB) untuk SLA tingkat 1 | `17:00` |
| `WORKDAYS` | Hari kerja (`0`=Min .. `6`=Sab) | `1,2,3,4,5,6` |
| `DEMO_MODE` | Tampilkan pemilih peran cepat di `/masuk` | `false` (produksi) |
| `SEED_DEMO_PASSWORD` | Password akun demo saat `bun run db:seed` | — |
| `OMNIROUTE_BASE_URL` | Base URL gateway AI OpenAI-kompatibel (mendukung URL lokal/internal seperti `http://127.0.0.1:20128/v1`) | — |
| `OMNIROUTE_API_KEY` | Kunci API OmniRoute (hanya server) | — |
| `OMNIROUTE_MODEL_TEXT` | Model teks utama | — |
| `OMNIROUTE_MODEL_VISION` | Model vision (kosong = tombol analisis foto disembunyikan) | — |
| `OMNIROUTE_MODEL_AUDIO` | Model audio untuk transkrip & intake suara | `antigravity/gemini-3.1-flash-lite` |
| `AI_REASONING_EFFORT_AUDIO` | Parameter `reasoning_effort` untuk model audio | `low` |
| `AI_PROXY_TOKEN` | Token Bearer opsional untuk endpoint penerus `/api/ai/v1/*` (jika kosong, memakai `OMNIROUTE_API_KEY`) | — |
| `AI_ENABLED` | Aktif/nonaktifkan fitur AI | `true` |
| `AI_TIMEOUT_MS` | Timeout panggilan AI teks (ms) | `30000` |
| `AUDIO_RETENTION_DAYS` | Retensi simpan berkas audio (hari) sebelum dihapus otomatis | `180` |
| `MAX_PUBLIC_REPORTS_PER_DAY` | Batas maksimal laporan suara publik harian | `200` |
| `TRUST_PROXY` | Baca `X-Forwarded-For` untuk rate limit jika berada di belakang reverse proxy | `false` |
| `TURNSTILE_SITE_KEY` | Site key Cloudflare Turnstile (opsional, kosong = nonaktif) | — |
| `TURNSTILE_SECRET_KEY` | Secret key Cloudflare Turnstile (opsional) | — |
| `EMERGENCY_*_PHONE` | Nomor kontak placeholder P3K, Pimpinan, Disnaker | — |

### Endpoint Proxy OmniRoute (`/api/ai/v1/*`)
Jika OmniRoute berjalan secara lokal/internal tanpa domain publik, klien atau aplikasi lain tetap dapat memanggil API AI melalui domain Hazmap menggunakan `baseURL`:
- `https://<domain-hazmap>/api/ai/v1` (mendukung `GET /models`, `POST /chat/completions`, `POST /completions`, `POST /embeddings`, `POST /responses`, termasuk mode streaming SSE).
- Akses dilindungi oleh sesi login Hazmap atau header `Authorization: Bearer <AI_PROXY_TOKEN>` (atau `<OMNIROUTE_API_KEY>` bila `AI_PROXY_TOKEN` kosong), dan diteruskan server-side ke `OMNIROUTE_BASE_URL`.

---

## Wajib HTTPS untuk Mikrofon Ponsel

Browser ponsel (Chrome Android dan Safari iOS) **memblokir `navigator.mediaDevices.getUserMedia` jika situs dibuka lewat `http://` selain `localhost`**. Untuk memakai fitur **Lapor Suara Satu Tombol** dari HP di bengkel, jalankan Hazmap di belakang reverse proxy TLS:

1. **Menggunakan Caddy** (otomatis menerbitkan sertifikat TLS Let's Encrypt):
   ```caddyfile
   hazmap.bengkel-anda.com {
     reverse_proxy 127.0.0.1:3000
   }
   ```
2. **Atau menggunakan Cloudflare Tunnel (`cloudflared`)** jika server tidak memiliki IP publik:
   ```bash
   cloudflared tunnel --url http://127.0.0.1:3000
   ```
3. Set variabel lingkungan di `.env`:
   ```env
   APP_URL=https://hazmap.bengkel-anda.com
   TRUST_PROXY=true
   ```
   Jika diakses lewat HTTP non-lokal, layar `/rekam` tetap menampilkan penjelasan ramah serta tombol cepat ke formulir teks `/lapor`.

---

## Menjalankan dengan Docker

### Dari Source Lokal (`docker-compose.dev.yml`)
```bash
docker compose -f docker-compose.dev.yml up --build -d
curl http://localhost:3000/api/health
```

### Dari Image GHCR (`docker-compose.yml`)
1. Siapkan `.env` di server (isi `SESSION_SECRET`, `APP_URL`, `TRUST_PROXY`, dll).
2. Jika paket GHCR bersifat **privat**, login terlebih dahulu di server menggunakan Personal Access Token (PAT) GitHub dengan izin **`read:packages`**:
   ```bash
   echo "<GITHUB_PAT_READ_PACKAGES>" | docker login ghcr.io -u <GITHUB_USERNAME> --password-stdin
   ```
   Untuk mengubah visibilitas paket menjadi publik/privat di GitHub: buka **Packages → hazmap → Package settings → Change visibility**.
3. Tarik dan jalankan layanan:
   ```bash
   docker compose pull
   docker compose up -d
   ```

### Dari Image GHCR dengan Mode Demo Aktif (`docker-compose.demo.yml`)
Untuk menjalankan image produksi (`ghcr.io/exirostudio/hazmap:latest`) dengan `DEMO_MODE=true` dan auto-seed saat start pertama:
1. Pastikan `.env` (atau environment shell) mengisi `SESSION_SECRET` (min 32 karakter) dan `SEED_DEMO_PASSWORD` (min 6 karakter).
2. Jalankan:
   ```bash
   docker compose -f docker-compose.demo.yml pull
   docker compose -f docker-compose.demo.yml up -d
   ```

Image menyertakan `ffmpeg` dan `ffprobe`, berjalan sebagai pengguna **non-root** (`hazmap`, UID `1001`), menjalankan migrasi SQLite & pembersihan retensi audio otomatis saat start, dan menyimpan data persisten di volume `/data`. Endpoint `/api/health` melaporkan status `db` dan `ffmpeg`.

---

## CI/CD (GitHub Actions)

- **`.github/workflows/ci.yml`**: Berjalan pada `pull_request` dan `push` ke branch selain `main` (`lint`, `typecheck`, `test`, `build` dengan `ffmpeg` terpasang di runner).
- **`.github/workflows/docker.yml`**: Berjalan pada `push` ke `main`, tag `v*.*.*`, dan `workflow_dispatch`:
  - `verify`: `lint`, `typecheck`, `test`.
  - `build-and-push`: Mempublikasikan `ghcr.io/exirostudio/hazmap` (`latest` untuk `main`, `sha-<short>`, semver tag, dengan `provenance: true` dan cache GHA).
  - `deploy` (nonaktif secara default): Aktif hanya jika GitHub Repository Variable `DEPLOY_ENABLED == 'true'`, membutuhkan Environment `production` dengan secrets:
    - `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_PATH`.

### Verifikasi GitHub Actions
Setelah push ke `main`, buka tab **Actions** pada repositori `ExiroStudio/hazmap`, pastikan workflow **Build & Publish Docker Image** berstatus hijau, lalu cek bagian **Packages** di halaman repositori/organisasi untuk memastikan tag `latest` dan `sha-...` tersedia di `ghcr.io/exirostudio/hazmap`.

---

## Tangkapan Layar & Dokumentasi Tambahan

- `docs/screenshots/rekam-mobile.png` — Layar Lapor Suara Satu Tombol (mobile `360px`)
- `docs/screenshots/verifikasi-petugas.png` — Panel Petugas K3: Pemutar Audio, Skor Keterpercayaan & Verifikasi Lapangan
- `docs/screenshots/peta-bengkel.png` — Denah Bengkel Hidup (desktop)
- `docs/screenshots/lapor-mobile.png` — Formulir Lapor Cepat (mobile `360px`)
- `docs/screenshots/dashboard-kpi.png` — Dashboard KPI & Analitik K3
- `docs/screenshots/darurat-disnaker.png` — Mode Darurat & Draf Laporan Disnaker
- [docs/DECISIONS.md](docs/DECISIONS.md) — Catatan keputusan teknis & arsitektur
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Diagram Mermaid arsitektur & alur data
- [docs/DEMO.md](docs/DEMO.md) — Skrip demo 3 menit & skrip demo suara 2 menit
