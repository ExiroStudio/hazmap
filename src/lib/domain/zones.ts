import type { ZoneGeometry } from "@/lib/db/schema";

export interface DefaultZoneDef {
  id: string;
  slug: string;
  name: string;
  riskTypes: string[];
  geometry: ZoneGeometry;
  description: string;
  sortOrder: number;
}

export const DEFAULT_ZONES: DefaultZoneDef[] = [
  {
    id: "zone-lift-1",
    slug: "lift-1",
    name: "Lift Hidrolik 1",
    riskTypes: ["alat_angkat", "lantai_licin"],
    geometry: { x: 60, y: 70, width: 170, height: 190, kind: "lift" },
    description: "2-post lift servis umum untuk kendaraan niaga ringan dan MPV.",
    sortOrder: 1,
  },
  {
    id: "zone-lift-2",
    slug: "lift-2",
    name: "Lift Hidrolik 2",
    riskTypes: ["alat_angkat", "lantai_licin"],
    geometry: { x: 255, y: 70, width: 170, height: 190, kind: "lift" },
    description: "2-post lift servis berat, suspensi, dan perbaikan kaki-kaki.",
    sortOrder: 2,
  },
  {
    id: "zone-lift-3",
    slug: "lift-3",
    name: "Lift Hidrolik 3",
    riskTypes: ["alat_angkat"],
    geometry: { x: 450, y: 70, width: 170, height: 190, kind: "lift" },
    description: "2-post lift pemeriksaan cepat (express maintenance).",
    sortOrder: 3,
  },
  {
    id: "zone-tune-up",
    slug: "area-tune-up",
    name: "Area Tune-Up & Emisi",
    riskTypes: ["bahan_b3"],
    geometry: { x: 650, y: 70, width: 240, height: 190, kind: "bay" },
    description: "Area penyetelan mesin, uji emisi, dan selang ekstraksi gas buang.",
    sortOrder: 4,
  },
  {
    id: "zone-ruang-las",
    slug: "ruang-las",
    name: "Ruang Las & Body Repair",
    riskTypes: ["percikan_api", "bahan_b3"],
    geometry: { x: 915, y: 70, width: 225, height: 230, kind: "bay" },
    description: "Area pengelasan MIG/listrik, gerinda, dan perbaikan panel bodi.",
    sortOrder: 5,
  },
  {
    id: "zone-lantai-servis",
    slug: "lantai-servis",
    name: "Lantai Servis Utama",
    riskTypes: ["lantai_licin"],
    geometry: { x: 60, y: 290, width: 560, height: 175, kind: "bay" },
    description: "Jalur lintasan kerja utama, penempatan dongkrak lantai, dan jalur teknisi.",
    sortOrder: 6,
  },
  {
    id: "zone-ganti-oli",
    slug: "area-ganti-oli",
    name: "Area Ganti Oli & Fluida",
    riskTypes: ["lantai_licin", "bahan_b3"],
    geometry: { x: 650, y: 290, width: 240, height: 175, kind: "bay" },
    description: "Pit penggantian oli mesin, transmisi, dan penampungan cairan rem.",
    sortOrder: 7,
  },
  {
    id: "zone-gudang-b3",
    slug: "gudang-b3",
    name: "Gudang B3 & Oli Bekas",
    riskTypes: ["bahan_b3", "percikan_api"],
    geometry: { x: 915, y: 325, width: 225, height: 305, kind: "storage" },
    description: "Penyimpanan drum oli bekas, thinner, cat, dan cairan mudah terbakar.",
    sortOrder: 8,
  },
  {
    id: "zone-meja-kepala",
    slug: "meja-kepala-bengkel",
    name: "Meja Kepala Bengkel",
    riskTypes: [],
    geometry: { x: 60, y: 495, width: 280, height: 135, kind: "office" },
    description: "Pos koordinasi harian, Buku Log K3 fisik, dan Papan Bahaya tim.",
    sortOrder: 9,
  },
  {
    id: "zone-pos-p3k",
    slug: "pos-p3k",
    name: "Pos P3K & Jalur Evakuasi",
    riskTypes: [],
    geometry: { x: 365, y: 495, width: 255, height: 135, kind: "p3k" },
    description: "Kotak P3K lengkap, eyewash darurat, tandu lipat, dan APAR utama.",
    sortOrder: 10,
  },
];
