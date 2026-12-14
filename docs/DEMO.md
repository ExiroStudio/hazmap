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
2. Buka `/dashboard` dan `/inspeksi` — tunjukkan 3 kartu KPI utama (**0** kecelakaan berat, **% temuan ditindaklanjuti**, **1× inspeksi mingguan** + streak), grafik Recharts, serta **Ringkasan Mingguan AI** Kepala Bengkel.
