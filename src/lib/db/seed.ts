import { eq } from "drizzle-orm";
import { ulid } from "ulid";
import { hashPassword } from "@/lib/auth/password";
import { getDb } from "@/lib/db/client";
import { ensureMigrated } from "@/lib/db/migrate";
import {
  actions,
  attachments,
  branches,
  inspections,
  investigations,
  reportEvents,
  reports,
  settings,
  users,
  zones,
} from "@/lib/db/schema";
import type {
  AiReportStatus,
  ControlLevel,
  EscalationLevel,
  ExtendedHazardType,
  ReportCategory,
  ReportSource,
  ReportStatus,
  ReporterRole,
  UserRole,
  VerificationStatus,
} from "@/lib/domain/constants";
import { computeCredibilityScore } from "@/lib/domain/credibility";
import { computeDueAt, getIsoWeekKey, recipientFor } from "@/lib/domain/escalation";
import { generatePublicCode } from "@/lib/domain/reporter";
import { DEFAULT_ZONES } from "@/lib/domain/zones";

export { DEFAULT_ZONES };

interface ReportTemplate {
  title: string;
  category: ReportCategory;
  escalationLevel: EscalationLevel;
  hazardType: ExtendedHazardType;
  zoneSlug: string;
  reporterName: string;
  reporterRole?: ReporterRole;
  reporterContact?: string | null;
  reporterIdentityConfirmed?: boolean;
  chronology: string;
  hasVictim: boolean;
  injuryDescription: string | null;
  ppeNotes: string;
  status: ReportStatus;
  daysAgo: number;
  hoursOffset?: number;
  forceOverdue?: boolean;
  source: ReportSource;
  withInvestigation?: boolean;
  withActions?: boolean;
  disnakerReported?: boolean;
  // Voice & verification fields
  qrOrigin?: boolean;
  transcript?: string | null;
  aiStatus?: AiReportStatus | null;
  needsManualReview?: boolean;
  verificationStatus?: VerificationStatus;
  verificationNote?: string | null;
  duplicateGroupId?: string | null;
  corroboratingCount?: number;
  sampleAudioDurationSec?: number;
  indikasiIseng?: boolean;
  relevanK3?: boolean;
}

const REPORT_TEMPLATES: ReportTemplate[] = [
  // Hot Zone: area-ganti-oli (multiple open + overdue)
  {
    title: "Ceceran oli mesin di sekitar bak penampung pit 2",
    category: "kondisi_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "lantai_licin",
    zoneSlug: "area-ganti-oli",
    reporterName: "Rizky Pratama",
    chronology:
      "Saat memindahkan bak penampung oli bekas di area ganti oli, sambungan selang corong menetes dan membentuk genangan sekitar 60 cm di jalur pijakan teknisi.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Sepatu safety dan sarung tangan nitril terpakai",
    status: "dilaporkan",
    daysAgo: 2,
    forceOverdue: true,
    source: "qr",
  },
  {
    title: "Teknisi nyaris terpeleset sisa tumpahan oli transmisi",
    category: "hampir_celaka",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "lantai_licin",
    zoneSlug: "area-ganti-oli",
    reporterName: "Dimas Saputra",
    chronology:
      "Ketika berjalan membawa kunci momen melewati area ganti oli, alas sepatu menginjak lapisan tipis oli yang belum ditaburi serbuk penyerap sehingga hampir terjatuh.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Sepatu safety terpakai",
    status: "ditinjau",
    daysAgo: 1,
    forceOverdue: true,
    source: "qr",
  },
  {
    title: "Tutup drum penampungan oli bekas longgar dan berbau tajam",
    category: "kondisi_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "bahan_b3",
    zoneSlug: "area-ganti-oli",
    reporterName: "Hendra Wijaya",
    chronology:
      "Ditemukan tutup drum penampung sementara di sisi timur area ganti oli tidak rapat sehingga uap cairan pelarut menyebar saat suhu ruang meningkat.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Masker respirator belum dipakai di area tersebut",
    status: "investigasi",
    daysAgo: 0,
    hoursOffset: 1,
    source: "board",
  },
  {
    title: "Lantai area ganti oli licin setelah pembilasan filter",
    category: "kondisi_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "lantai_licin",
    zoneSlug: "area-ganti-oli",
    reporterName: "Bagus Santoso",
    chronology:
      "Sisa pembilasan rumah filter oli tercecer keluar baki tangkap dan menggenangi garis kuning jalur jalan.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Sepatu safety terpakai",
    status: "selesai",
    daysAgo: 18,
    source: "qr",
    withInvestigation: true,
    withActions: true,
  },
  // Hot Zone: lift-2 (multiple open + heavy equipment damage)
  {
    title: "Karet bantalan lengan lift 2 aus dan bergeser saat naik",
    category: "kondisi_tidak_aman",
    escalationLevel: "kerusakan_alat_berat",
    hazardType: "alat_angkat",
    zoneSlug: "lift-2",
    reporterName: "Agus Setiawan",
    chronology:
      "Saat menaikkan SUV di lift hidrolik 2 setinggi 50 cm, bantalan karet lengan depan kiri terlihat retak dan miring. Pengangkatan langsung dihentikan dan kendaraan diturunkan.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Helm kerja dan sepatu safety terpakai",
    status: "investigasi",
    daysAgo: 2,
    forceOverdue: true,
    source: "qr",
    withInvestigation: true,
  },
  {
    title: "Rembesan oli hidrolik pada selang tiang kanan lift 2",
    category: "kondisi_tidak_aman",
    escalationLevel: "kerusakan_alat_berat",
    hazardType: "alat_angkat",
    zoneSlug: "lift-2",
    reporterName: "Rizky Pratama",
    chronology:
      "Terlihat tetesan fluida hidrolik pada sambungan nepel tiang kanan lift 2 disertai bunyi mendesis halus ketika posisi kunci pengaman dilepas.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Sepatu safety terpakai",
    status: "tindak_lanjut",
    daysAgo: 3,
    forceOverdue: true,
    source: "form",
    withActions: true,
  },
  {
    title: "Pengunci pengaman mekanis lift 2 terlambat mengklik di tinggi 1,4 m",
    category: "hampir_celaka",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "alat_angkat",
    zoneSlug: "lift-2",
    reporterName: "Fajar Nugroho",
    chronology:
      "Saat menaikkan kendaraan ke posisi kerja penuh, latch pengaman sisi kiri terlambat masuk sehingga teknisi menunda masuk ke kolong sampai pin pengunci diverifikasi manual.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Helm dan sepatu safety terpakai",
    status: "dilaporkan",
    daysAgo: 0,
    hoursOffset: 2,
    source: "qr",
  },
  {
    title: "Jari tergores ujung braket lengan lift 2 saat memasang adaptor",
    category: "kecelakaan_kerja",
    escalationLevel: "cedera_ringan_p3k",
    hazardType: "alat_angkat",
    zoneSlug: "lift-2",
    reporterName: "Dimas Saputra",
    chronology:
      "Saat menyesuaikan ketinggian adaptor lengan lift 2, punggung tangan kanan tergores tepi pelat penahan karena sarung tangan belum dikenakan. Langsung dibersihkan dan diperban di Pos P3K.",
    hasVictim: true,
    injuryDescription: "Luka gores ringan 2 cm pada punggung tangan kanan, ditangani P3K.",
    ppeNotes: "Sarung tangan kerja tidak dipakai saat penyetelan awal",
    status: "selesai",
    daysAgo: 12,
    source: "form",
    withInvestigation: true,
    withActions: true,
  },
  // Ruang Las
  {
    title: "Percikan gerinda mengenai kardus kemasan di dekat ruang las",
    category: "hampir_celaka",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "percikan_api",
    zoneSlug: "ruang-las",
    reporterName: "Taufik Hidayat",
    chronology:
      "Saat memotong pelat spakbor di ruang las, percikan api memantul melewati tirai las dan menyentuh tumpukan kardus kosong. Api kecil segera dipadamkan sebelum membesar.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Kedok las dan apron kulit terpakai",
    status: "tindak_lanjut",
    daysAgo: 4,
    source: "log",
    withInvestigation: true,
    withActions: true,
  },
  {
    title: "Pengelasan dilakukan tanpa tirai pelindung tertutup penuh",
    category: "tindakan_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "percikan_api",
    zoneSlug: "ruang-las",
    reporterName: "Siti Rahmawati",
    chronology:
      "Selama inspeksi singkat sore hari, tirai PVC penahan sinar dan percikan las terbuka sekitar 1 meter menghadap jalur gudang B3.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Teknisi memakai kedok las namun rekan sekitar tidak memakai kacamata pelindung",
    status: "ditinjau",
    daysAgo: 1,
    source: "board",
  },
  {
    title: "Luka bakar ringan di pergelangan akibat percikan terak las",
    category: "kecelakaan_kerja",
    escalationLevel: "cedera_ringan_p3k",
    hazardType: "percikan_api",
    zoneSlug: "ruang-las",
    reporterName: "Taufik Hidayat",
    chronology:
      "Butiran terak panas masuk di celah antara manset baju kerja dan sarung tangan kulit saat pengelasan posisi atas. Didinginkan dengan air mengalir dan diberi salep luka bakar di Pos P3K.",
    hasVictim: true,
    injuryDescription: "Luka bakar derajat 1 ukuran 1,5 cm di pergelangan kiri (P3K).",
    ppeNotes: "Manset sarung tangan las terlalu pendek",
    status: "selesai",
    daysAgo: 21,
    source: "form",
    withInvestigation: true,
    withActions: true,
  },
  // Gudang B3
  {
    title: "Label kemasan drum thinner di rak B gudang B3 pudar",
    category: "kondisi_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "bahan_b3",
    zoneSlug: "gudang-b3",
    reporterName: "Hendra Wijaya",
    chronology:
      "Dua jeriken cairan pembersih karburator dan thinner tidak memiliki label simbol B3 yang terbaca jelas.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Sarung tangan kimia dan masker terpakai",
    status: "selesai",
    daysAgo: 15,
    source: "qr",
    withActions: true,
  },
  {
    title: "Ventilasi exhaust gudang B3 berbunyi berisik dan aliran melemah",
    category: "kondisi_tidak_aman",
    escalationLevel: "kerusakan_alat_berat",
    hazardType: "bahan_b3",
    zoneSlug: "gudang-b3",
    reporterName: "Bagus Santoso",
    chronology:
      "Kipas hisap dinding gudang B3 bergetar keras dan hisapan udara menurun drastis sehingga bau uap pelarut tertahan di dalam ruang penyimpanan.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Respirator cartridge dipakai saat pengecekan",
    status: "dilaporkan",
    daysAgo: 1,
    forceOverdue: true,
    source: "qr",
  },
  // Area Tune-Up
  {
    title: "Selang ekstraksi knalpot bocor di area tune-up bay B",
    category: "kondisi_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "bahan_b3",
    zoneSlug: "area-tune-up",
    reporterName: "Fajar Nugroho",
    chronology:
      "Selang fleksibel penyedot gas buang sobek sepanjang 10 cm di dekat sambungan ujung knalpot, menyebabkan asap emisi menyebar ke area kerja.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Masker kerja biasa terpakai",
    status: "ditinjau",
    daysAgo: 0,
    hoursOffset: 3,
    source: "qr",
  },
  {
    title: "Pusing ringan akibat uji gas buang dengan kipas exhaust mati",
    category: "kecelakaan_kerja",
    escalationLevel: "cedera_ringan_p3k",
    hazardType: "bahan_b3",
    zoneSlug: "area-tune-up",
    reporterName: "Rizky Pratama",
    chronology:
      "Mesin mobil dihidupkan selama 15 menit saat saklar utama kipas exhaust area tune-up lupa dinyalakan. Teknisi merasa pusing ringan, langsung keluar ke udara terbuka dan beristirahat di pos P3K.",
    hasVictim: true,
    injuryDescription: "Pusing ringan akibat paparan singkat gas buang, pulih setelah istirahat P3K.",
    ppeNotes: "Exhaust tidak aktif saat prosedur dimulai",
    status: "selesai",
    daysAgo: 9,
    source: "form",
    withInvestigation: true,
    withActions: true,
  },
  // Lantai Servis
  {
    title: "Kabel gulung lampu kerja melintang di jalur utama lantai servis",
    category: "kondisi_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "lainnya",
    zoneSlug: "lantai-servis",
    reporterName: "Agus Setiawan",
    chronology:
      "Kabel ekstensi 220V tertarik melintang dari kolom tengah ke bay servis tanpa pelindung kabel lantai sehingga berpotensi membuat teknisi tersandung.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Sepatu safety terpakai",
    status: "dilaporkan",
    daysAgo: 0,
    hoursOffset: 4,
    source: "board",
  },
  {
    title: "Bekas cairan coolant menetes sepanjang jalur dorong troli",
    category: "kondisi_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "lantai_licin",
    zoneSlug: "lantai-servis",
    reporterName: "Dimas Saputra",
    chronology:
      "Mobil dengan kebocoran radiator dipindahkan menuju area tune-up meninggalkan jejak coolant di lantai epoksi.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Sepatu safety terpakai",
    status: "selesai",
    daysAgo: 6,
    source: "qr",
    withActions: true,
  },
  // Lift 1 & Lift 3
  {
    title: "Bekerja di kolong kendaraan lift 1 tanpa mengaktifkan jack stand pengaman",
    category: "tindakan_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "alat_angkat",
    zoneSlug: "lift-1",
    reporterName: "Siti Rahmawati",
    chronology:
      "Ditemukan kendaraan dinaikkan dengan dongkrak buaya di dekat lift 1 tanpa ganjal jack stand tambahan saat pelepasan roda.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Sepatu safety terpakai",
    status: "selesai",
    daysAgo: 11,
    source: "log",
    withInvestigation: true,
    withActions: true,
  },
  {
    title: "Tombol turun lift 3 kadang tersangkut setelah dilepas",
    category: "kondisi_tidak_aman",
    escalationLevel: "kerusakan_alat_berat",
    hazardType: "alat_angkat",
    zoneSlug: "lift-3",
    reporterName: "Fajar Nugroho",
    chronology:
      "Tombol kontrol penurun pada panel tiang lift 3 terasa lengket dan butuh ditekan ulang agar motor katup berhenti.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Unit diberi tanda nonaktif sementara",
    status: "tindak_lanjut",
    daysAgo: 5,
    source: "form",
    withActions: true,
  },
  // One fictional fatal/severe incident ~22 days ago, already reported to Disnaker & closed
  {
    title: "Kompresor angin utama mengalami pecah katup tekan & cedera patah jari",
    category: "kecelakaan_kerja",
    escalationLevel: "kecelakaan_berat_fatal",
    hazardType: "alat_angkat",
    zoneSlug: "lantai-servis",
    reporterName: "Budi Hartono",
    chronology:
      "Katup pengaman tabung kompresor cadangan gagal membuka saat tekanan puncak sehingga penutup selang terlepas keras mengenai tangan teknisi yang berada di dekat manifold dan menyebabkan fraktur jari serta rawat inap singkat.",
    hasVictim: true,
    injuryDescription: "Fraktur pada jari telunjuk kanan (dirujuk ke RS dan dilaporkan ke Disnaker < 2x24 jam).",
    ppeNotes: "Sarung tangan kain dan kacamata safety terpakai",
    status: "selesai",
    daysAgo: 22,
    source: "form",
    withInvestigation: true,
    withActions: true,
    disnakerReported: true,
  },
];

// Additional varied reports across weeks 1-5 to reach ~46 realistic reports
const EXTRA_SPECS: Array<{
  title: string;
  category: ReportCategory;
  level: EscalationLevel;
  hazard: ExtendedHazardType;
  zoneSlug: string;
  status: ReportStatus;
  daysAgo: number;
  source: ReportSource;
}> = [
  {
    title: "Tumpahan solar tipis di pintu masuk rolling door",
    category: "kondisi_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "lantai_licin",
    zoneSlug: "lantai-servis",
    status: "selesai",
    daysAgo: 32,
    source: "qr",
  },
  {
    title: "Melepas kampas rem tanpa masker debu di lift 1",
    category: "tindakan_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "bahan_b3",
    zoneSlug: "lift-1",
    status: "selesai",
    daysAgo: 31,
    source: "log",
  },
  {
    title: "Troli perkakas nyaris terguling saat melewati selokan pit oli",
    category: "hampir_celaka",
    level: "bahaya_hampir_celaka",
    hazard: "lantai_licin",
    zoneSlug: "area-ganti-oli",
    status: "selesai",
    daysAgo: 29,
    source: "board",
  },
  {
    title: "Selang angin bertekanan terlepas dari coupler di lift 3",
    category: "hampir_celaka",
    level: "bahaya_hampir_celaka",
    hazard: "alat_angkat",
    zoneSlug: "lift-3",
    status: "selesai",
    daysAgo: 28,
    source: "qr",
  },
  {
    title: "Lampu penerangan di ruang las berkedip saat pengelasan",
    category: "kondisi_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "percikan_api",
    zoneSlug: "ruang-las",
    status: "selesai",
    daysAgo: 27,
    source: "form",
  },
  {
    title: "Kaca mata safety tidak dipakai saat membersihkan rem dengan brake cleaner",
    category: "tindakan_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "bahan_b3",
    zoneSlug: "lift-2",
    status: "selesai",
    daysAgo: 26,
    source: "board",
  },
  {
    title: "Klem selang bahan bakar longgar saat uji jalan di area tune-up",
    category: "hampir_celaka",
    level: "bahaya_hampir_celaka",
    hazard: "percikan_api",
    zoneSlug: "area-tune-up",
    status: "selesai",
    daysAgo: 25,
    source: "qr",
  },
  {
    title: "Mata kemasukan debu karat saat menggerinda pelat bodi",
    category: "kecelakaan_kerja",
    level: "cedera_ringan_p3k",
    hazard: "percikan_api",
    zoneSlug: "ruang-las",
    status: "selesai",
    daysAgo: 24,
    source: "form",
  },
  {
    title: "Jeriken minyak rem terbuka tanpa tutup di rak gudang B3",
    category: "kondisi_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "bahan_b3",
    zoneSlug: "gudang-b3",
    status: "selesai",
    daysAgo: 23,
    source: "qr",
  },
  {
    title: "Sepatu teknisi terkena tumpahan oli gardan di area ganti oli",
    category: "hampir_celaka",
    level: "bahaya_hampir_celaka",
    hazard: "lantai_licin",
    zoneSlug: "area-ganti-oli",
    status: "selesai",
    daysAgo: 20,
    source: "qr",
  },
  {
    title: "Dongkrak botol 5 ton rembes oli pada seal silinder",
    category: "kondisi_tidak_aman",
    level: "kerusakan_alat_berat",
    hazard: "alat_angkat",
    zoneSlug: "lift-1",
    status: "selesai",
    daysAgo: 19,
    source: "form",
  },
  {
    title: "APAR CO2 di dekat ruang las terhalang bumper bekas",
    category: "kondisi_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "percikan_api",
    zoneSlug: "ruang-las",
    status: "selesai",
    daysAgo: 17,
    source: "log",
  },
  {
    title: "Jari terjepit ringan saat menutup kap mesin di area tune-up",
    category: "kecelakaan_kerja",
    level: "cedera_ringan_p3k",
    hazard: "lainnya",
    zoneSlug: "area-tune-up",
    status: "selesai",
    daysAgo: 16,
    source: "form",
  },
  {
    title: "Kabel massa mesin las terkelupas isolasinya sepanjang 3 cm",
    category: "kondisi_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "percikan_api",
    zoneSlug: "ruang-las",
    status: "selesai",
    daysAgo: 14,
    source: "qr",
  },
  {
    title: "Lantai basah air cucian part di sisi utara lantai servis",
    category: "kondisi_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "lantai_licin",
    zoneSlug: "lantai-servis",
    status: "selesai",
    daysAgo: 13,
    source: "board",
  },
  {
    title: "Teknisi tidak memakai sarung tangan nitril saat menguras oli panas",
    category: "tindakan_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "bahan_b3",
    zoneSlug: "area-ganti-oli",
    status: "selesai",
    daysAgo: 10,
    source: "log",
  },
  {
    title: "Baut pengunci adaptor arm lift 1 kendor setelah servis pickup",
    category: "hampir_celaka",
    level: "bahaya_hampir_celaka",
    hazard: "alat_angkat",
    zoneSlug: "lift-1",
    status: "selesai",
    daysAgo: 8,
    source: "qr",
  },
  {
    title: "Tumpukan kardus oli kosong dekat pintu gudang B3",
    category: "kondisi_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "percikan_api",
    zoneSlug: "gudang-b3",
    status: "tindak_lanjut",
    daysAgo: 7,
    source: "board",
  },
  {
    title: "Kotak P3K kekurangan plester gulung setelah pemakaian pagi",
    category: "kondisi_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "lainnya",
    zoneSlug: "pos-p3k",
    status: "selesai",
    daysAgo: 5,
    source: "log",
  },
  {
    title: "Pengisian oli mesin tanpa corong mengakibatkan percikan ke blok panas",
    category: "tindakan_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "lantai_licin",
    zoneSlug: "area-tune-up",
    status: "selesai",
    daysAgo: 4,
    source: "qr",
  },
  {
    title: "Sisa gemuk chassis tercecer di bawah tiang lift 3",
    category: "kondisi_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "lantai_licin",
    zoneSlug: "lift-3",
    status: "ditinjau",
    daysAgo: 1,
    source: "qr",
  },
  {
    title: "Penutup bak penampung oli bekas penuh melebihi batas aman",
    category: "kondisi_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "bahan_b3",
    zoneSlug: "area-ganti-oli",
    status: "dilaporkan",
    daysAgo: 0,
    source: "qr",
  },
  {
    title: "Pijakan tangga kerja portabel di lift 2 karet kakinya lepas sebelah",
    category: "kondisi_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "alat_angkat",
    zoneSlug: "lift-2",
    status: "dilaporkan",
    daysAgo: 0,
    source: "board",
  },
  {
    title: "Luka lecet telapak tangan terkena tepi pelat pelindung knalpot",
    category: "kecelakaan_kerja",
    level: "cedera_ringan_p3k",
    hazard: "lainnya",
    zoneSlug: "lantai-servis",
    status: "ditinjau",
    daysAgo: 0,
    source: "form",
  },
  {
    title: "Pelat penahan roda chock di lift 1 bergeser saat mobil mundur",
    category: "hampir_celaka",
    level: "bahaya_hampir_celaka",
    hazard: "alat_angkat",
    zoneSlug: "lift-1",
    status: "selesai",
    daysAgo: 15,
    source: "qr",
  },
  {
    title: "Uap thinner terasa di meja kepala bengkel saat pintu gudang B3 terbuka",
    category: "kondisi_tidak_aman",
    level: "bahaya_hampir_celaka",
    hazard: "bahan_b3",
    zoneSlug: "meja-kepala-bengkel",
    status: "selesai",
    daysAgo: 14,
    source: "log",
  },
];

const VOICE_REPORT_TEMPLATES: ReportTemplate[] = [
  {
    title: "Genangan oli transmisi dekat selang angin area ganti oli",
    category: "hampir_celaka",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "lantai_licin",
    zoneSlug: "area-ganti-oli",
    reporterName: "Rudi Hartawan",
    reporterRole: "teknisi",
    reporterContact: "081234567890",
    reporterIdentityConfirmed: true,
    chronology:
      "Tadi oli transmisi tumpah di lantai area ganti oli dekat selang angin dan hampir membuat teknisi terpeleset.",
    transcript:
      "Lapor pak, tadi oli transmisi tumpah dekat selang angin di area ganti oli, barusan ada yang hampir kepeleset, untung tidak ada yang cedera.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Sepatu safety dipakai",
    status: "ditinjau",
    daysAgo: 1,
    source: "suara",
    qrOrigin: true,
    aiStatus: "berhasil",
    verificationStatus: "terverifikasi",
    verificationNote:
      "Dicek di lokasi pukul 10:15 WIB; ceceran oli transmisi ditemukan di sisi timur pit 2 dan sudah ditaburi serbuk penyerap.",
    duplicateGroupId: "grp-oli-suara-01",
    corroboratingCount: 1,
    sampleAudioDurationSec: 12,
  },
  {
    title: "Lantai berminyak depan pit 2 bikin pijakan licin",
    category: "kondisi_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "lantai_licin",
    zoneSlug: "area-ganti-oli",
    reporterName: "Hendra Wijaya",
    reporterRole: "staf",
    reporterContact: "085611223344",
    reporterIdentityConfirmed: false,
    chronology:
      "Terdapat lapisan minyak tipis di depan pit 2 area ganti oli yang membuat pijakan licin saat melintas.",
    transcript:
      "Halo, ini di depan pit dua area ganti oli lantainya masih licin bekas tumpahan oli tadi pagi.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Tidak ada korban",
    status: "dilaporkan",
    daysAgo: 0,
    hoursOffset: 5,
    source: "suara",
    qrOrigin: false,
    aiStatus: "berhasil",
    verificationStatus: "belum_diverifikasi",
    duplicateGroupId: "grp-oli-suara-01",
    corroboratingCount: 1,
    sampleAudioDurationSec: 10,
  },
  {
    title: "Kunci pengaman tiang lift 2 terdengar berdecit dan tersendat",
    category: "kondisi_tidak_aman",
    escalationLevel: "kerusakan_alat_berat",
    hazardType: "alat_angkat",
    zoneSlug: "lift-2",
    reporterName: "Bagus Santoso",
    reporterRole: "teknisi",
    reporterContact: "081398765432",
    reporterIdentityConfirmed: false,
    chronology:
      "Saat menurunkan mobil dari lift 2, tuas pengunci sisi kanan sempat tersendat dan berdecit keras.",
    transcript:
      "Lapor lift dua bunyi berdecit keras waktu tuas pengaman dilepas, tadi sempat nyangkut sebentar waktu mobil mau turun.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Helm dan sepatu safety dipakai",
    status: "investigasi",
    daysAgo: 1,
    source: "suara",
    qrOrigin: true,
    aiStatus: "berhasil",
    verificationStatus: "terverifikasi",
    verificationNote:
      "Diverifikasi langsung di Lift 2; pin pengunci sisi kanan kering dan pegas pengembali melemah.",
    duplicateGroupId: "grp-lift2-suara-02",
    corroboratingCount: 1,
    sampleAudioDurationSec: 14,
    withInvestigation: true,
    withActions: true,
  },
  {
    title: "Suara hentakan pengunci mekanis lift 2 saat posisi tengah",
    category: "hampir_celaka",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "alat_angkat",
    zoneSlug: "lift-2",
    reporterName: "Dedi Kurniawan",
    reporterRole: "pelanggan_tamu",
    reporterContact: null,
    reporterIdentityConfirmed: false,
    chronology:
      "Terdengar bunyi hentakan keras dari lengan pengangkat lift 2 saat kendaraan di ruang tunggu terlihat sedikit miring.",
    transcript:
      "Permisi pak, tadi saya lihat dari ruang tunggu itu lift nomor dua bunyi jeglek keras waktu mobil dinaikkan.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Pelanggan di area aman ruang tunggu",
    status: "dilaporkan",
    daysAgo: 0,
    hoursOffset: 3,
    source: "suara",
    qrOrigin: false,
    aiStatus: "berhasil",
    verificationStatus: "belum_diverifikasi",
    duplicateGroupId: "grp-lift2-suara-02",
    corroboratingCount: 1,
    sampleAudioDurationSec: 9,
  },
  {
    title: "Percikan gerinda mengarah ke kardus kosong dekat ruang las",
    category: "tindakan_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "percikan_api",
    zoneSlug: "ruang-las",
    reporterName: "Yusuf Maulana",
    reporterRole: "petugas_k3",
    reporterContact: "081900112233",
    reporterIdentityConfirmed: true,
    chronology:
      "Terlihat pengerjaan gerinda di sisi luar ruang las tanpa tirai penahan sehingga percikan mengarah ke tumpukan kardus.",
    transcript:
      "Di ruang las sebelah luar ada pekerjaan gerinda belum dipasang tirai api, percikannya mengarah ke kardus bekas.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Sarung tangan las & kedok terpakai, tirai belum terpasang",
    status: "tindak_lanjut",
    daysAgo: 2,
    source: "suara",
    qrOrigin: true,
    aiStatus: "berhasil",
    verificationStatus: "terverifikasi",
    verificationNote:
      "Tirai tahan api langsung dipindahkan dan tumpukan kardus disingkirkan ke area limbah kering.",
    sampleAudioDurationSec: 11,
    withActions: true,
  },
  {
    title: "Rekaman suara butuh peninjauan manual (gagal proses AI)",
    category: "kondisi_tidak_aman",
    escalationLevel: "cedera_ringan_p3k",
    hazardType: "bahan_b3",
    zoneSlug: "gudang-b3",
    reporterName: "Ahmad Fauzi",
    reporterRole: "teknisi",
    reporterContact: "082144556677",
    reporterIdentityConfirmed: false,
    chronology:
      "Laporan suara diterima dan menunggu peninjauan manual karena layanan AI sedang tidak merespons.",
    transcript: null,
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Menunggu konfirmasi manual petugas K3",
    status: "dilaporkan",
    daysAgo: 0,
    hoursOffset: 4,
    source: "suara",
    qrOrigin: true,
    aiStatus: "gagal",
    needsManualReview: true,
    verificationStatus: "perlu_info",
    verificationNote:
      "Mohon foto kondisi tutup drum thinner di rak bawah gudang B3 agar posisi kebocoran lebih jelas.",
    sampleAudioDurationSec: 9,
  },
  {
    title: "Laporan suara bau gas di area tune-up (tidak terbukti saat dicek)",
    category: "kondisi_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "bahan_b3",
    zoneSlug: "area-tune-up",
    reporterName: "Tamu Bengkel 14",
    reporterRole: "pelanggan_tamu",
    reporterContact: null,
    reporterIdentityConfirmed: false,
    chronology:
      "Pelapor menyampaikan adanya bau asap tajam di area tune-up, namun selang pembuangan exhaust fan bekerja normal saat diperiksa.",
    transcript:
      "Kok bau asap sekali ya di dekat mobil yang lagi di-tune up barusan.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Exhaust hood menyala normal",
    status: "selesai",
    daysAgo: 3,
    source: "suara",
    qrOrigin: false,
    aiStatus: "berhasil",
    verificationStatus: "tidak_terbukti",
    verificationNote:
      "Diperiksa langsung bersama mekanik tune-up: exhaust hose terpasang rapat dan alat deteksi gas menunjukkan ambang aman; bau berasal sesaat dari pembakaran mesin tua saat uji akselerasi.",
    sampleAudioDurationSec: 7,
  },
  {
    title: "Tes mikrofon acak di lantai servis (indikasi iseng, tidak terbukti)",
    category: "kondisi_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "lainnya",
    zoneSlug: "lantai-servis",
    reporterName: "Pengunjung Anonim",
    reporterRole: "lainnya",
    reporterContact: null,
    reporterIdentityConfirmed: false,
    chronology:
      "Rekaman singkat berisi gurauan tanpa penjelasan bahaya spesifik di lantai servis.",
    transcript: "Tes satu dua tiga cek suara halo.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Tidak relevan K3",
    status: "selesai",
    daysAgo: 4,
    source: "suara",
    qrOrigin: false,
    aiStatus: "berhasil",
    needsManualReview: false,
    verificationStatus: "tidak_terbukti",
    verificationNote:
      "Setelah diperiksa di lantai servis dan didengar rekamannya, bukan temuan bahaya K3 melainkan uji suara.",
    sampleAudioDurationSec: 2,
    indikasiIseng: true,
    relevanK3: false,
  },
  {
    title: "Kabel roll pos P3K kulit luarnya terkelupas dekat stopkontak",
    category: "kondisi_tidak_aman",
    escalationLevel: "bahaya_hampir_celaka",
    hazardType: "percikan_api",
    zoneSlug: "pos-p3k",
    reporterName: "Lina Marlina",
    reporterRole: "kepala_bengkel",
    reporterContact: "081777888999",
    reporterIdentityConfirmed: true,
    chronology:
      "Isolasi kabel roll di dekat rak Pos P3K terlihat terkelupas sekitar 2 cm dekat colokan dispenser.",
    transcript:
      "Di dekat Pos P3K kabel roll yang ke dispenser kulit kabelnya terkelupas sedikit dekat colokan, perlu diganti sebelum korslet.",
    hasVictim: false,
    injuryDescription: null,
    ppeNotes: "Area kering, segera dicabut sementara",
    status: "ditinjau",
    daysAgo: 1,
    source: "suara",
    qrOrigin: true,
    aiStatus: "berhasil",
    verificationStatus: "terverifikasi",
    verificationNote:
      "Kabel sudah dicabut dan diamankan; jadwal penggantian dengan stopkontak dinding permanen.",
    sampleAudioDurationSec: 11,
    withActions: true,
  },
];

export async function seedDatabase(options?: { demoPassword?: string }): Promise<{
  seeded: boolean;
  usersCount: number;
  zonesCount: number;
  reportsCount: number;
}> {
  ensureMigrated();
  const db = getDb();

  const existingUsers = db.select().from(users).all();
  if (existingUsers.length > 0) {
    const existingZones = db.select().from(zones).all();
    const existingReports = db.select().from(reports).all();
    return {
      seeded: false,
      usersCount: existingUsers.length,
      zonesCount: existingZones.length,
      reportsCount: existingReports.length,
    };
  }

  const demoPassword = options?.demoPassword ?? process.env.SEED_DEMO_PASSWORD;
  if (!demoPassword || demoPassword.trim().length < 6) {
    throw new Error(
      "SEED_DEMO_PASSWORD wajib diatur di environment (minimal 6 karakter) sebelum menjalankan seed."
    );
  }

  const now = Date.now();
  const DAY = 24 * 60 * 60 * 1000;
  const HOUR = 60 * 60 * 1000;

  const passwordHash = await hashPassword(demoPassword);

  const demoUsers: Array<{
    id: string;
    name: string;
    email: string;
    role: UserRole;
  }> = [
    {
      id: "user-teknisi",
      name: "Rizky Pratama",
      email: "teknisi@hazmap.local",
      role: "teknisi",
    },
    {
      id: "user-kepala",
      name: "Budi Hartono",
      email: "kepala@hazmap.local",
      role: "kepala_bengkel",
    },
    {
      id: "user-k3",
      name: "Siti Rahmawati",
      email: "k3@hazmap.local",
      role: "petugas_k3",
    },
    {
      id: "user-manajemen",
      name: "Andi Kusuma",
      email: "manajemen@hazmap.local",
      role: "manajemen",
    },
  ];

  for (const u of demoUsers) {
    db.insert(users)
      .values({
        id: u.id,
        name: u.name,
        email: u.email,
        passwordHash,
        role: u.role,
        createdAt: now - 40 * DAY,
      })
      .onConflictDoNothing()
      .run();
  }

  const zoneIdBySlug = new Map<string, string>();
  for (const z of DEFAULT_ZONES) {
    db.insert(zones).values(z).onConflictDoNothing().run();
    const row = db.select({ id: zones.id }).from(zones).where(eq(zones.slug, z.slug)).get();
    zoneIdBySlug.set(z.slug, row?.id ?? z.id);
  }

  const defaultSettings: Array<{ key: string; value: string }> = [
    { key: "workday_end", value: process.env.WORKDAY_END || "17:00" },
    { key: "workdays", value: process.env.WORKDAYS || "1,2,3,4,5,6" },
    {
      key: "emergency_p3k_phone",
      value: process.env.EMERGENCY_P3K_PHONE || "0812-0000-0001",
    },
    {
      key: "emergency_leader_phone",
      value: process.env.EMERGENCY_LEADER_PHONE || "0812-0000-0002",
    },
    {
      key: "emergency_disnaker_phone",
      value: process.env.EMERGENCY_DISNAKER_PHONE || "(0341) 000-000",
    },
  ];

  for (const s of defaultSettings) {
    db.insert(settings)
      .values({ key: s.key, value: s.value, updatedAt: now })
      .onConflictDoNothing()
      .run();
  }

  // Merge primary + extra specs + voice seed reports into realistic dataset
  const allTemplates: ReportTemplate[] = [
    ...REPORT_TEMPLATES,
    ...EXTRA_SPECS.map((e, idx) => ({
      title: e.title,
      category: e.category,
      escalationLevel: e.level,
      hazardType: e.hazard,
      zoneSlug: e.zoneSlug,
      reporterName: ["Rizky Pratama", "Dimas Saputra", "Fajar Nugroho", "Agus Setiawan"][idx % 4]!,
      chronology: `${e.title}. Temuan dicatat oleh teknisi di area terkait agar segera ditangani sesuai prosedur K3 bengkel.`,
      hasVictim: e.category === "kecelakaan_kerja",
      injuryDescription:
        e.category === "kecelakaan_kerja" ? "Cedera ringan ditangani di Pos P3K." : null,
      ppeNotes: "APD dasar diperiksa sesuai standar area",
      status: e.status,
      daysAgo: e.daysAgo,
      source: e.source,
      withActions: e.status === "selesai",
      withInvestigation: e.status === "selesai" && idx % 3 === 0,
    })),
    ...VOICE_REPORT_TEMPLATES,
  ];

  let seq = 1;
  const reportIdsByZone = new Map<string, string>();
  const usedPublicCodes = new Set<string>();

  for (const tpl of allTemplates) {
    const id = ulid();
    const code = `HZ-2026-${String(seq++).padStart(4, "0")}`;
    let publicCode = generatePublicCode(10);
    while (usedPublicCodes.has(publicCode)) {
      publicCode = generatePublicCode(10);
    }
    usedPublicCodes.add(publicCode);

    const zoneId = zoneIdBySlug.get(tpl.zoneSlug) ?? "zone-lantai-servis";
    const reportedAt =
      tpl.daysAgo === 0
        ? now - (tpl.hoursOffset ?? 2) * HOUR
        : now - tpl.daysAgo * DAY - ((seq % 5) + 1) * HOUR;
    const occurredAt = reportedAt - 15 * 60 * 1000;

    let dueAt = computeDueAt(tpl.escalationLevel, reportedAt);
    if (tpl.forceOverdue && dueAt > now) {
      dueAt = now - 3 * HOUR;
    }

    const recipient = recipientFor(tpl.escalationLevel);
    const isClosed = tpl.status === "selesai";
    const closedAt = isClosed ? Math.min(now - HOUR, reportedAt + 14 * HOUR) : null;
    const isOverdueOpen = !isClosed && dueAt < now;

    const isVoice = tpl.source === "suara";
    const qrOrigin = tpl.qrOrigin ?? tpl.source === "qr";
    const verificationStatus: VerificationStatus =
      tpl.verificationStatus ?? (isClosed ? "terverifikasi" : "belum_diverifikasi");
    const verifiedAt =
      verificationStatus !== "belum_diverifikasi" ? reportedAt + 2 * HOUR : null;

    const credResult = isVoice
      ? computeCredibilityScore({
          qrOrigin,
          hasAudio: true,
          hasSpeech: !tpl.indikasiIseng && tpl.aiStatus !== "gagal",
          durationSec: tpl.sampleAudioDurationSec ?? 10,
          hasPhoto: false,
          corroboratingReportsCount: tpl.corroboratingCount ?? 0,
          specificDetails: {
            lokasi_spesifik: tpl.hazardType !== "lainnya",
            objek_atau_alat_disebut: !tpl.indikasiIseng,
            waktu_disebut: true,
            dampak_disebut: !tpl.indikasiIseng,
          },
          spokenZoneMatchesQr: qrOrigin && !tpl.indikasiIseng,
          indikasiIseng: tpl.indikasiIseng ?? false,
          relevanK3: tpl.relevanK3 ?? true,
        })
      : null;

    db.insert(reports)
      .values({
        id,
        code,
        publicCode,
        title: tpl.title,
        category: tpl.category,
        escalationLevel: tpl.escalationLevel,
        hazardType: tpl.hazardType,
        zoneId,
        reporterName: tpl.reporterName,
        reporterRef: isVoice ? null : "Shift Pagi",
        reporterRole: tpl.reporterRole ?? "teknisi",
        reporterContact: tpl.reporterContact ?? null,
        reporterIdentityConfirmed: tpl.reporterIdentityConfirmed ?? !isVoice,
        reporterUserId: isVoice
          ? null
          : tpl.reporterName === "Budi Hartono"
            ? "user-kepala"
            : "user-teknisi",
        qrOrigin,
        occurredAt,
        reportedAt,
        chronology: tpl.chronology,
        chronologyNeutralized: tpl.chronology,
        transcript: tpl.transcript ?? null,
        aiStatus: tpl.aiStatus ?? null,
        needsManualReview: tpl.needsManualReview ?? false,
        credibilityScore: credResult ? credResult.score : null,
        credibilityFactors: credResult ? credResult.factors : null,
        verificationStatus,
        verificationNote: tpl.verificationNote ?? null,
        verifiedByUserId: verifiedAt ? "user-k3" : null,
        verifiedAt,
        duplicateGroupId: tpl.duplicateGroupId ?? null,
        hasVictim: tpl.hasVictim,
        injuryDescription: tpl.injuryDescription,
        ppeNotes: tpl.ppeNotes,
        status: tpl.status,
        dueAt,
        recipientRole: recipient.role,
        escalatedAt: isOverdueOpen ? dueAt + 60 * 1000 : null,
        disnakerReportedAt: tpl.disnakerReported ? reportedAt + 4 * HOUR : null,
        closedAt,
        closeReason: isClosed ? "Tindakan pengendalian telah diverifikasi selesai." : null,
        source: tpl.source,
      })
      .run();

    if (isVoice) {
      db.insert(attachments)
        .values({
          id: ulid(),
          reportId: id,
          kind: "audio",
          path: "contoh",
          mime: "audio/mpeg",
          size: 1024,
          width: 0,
          height: 0,
          durationSec: tpl.sampleAudioDurationSec ?? 10,
          aiDescription: "Lampiran audio contoh (simulasi data seed tanpa berkas asli)",
          createdAt: reportedAt,
        })
        .run();
    }

    if (!reportIdsByZone.has(zoneId)) {
      reportIdsByZone.set(zoneId, id);
    }

    // Timeline event: created
    db.insert(reportEvents)
      .values({
        id: ulid(),
        reportId: id,
        type: "created",
        actor: tpl.reporterName,
        payload: { source: tpl.source, escalationLevel: tpl.escalationLevel },
        createdAt: reportedAt,
      })
      .run();

    if (verifiedAt && isVoice) {
      db.insert(reportEvents)
        .values({
          id: ulid(),
          reportId: id,
          type: "verified",
          actor: "Siti Rahmawati",
          payload: {
            verificationStatus,
            identityConfirmed: tpl.reporterIdentityConfirmed ?? false,
            note: tpl.verificationNote ?? "Verifikasi lapangan tercatat.",
          },
          createdAt: verifiedAt,
        })
        .run();
    }

    if (isOverdueOpen) {
      db.insert(reportEvents)
        .values({
          id: ulid(),
          reportId: id,
          type: "escalated",
          actor: "Sistem SLA Hazmap",
          payload: { reason: "Melewati batas waktu SLA matriks K3" },
          createdAt: dueAt + 60 * 1000,
        })
        .run();
    }

    if (tpl.disnakerReported) {
      db.insert(reportEvents)
        .values({
          id: ulid(),
          reportId: id,
          type: "emergency_triggered",
          actor: "Budi Hartono",
          payload: { note: "Laporan resmi Disnaker dicatat manual dalam < 2x24 jam." },
          createdAt: reportedAt + 4 * HOUR,
        })
        .run();
    }

    let investigationId: string | null = null;
    if (tpl.withInvestigation) {
      investigationId = ulid();
      db.insert(investigations)
        .values({
          id: investigationId,
          reportId: id,
          status: isClosed ? "completed" : "open",
          whys: [
            {
              question: "Mengapa kondisi atau insiden ini dapat terjadi di area kerja?",
              answer: "Peralatan penahan atau penampung belum dalam kondisi optimal saat jam sibuk.",
            },
            {
              question: "Mengapa kondisi peralatan tidak terdeteksi sebelum dipakai?",
              answer: "Pengecekan pra-pakai belum tercatat dalam daftar periksa harian zona.",
            },
            {
              question: "Mengapa daftar periksa belum berjalan konsisten?",
              answer: "Belum ada pengingat visual dan perlengkapan pengganti cadangan di dekat titik kerja.",
            },
          ],
          rootCause:
            "Ketiadaan pemeriksaan pra-pakai terstandar serta ketersediaan perangkat pengaman cadangan di zona kerja.",
          equipmentEvaluation:
            "Pemeriksaan kelayakan unit dilakukan bersama Petugas K3 dan Kepala Bengkel; komponen aus dijadwalkan penggantian berkala.",
          createdAt: reportedAt + 2 * HOUR,
          completedAt: isClosed ? (closedAt ?? now) - 2 * HOUR : null,
        })
        .run();
    }

    if (tpl.withActions) {
      const levels: ControlLevel[] = ["eliminasi", "rekayasa_teknis", "administratif_apd"];
      const level = levels[seq % 3]!;
      const descriptions: Record<ControlLevel, string> = {
        eliminasi: "Menghilangkan sumber ceceran/komponen aus dan mengganti unit baru standar K3.",
        rekayasa_teknis:
          "Memasang pelindung fisik, baki penampung tambahan, atau pengunci mekanis pengaman.",
        administratif_apd:
          "Memperbarui SOP pra-pakai zona dan memastikan kepatuhan APD teknisi.",
      };
      db.insert(actions)
        .values({
          id: ulid(),
          reportId: id,
          investigationId,
          controlLevel: level,
          description: descriptions[level],
          assignee: level === "eliminasi" ? "Kepala Bengkel" : "Petugas K3",
          dueDate: reportedAt + 3 * DAY,
          status: isClosed ? "done" : "doing",
          doneAt: isClosed ? closedAt : null,
          evidenceNote: isClosed ? "Diverifikasi langsung di lokasi oleh Petugas K3." : null,
          createdAt: reportedAt + 3 * HOUR,
        })
        .run();
    }

    if (isClosed) {
      db.insert(reportEvents)
        .values({
          id: ulid(),
          reportId: id,
          type: "status_changed",
          actor: "Siti Rahmawati",
          payload: { from: "tindak_lanjut", to: "selesai" },
          createdAt: closedAt!,
        })
        .run();
    }
  }

  // Inspections across last 4 ISO weeks (with some missed zones & current week partial)
  const allZones = db.select().from(zones).all();
  for (let weeksAgo = 3; weeksAgo >= 0; weeksAgo--) {
    const refTs = now - weeksAgo * 7 * DAY;
    const weekKey = getIsoWeekKey(refTs);

    for (let zIdx = 0; zIdx < allZones.length; zIdx++) {
      const z = allZones[zIdx]!;
      // Leave some zones uninspected in past weeks and current week
      if (weeksAgo === 0 && zIdx >= 6) continue;
      if (weeksAgo === 1 && zIdx === 9) continue;
      if (weeksAgo === 2 && (zIdx === 4 || zIdx === 8)) continue;

      const isFinding = (weeksAgo === 0 && z.slug === "area-ganti-oli") || (weeksAgo === 1 && z.slug === "lift-2");
      db.insert(inspections)
        .values({
          id: ulid(),
          weekKey,
          zoneId: z.id,
          inspectorUserId: "user-k3",
          inspectedAt: refTs - HOUR,
          result: isFinding ? "temuan" : "aman",
          notes: isFinding
            ? "Ditemukan kondisi perlu perbaikan segera dan ditautkan ke laporan."
            : "Area bersih, rambu dan APD sesuai standar K3.",
          linkedReportId: isFinding ? (reportIdsByZone.get(z.id) ?? null) : null,
        })
        .run();
    }
  }

  // Placeholder branches for optional Fase 8 (/jaringan)
  const sampleBranches = [
    {
      id: "branch-malang-pusat",
      name: "Bengkel Contoh Pusat (Data Contoh)",
      lat: -7.9666,
      lng: 112.6326,
      address: "Jl. Contoh Industri No. 10, Malang (data contoh)",
      riskScore: 18,
      openReportsCount: 11,
      isDisnaker: false,
    },
    {
      id: "branch-malang-utara",
      name: "Bengkel Contoh Cabang Utara (Data Contoh)",
      lat: -7.9312,
      lng: 112.6489,
      address: "Jl. Contoh Raya Utara No. 45, Malang (data contoh)",
      riskScore: 7,
      openReportsCount: 3,
      isDisnaker: false,
    },
    {
      id: "branch-malang-selatan",
      name: "Bengkel Contoh Cabang Selatan (Data Contoh)",
      lat: -8.0054,
      lng: 112.6205,
      address: "Jl. Contoh Selatan No. 88, Malang (data contoh)",
      riskScore: 4,
      openReportsCount: 2,
      isDisnaker: false,
    },
    {
      id: "branch-disnaker-placeholder",
      name: "Kantor Disnaker (Data Contoh Placeholder)",
      lat: -7.9771,
      lng: 112.6584,
      address: "Lokasi placeholder koordinasi pelaporan K3, Malang (data contoh)",
      riskScore: 0,
      openReportsCount: 0,
      isDisnaker: true,
    },
  ];

  for (const b of sampleBranches) {
    const existing = db.select().from(branches).where(eq(branches.id, b.id)).get();
    if (!existing) {
      db.insert(branches).values(b).run();
    }
  }

  return {
    seeded: true,
    usersCount: demoUsers.length,
    zonesCount: DEFAULT_ZONES.length,
    reportsCount: allTemplates.length,
  };
}

if (
  typeof process !== "undefined" &&
  process.argv[1] &&
  process.argv[1].endsWith("seed.ts")
) {
  seedDatabase()
    .then((res) => {
      console.log("Seed result:", res);
      process.exit(0);
    })
    .catch((err) => {
      console.error("Seed error:", err);
      process.exit(1);
    });
}
