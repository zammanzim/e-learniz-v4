# E-Learniz v4 — Portal Kelas Digital Modern

Rebuild penuh **E-Learniz** menggunakan arsitektur modular **Vite + React 19 + TypeScript + Tailwind CSS v4 + TanStack Query + Supabase (`v4` schema) + Cloudflare Worker & R2**.

---

## Ringkasan Arsitektur Fase 1

- **Clean Modern SaaS UI:** Permukaan bersih & fokus baca, Desktop Collapsible Sidebar + Mobile Bottom Navigation & Bottom Sheet, mendukung Light/Dark/Auto, 7 warna aksen, 4 pilihan font, kerapatan tampilan, serta Bahasa Indonesia/English.
- **Autentikasi Fleksibel tapi Ketat (RLS Penuh):**
  - **Siswa:** Pilih Kelas → Pilih Nama → **Klaim Mandiri** (bebas pilih mau kunci pakai PIN/Password atau masuk instan tanpa PIN). Seluruh sesi tetap memegang **Supabase Auth JWT** asli sehingga tidak ada celah manipulasi data antarsiswa.
  - **Guru & Pengurus Kelas (`teacher`, `class_admin`, `super_admin`):** Login password penuh.
  - **Mode Tamu:** Read-only.
- **3 Entitas Konten Terpisah + Rich Editor:**
  - `v4.announcements` (Pengumuman Kelas)
  - `v4.materials` (Materi Pelajaran per Bab + Blok Kode RPL dengan tombol Salin + Rumus Matematika KaTeX + Lampiran R2 + Tautan Eksternal)
  - `v4.assignments` + `v4.assignment_progress` (Daftar Tugas + Prioritas Jadwal Pintar + Optimistic Checklist)
- **Studio Admin (`/admin`):**
  - Ringkasan Kelas, **Matriks Progres Tugas Seluruh Siswa**, Manajemen Siswa/Staf & **1-Klik Reset PIN**, Editor Jadwal & Piket Visual, Manajemen Mapel, System Notice, Monitor Storage R2, dan Manajemen Kelas (`super_admin`).

---

## Langkah Aktivasi Pertama Kali

### 1. Setup Schema `v4` di Supabase
1. Buka **Supabase Dashboard → SQL Editor** pada project kamu.
2. Jalankan isi file `supabase/01_schema_v4.sql`.
3. Buka **Project Settings → Data API → Exposed schemas**, tambahkan `v4` lalu klik **Save** *(biarkan `v4_private` tidak di-expose agar fungsi internal tetap privat)*.
4. *(Opsional)* Jalankan `supabase/02_migrate_from_v3_v2.sql` untuk memigrasikan daftar kelas, siswa, staf, mata pelajaran, dan jadwal dari `v3` / `public` tanpa mengganggu web lama.

### 2. Deploy Cloudflare Worker (`worker/`)
```bash
cd worker
npx wrangler secret put R2_ACCESS_KEY
npx wrangler secret put R2_SECRET_KEY
npx wrangler secret put SUPABASE_SERVICE_KEY
npx wrangler deploy
```
Salin URL worker hasil deploy ke `.env` (`VITE_WORKER_BASE_URL`) bila berbeda dari nilai default di `src/lib/env.ts`.

### 3. Pengembangan Lokal & Build Produksi (Cloudflare Pages)
```bash
npm install
npm run dev      # Jalankan server lokal
npm run build    # Typecheck TypeScript + build produksi ke dist/
```
Untuk **Cloudflare Pages**, arahkan Build Command ke `npm run build` dan Build Output Directory ke `dist`. File `_redirects` dan `_headers` sudah otomatis terikut di dalam `dist/`.
