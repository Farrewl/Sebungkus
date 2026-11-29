# Sebungkus

Aplikasi web mobile-first untuk pembagian porsi makan gratis komunitas, dengan peta lokasi, stok langsung, dan kupon QR.

Arsitektur: **100% serverless** — React + Vite (static) langsung ke Supabase (Postgres + Auth + Realtime). Tidak ada server Node terpisah.

## Fitur
- Peta & daftar lokasi jamah, urut terdekat (izin lokasi opsional, diproses di perangkat).
- Klaim porsi tanpa login, 1 porsi per perangkat per sesi.
- Kupon QR bertanda tangan HMAC, bisa disimpan offline (PWA).
- Mode Penyelenggara: auth Supabase (email + password), buat jadwal, scan kupon, walk-in +1/-1, rilis no-show, rekap CSV/JSON/WhatsApp.
- Stok realtime di semua perangkat lewat Supabase Realtime.
- RLS: publik hanya boleh baca; semua perubahan stok lewat RPC `SECURITY DEFINER`.

## 1. Siapkan Supabase
1. Buat project baru di https://supabase.com (free tier).
2. Buka **SQL Editor** -> **New query**.
3. Buka file `supabase/schema.sql`, ganti dulu baris:
   ```sql
   select 'GANTI_DENGAN_STRING_RAHASIA_PANJANG_MU'
   ```
   dengan string acak panjang milikmu (contoh hasil `openssl rand -hex 32`).
4. Paste seluruh isi file -> **Run**. Semua tabel, RLS, RPC, realtime, dan seed aman dijalankan ulang.
5. Buka **Project Settings -> API**, catat:
   - `Project URL`
   - `anon public key`

## 2. Jalankan Lokal
```bash
npm install
cp .env.example .env
# isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY
npm run dev
```
Buka http://localhost:5173

Penyelenggara mendaftar lewat tombol **Mode Penyelenggara -> Daftar** (email + password). Kalau Supabase meminta konfirmasi email, cek inbox lalu login.

## 3. Deploy Frontend ke Vercel
1. Push repo ke GitHub.
2. Vercel -> **Add New Project** -> import repo.
3. Framework: **Vite**. Build Command: `npm run build`. Output: `dist`.
4. **Environment Variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Deploy. Buka domain Vercel, install ke home screen (PWA) lewat menu browser.

## 4. Catatan Keamanan
- `anon key` aman dipublikasikan; dilindungi RLS + RPC.
- Jangan pernah memakai `service_role key` di frontend.
- Ganti string HMAC di `supabase/schema.sql` sebelum produksi dan jangan commit nilainya.
- Kupon kedaluwarsa otomatis dirilis ke kuota walk-in (pg_cron, atau tombol **Rilis** di Mode Penyelenggara).

## Struktur
```
src/            React app (Vite)
src/store.js    Supabase client state, RPC, realtime
src/lib/supabase.js
supabase/schema.sql
public/         manifest + service worker + icon
```
