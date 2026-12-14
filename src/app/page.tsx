import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Flame,
  FlaskConical,
  LayoutGrid,
  Map as MapIcon,
  PhoneCall,
  QrCode,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const HAZARDS = [
  {
    code: "lantai_licin",
    title: "Lantai Licin",
    desc: "Tumpahan oli memicu risiko terpeleset",
    icon: AlertTriangle,
    tone: "text-amber-600",
  },
  {
    code: "alat_angkat",
    title: "Alat Angkat",
    desc: "Kegagalan dongkrak hidrolik mengancam teknisi",
    icon: Wrench,
    tone: "text-orange-600",
  },
  {
    code: "bahan_b3",
    title: "Bahan B3",
    desc: "Paparan gas buang beracun di ruang servis",
    icon: FlaskConical,
    tone: "text-teal-700",
  },
  {
    code: "percikan_api",
    title: "Percikan Api",
    desc: "Risiko kebakaran saat pengelasan bodi",
    icon: Flame,
    tone: "text-red-600",
  },
];

const STAGES = [
  { step: "01", title: "Tanggap Darurat", desc: "Amankan lokasi segera" },
  { step: "02", title: "Lapor Lisan", desc: "Hubungi kepala bengkel" },
  { step: "03", title: "Isi Formulir", desc: "Catat kronologi lengkap" },
  { step: "04", title: "Investigasi", desc: "Telusuri akar penyebab" },
  { step: "05", title: "Tindak Lanjut", desc: "Terapkan tindakan perbaikan" },
];

const CHANNELS = [
  {
    title: "Kode QR Bengkel",
    desc: "Pindai cepat dari setiap ruang servis",
    icon: QrCode,
    href: "/zona/qr",
  },
  {
    title: "Buku Log K3",
    desc: "Tersedia di meja kepala bengkel",
    icon: BookOpen,
    href: "/laporan",
  },
  {
    title: "Papan Bahaya",
    desc: "Tempel kartu temuan harian tim",
    icon: LayoutGrid,
    href: "/papan",
  },
  {
    title: "Jalur Darurat",
    desc: "Kontak langsung petugas P3K bengkel",
    icon: PhoneCall,
    href: "/darurat",
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl space-y-12 px-4 py-8 sm:px-6 lg:py-12">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-border bg-[#111827] px-6 py-10 text-white shadow-sm sm:px-10 sm:py-14">
        <div className="relative z-10 grid gap-8 lg:grid-cols-[1.35fr_1fr] lg:items-center">
          <div className="space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
              <span>SMK3 • PP No. 50/2012 &amp; Permenaker 03/MEN/1998</span>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
              Peta Bengkel Hidup untuk{" "}
              <span className="text-amber-400">Budaya Lapor Tanpa Saling Menyalahkan</span>
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
              Laporkan tumpahan oli, dongkrak bermasalah, paparan gas buang, atau kejadian hampir
              celaka dalam hitungan detik dari ponsel. Pantau zona panas bengkel secara langsung dan
              kawal tindak lanjut sampai tuntas.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/lapor"
                className="inline-flex h-13 items-center gap-2 rounded-xl bg-amber-600 px-6 text-base font-bold text-white shadow-md transition-colors hover:bg-amber-500"
              >
                <span>Lapor Sekarang</span>
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
              <Link
                href="/peta"
                className="inline-flex h-13 items-center gap-2 rounded-xl border border-slate-600 bg-slate-800/80 px-5 text-base font-semibold text-white transition-colors hover:bg-slate-700"
              >
                <MapIcon className="h-5 w-5 text-teal-400" aria-hidden="true" />
                <span>Buka Denah Hidup</span>
              </Link>
              <Link
                href="/darurat"
                className="inline-flex h-13 items-center gap-2 rounded-xl border border-red-500/40 bg-red-600/20 px-5 text-base font-semibold text-red-200 transition-colors hover:bg-red-600/30"
              >
                <ShieldAlert className="h-5 w-5 text-red-400" aria-hidden="true" />
                <span>Mode Darurat</span>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/80 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Target Kecelakaan Berat
                </span>
                <Badge variant="safe">KPI #1</Badge>
              </div>
              <p className="mt-2 font-mono text-3xl font-extrabold text-teal-400">0</p>
              <p className="text-xs text-slate-400">Batas lapor Disnaker &lt; 2 × 24 jam</p>
            </div>
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/80 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Temuan Ditindaklanjuti
                </span>
                <Badge variant="warning">KPI #2</Badge>
              </div>
              <p className="mt-2 font-mono text-3xl font-extrabold text-amber-400">100%</p>
              <p className="text-xs text-slate-400">Eliminasi, rekayasa teknis, administratif &amp; APD</p>
            </div>
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/80 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Inspeksi Rutin Mingguan
                </span>
                <Badge variant="outline" className="border-slate-600 text-slate-200">
                  KPI #3
                </Badge>
              </div>
              <p className="mt-2 font-mono text-3xl font-extrabold text-white">1×</p>
              <p className="text-xs text-slate-400">Checklist per zona bengkel setiap minggu</p>
            </div>
          </div>
        </div>
      </section>

      {/* 4 Potensi Bahaya */}
      <section className="space-y-4">
        <div className="section-bar">
          <h2 className="text-2xl font-extrabold tracking-tight">
            4 Potensi Bahaya Utama Bengkel
          </h2>
          <p className="text-sm text-muted-foreground">
            Kenali risiko harian di area servis agar dapat dicegah sebelum menimbulkan cedera.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {HAZARDS.map((h) => {
            const Icon = h.icon;
            return (
              <Card key={h.code} className="transition-shadow hover:shadow-md">
                <CardHeader className="pb-2">
                  <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                    <Icon className={`h-5 w-5 ${h.tone}`} aria-hidden="true" />
                  </div>
                  <CardTitle>{h.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription>{h.desc}</CardDescription>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* 5 Tahap Alur Pelaporan */}
      <section className="space-y-4">
        <div className="section-bar">
          <h2 className="text-2xl font-extrabold tracking-tight">Alur Pelaporan Resmi (5 Tahap)</h2>
          <p className="text-sm text-muted-foreground">
            Setiap laporan mengikuti alur terstruktur dari respons darurat hingga perbaikan akar
            masalah.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {STAGES.map((s) => (
            <Card key={s.step}>
              <CardHeader className="pb-2">
                <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400">
                  TAHAP {s.step}
                </span>
                <CardTitle className="text-base">{s.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">{s.desc}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* 4 Kanal Pelaporan Praktis */}
      <section className="space-y-4">
        <div className="section-bar">
          <h2 className="text-2xl font-extrabold tracking-tight">4 Kanal Pelaporan Praktis</h2>
          <p className="text-sm text-muted-foreground">
            Pilih jalur tercepat sesuai situasi di lantai bengkel.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CHANNELS.map((c) => {
            const Icon = c.icon;
            return (
              <Link key={c.title} href={c.href} className="group block">
                <Card className="h-full transition-all group-hover:border-amber-500/50 group-hover:shadow-md">
                  <CardHeader>
                    <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <CardTitle className="flex items-center justify-between">
                      <span>{c.title}</span>
                      <ArrowRight
                        className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </CardTitle>
                    <CardDescription>{c.desc}</CardDescription>
                  </CardHeader>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Ringkasan SLA */}
      <section className="rounded-xl border border-border bg-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-teal-700 dark:text-teal-400">
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>Matriks Batas Waktu Pelaporan Aktif</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Bahaya/Hampir Celaka: akhir jam kerja • Cedera Ringan &amp; Kerusakan Alat Berat: maks
              1 × 24 jam • Kecelakaan Berat/Fatal: segera (&lt; 2 × 24 jam ke Disnaker).
            </p>
          </div>
          <Link
            href="/lapor"
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg bg-[#111827] px-5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
          >
            <CheckCircle2 className="h-4 w-4 text-teal-400" aria-hidden="true" />
            <span>Buat Laporan Baru</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
