# Panduan Deploy

Total waktu kurang lebih 20 menit. Tidak perlu kartu kredit.

## 1. Siapkan Supabase
1. Masuk https://supabase.com, buat **New project** (free tier).
2. Tunggu database siap (1-2 menit).
3. Buka **SQL Editor** -> **New query**.
4. Buka `supabase/schema.sql`. Secret HMAC kupon ada di tabel private `public.app_secrets` (baris `insert into public.app_secrets ... ('qr_hmac_secret', ...)`). Ganti nilai itu dengan milikmu sebelum menjalankan skrip:
   ```bash
   openssl rand -hex 32
   ```
   Tabel ini tanpa policy RLS dan hanya bisa dibaca fungsi `SECURITY DEFINER`, jadi secret tidak pernah ikut ke frontend.
5. Tempel seluruh isi file, klik **Run**. Skrip aman dijalankan ulang.
6. Buka **Project Settings -> API**, salin:
   - `Project URL`
   - `anon public key`

Opsional, agar kupon kedaluwarsa dirilis otomatis: aktifkan ekstensi `pg_cron` di **Database -> Extensions**. Skrip akan mendaftarkan job tiap 5 menit; kalau ekstensi tidak ada, gunakan tombol **Rilis** di aplikasi.

## 2. Jalankan Lokal
```bash
npm install
cp .env.example .env
```
Isi `.env`:
```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
VITE_SITE_URL=https://sebungkus.vercel.app
```
`VITE_SITE_URL` opsional: dipakai sebagai `redirectTo` login Google dan link konfirmasi email. Saat dev di localhost, nilainya diabaikan supaya kamu tetap kembali ke `http://localhost:5173`.
Lalu:
```bash
npm run dev
```
Buka http://localhost:5173.

## 3. Daftarkan Penyelenggara
1. Buka **Login** (di header) -> tab **Daftar**. Untuk akun baru gunakan Google via OAuth atau form email.
2. Isi nama, email, dan password.
3. Kalau project memakai konfirmasi email, cek inbox lalu masuk.
4. Profil di tabel `organizers` dibuat otomatis oleh trigger `handle_new_organizer`.

### Login via Google
Domain produksi kanonis Sebungkus adalah **https://sebungkus.vercel.app**. Semua tautan balik autentikasi harus mengarah ke sana.

1. Buka **Authentication -> Providers** di Supabase, aktifkan **Google**, masukkan Client ID + Client Secret dari **Google Cloud Console**.
2. Di Google Cloud Console -> **OAuth consent screen**, tambahkan domain Vercel sebagai domain terpercaya.
3. Di **Credentials -> OAuth 2.0 Client IDs**, isi **Authorized redirect URIs** (hanya ini yang diizinkan Google, bukan domain aplikasi):
   - `https://<project>.supabase.co/auth/v1/callback`
4. Supabase **Authentication -> URL Configuration**:
   - **Site URL**: `https://sebungkus.vercel.app` (tanpa trailing slash, tanpa path).
   - **Redirect URLs**:
     - `https://sebungkus.vercel.app/**`
     - `http://localhost:5173/**`
   - Jangan memakai wildcard `https://*.vercel.app/**` di produksi. Domain preview boleh ditambahkan sementara saat mengetes, lalu dihapus.
5. Set `VITE_SITE_URL=https://sebungkus.vercel.app` di Environment Variables Vercel (Production dan Preview). Ini yang dipakai kode sebagai `redirectTo`.
6. Untuk captcha email/password: isi `VITE_TURNSTILE_SITE_KEY` di Vercel, aktifkan **Turnstile** di **Authentication -> Protection** Supabase, lalu simpan site key + secret-nya. Turnstile tidak berlaku untuk alur OAuth Google.

#### Gejala: login selalu kembali ke domain lama
Kalau setelah login Google browser mendarat di domain lain (misal `sebungkus-<akun>.vercel.app` padahal kamu membuka `sebungkus.vercel.app`), penyebabnya hampir selalu konfigurasi, bukan kode:

1. `redirectTo` yang dikirim aplikasi tidak ada di daftar **Redirect URLs**, sehingga Supabase menolaknya dan jatuh ke **Site URL**. Kalau Site URL masih berisi domain lama, di situlah pengguna mendarat.
2. Site URL dan Redirect URLs tidak konsisten (satu memakai domain lama, satu domain baru).
3. Domain lama dipertahankan sebagai alias produksi di Vercel, jadi masih bisa diakses langsung.

Perbaikan: samakan Site URL + Redirect URLs dengan domain kanonis, set `VITE_SITE_URL`, deploy ulang. `vercel.json` juga mengalihkan host deployment lama ke domain kanonis dengan 307, tetapi redirect host **tidak** memperbaiki Site URL di Supabase — keduanya harus benar.

## 4. Deploy ke Vercel
1. Push repo ke GitHub.
2. Vercel -> **Add New Project** -> import repo.
3. Pengaturan:
   - Framework Preset: **Vite**
   - Build Command: `npm run build`
   - Output Directory: `dist`
4. **Environment Variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_TURNSTILE_SITE_KEY` (opsional, isi jika mau centang captcha di login/daftar)
   - `VITE_SITE_URL` = `https://sebungkus.vercel.app` (wajib untuk produksi agar OAuth kembali ke domain kanonis)
5. **Deploy**. `vercel.json` sudah mengarahkan semua rute ke `index.html`, jadi refresh tidak 404.

## 5. Pasang di Ponsel
- Android Chrome: menu -> **Install app** / **Tambahkan ke layar utama**.
- iOS Safari: tombol Bagikan -> **Add to Home Screen**.

## 6. Checklist Rilis
- [ ] `npm run build` selesai tanpa peringatan.
- [ ] Halaman utama terbuka di 360px dan 1440px.
- [ ] Klaim porsi berhasil; klaim kedua di perangkat yang sama ditolak.
- [ ] Kupon tampil, kode bisa disalin, dan tetap terlihat saat offline.
- [ ] Penyelenggara bisa mendaftar, membuat sesi, memindai kupon.
- [ ] Login Google dari domain produksi mendarat di domain produksi.
- [ ] Membuka host deployment lama teralihkan ke `https://sebungkus.vercel.app`.
- [ ] Stok berubah di dua perangkat sekaligus (uji Realtime).
- [ ] Tidak ada emoji Unicode di repo.

## 7. Pemeliharaan
- Ganti HMAC secret hanya saat tidak ada kupon aktif; kupon lama akan gagal diverifikasi.
- Pantau pemakaian di dashboard Supabase (free tier: 500 MB database, 5 GB bandwidth).
- Untuk mengosongkan data uji:
  ```sql
  delete from public.reservations;
  delete from public.meal_sessions;
  ```
