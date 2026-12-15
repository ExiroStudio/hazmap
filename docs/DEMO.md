# Skrip Demo 3 Menit — Hazmap K3 Bengkel Mobil

Gunakan panduan ini untuk mempresentasikan alur lengkap **Hazmap** dari sudut pandang teknisi hingga Kepala Bengkel dan Petugas K3.

## Persiapan Sebelum Demo
1. Pastikan `.env` aktif (`DEMO_MODE=true`, `SEED_DEMO_PASSWORD` terisi) dan database sudah di-seed (`bun run db:migrate && bun run db:seed`).
2. Jalankan `bun run dev` (atau container Docker) dan buka `http://localhost:3000`.

## Menit 0:00 – 0:45 | Konteks & Pindai QR Teknisi (Tanpa Login)
1. Buka `/` — tunjukkan ringkasan **4 potensi bahaya**, **alur 5 tahap**, **4 kanal pelaporan**, dan **3 target KPI** dari materi kuliah.
2. Simulasikan teknisi memindai QR di **Lift Hidrolik 2** dengan membuka `/z/lift-2`.
3. Tunjukkan redirect otomatis ke `/lapor?zona=lift-2` dengan zona **Lift Hidrolik 2** sudah terpilih otomatis, tombol sentuh besar untuk tangan kotor, dan banner checklist **Tahap 1 — Tanggap Darurat**.
4. Ketik cerita santai: *"tadi oli menetes dekat lift 2, si Budi hampir terpeleset"*.
   - Jika AI aktif: klik **Rapikan dengan AI** (terstruktur otomatis tanpa menyalahkan), lalu klik **Cek Bahasa Netral** dan **Pakai Versi Netral**.
   - Jika AI nonaktif: tunjukkan seluruh formulir tetap berjalan mulus secara manual.
5. Klik **Kirim Laporan K3** -> tunjukkan nomor kode (`HZ-2026-xxxx`), countdown batas waktu SLA, dan pengingat **Tahap 2: Lapor Lisan ke Kepala Bengkel**.

## Menit 0:45 – 1:45 | Denah Bengkel Hidup & Eskalasi SLA
1. Buka `/masuk`, pilih peran cepat **Kepala Bengkel** (`DEMO_MODE=true`).
2. Di `/peta` (**Denah Bengkel Hidup**):
   - Tunjukkan banner merah **Laporan Melewati Batas Waktu SLA** di bagian atas.
   - Tunjukkan zona panas (`Area Ganti Oli` dan `Lift Hidrolik 2`) yang berdenyut dengan arsiran non-warna + badge angka terbuka + `!SLA`.
   - Klik **Lift Hidrolik 2** untuk melihat drawer daftar laporan terbuka, status inspeksi mingguan, dan tombol **Lapor di Zona Ini** / **QR Zona**.
3. Buka `/zona/qr` untuk menunjukkan lembar A4 siap cetak bagi semua 10 zona bengkel.

## Menit 1:45 – 2:30 | Investigasi 5 Mengapa, Papan Bahaya, & Buku Log
1. Buka `/laporan` (**Buku Log K3**) — tunjukkan filter SLA `Overdue`, pencarian, tombol **Ekspor CSV**, dan **Cetak Buku Log**.
2. Klik salah satu laporan (`/laporan/[id]`) — tunjukkan 4 komponen formulir resmi, **Timeline Audit**, panel **Investigasi 5 Mengapa + Evaluasi Alat**, dan **Tindak Lanjut** berurut sesuai **Hierarki Pengendalian** (*Eliminasi → Rekayasa Teknis → Administratif & APD*).
3. Tunjukkan `/papan` (**Papan Bahaya**) untuk menempel kartu temuan harian tim secara cepat.

## Menit 2:30 – 3:00 | Mode Darurat Disnaker & Dashboard KPI
1. Buka `/darurat` — tunjukkan langkah **Tanggap Darurat**, tombol `tel:` P3K/Pimpinan/Disnaker, serta generator **Draf Laporan Resmi Disnaker** dengan batas waktu **2 × 24 jam** (Permenaker No. 03/MEN/1998) dan penegasan bahwa sistem hanya membuat draf (tidak auto-kirim).
2. Buka `/dashboard` dan `/inspeksi` — tunjukkan 3 kartu KPI utama (**0** kecelakaan berat, **% temuan ditindaklanjuti**, **1× inspeksi mingguan** + streak), kartu ringkasan verifikasi lapangan, grafik Recharts, serta **Ringkasan Mingguan AI** Kepala Bengkel.

---

# Skrip Demo Suara 2 Menit — Lapor Suara Satu Tombol & Verifikasi

1. **0:00 – 0:30 | Perekaman Satu Ketukan di HP (`/z/lift-2` → `/rekam?zona=lift-2`)**
   - Pindai QR **Lift Hidrolik 2** → mendarat di `/rekam?zona=lift-2` dengan chip `"Lokasi: Lift Hidrolik 2 ✓"` dan tombol bulat raksasa (`≥ 176px`).
   - Ketuk tombol oranye **REKAM**, ucapkan: *"Tadi oli tumpah dekat lift dua, hampir kepeleset"*, lalu ketuk **BERHENTI**.
   - Pada layar **Tinjau** pertama kali, isi **Identitas Pelapor** (Nama, Peran *Teknisi*, No. HP opsional) sekali saja (diingat otomatis di perangkat), lalu ketuk **KIRIM LAPORAN**.
   - Tunjukkan **Kode Pelacak** acak, pengingat **Tahap 2: Lapor Lisan ke Kepala Bengkel**, dan tautan `/cek/[kode]` yang **tidak menampilkan identitas pelapor**.
2. **0:30 – 1:15 | AI Audio Intake & Zona Menyala di Denah (`/peta`)**
   - Di belakang layar `ffmpeg` menormalisasi MP3 (tanpa metadata), AI menyusun draf kategori `hampir_celaka` / `bahaya_hampir_celaka` / `lantai_licin` tanpa pernah menerima identitas pelapor, dan menghitung **Skor Keterpercayaan** awal.
   - Buka `/peta`: tunjukkan polling 15 detik memicu animasi ping pada zona **Lift Hidrolik 2** dan badge status `"Belum Diverifikasi"`.
3. **1:15 – 2:00 | Pemeriksaan Petugas K3 (`/laporan/[id]`)**
   - Login sebagai **Petugas K3**, buka laporan baru dari `/laporan`.
   - Putar rekaman suara langsung (kontrol kecepatan **1× / 1.5×**), bandingkan **Transkrip Apa Adanya** dengan draf AI, cek **Skor Keterpercayaan + daftar faktor** dan **Laporan Serupa (72 jam)** bila ada, serta hubungi/konfirmasi **Identitas Pelapor**.
   - Isi catatan kondisi lapangan, centang **"Identitas pelapor terkonfirmasi"**, lalu klik **Simpan Verifikasi Lapangan**.
   - Buka `/cek/[kode]` lagi untuk menunjukkan status berubah menjadi `"Sudah dipastikan di lapangan"` tanpa membocorkan nama/rekaman pelapor.

