# Panduan Deploy

Total waktu kurang lebih 20 menit. Tidak perlu kartu kredit.

## 1. Siapkan Supabase
1. Masuk https://supabase.com, buat **New project** (free tier).
2. Tunggu database siap (1-2 menit).
3. Buka **SQL Editor** -> **New query**.
4. Buka `supabase/schema.sql`, ganti baris:
   ```sql
   select 'GANTI_DENGAN_STRING_RAHASIA_PANJANG_MU'
   ```
   dengan string acak milikmu. Buat dengan:
   ```bash
   openssl rand -hex 32
   ```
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
```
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

### (Opsional) Login via Google
1. Buka **Authentication -> Providers** di Supabase, aktifkan **Google**, masukkan Client ID + Client Secret dari **Google Cloud Console**.
2. Di Google Cloud Console -> **OAuth consent screen**, tambahkan domain Vercel sebagai domain terpercaya.
3. Di **Credentials -> OAuth 2.0 Client IDs**, tambahkan redirect URI: `https://<project>.supabase.co/auth/v1/callback` dan `https://<domain-vercel>/`.
4. Supabase **Authentication -> URL Configuration**, tambahkan `https://<domain-vercel>/**` ke **Redirect URLs**.
5. Untuk captcha: isi `VITE_TURNSTILE_SITE_KEY` di Vercel, aktifkan **Turnstile** di **Authentication -> Protection** Supabase, lalu simpan site key + secret-nya.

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
