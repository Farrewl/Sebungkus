# Sebungkus

Peta porsi makan gratis komunitas dengan stok langsung. Warga membuka tautan, melihat titik terdekat, klaim porsi tanpa login, lalu menunjukkan kupon QR di lokasi. Penyelenggara mengatur jadwal dan memindai kupon.

Mobile-first, bisa di-install sebagai PWA, dan berjalan tanpa server sendiri: **React + Vite (static) langsung ke Supabase**.

## Mulai Cepat
```bash
npm install
cp .env.example .env     # isi VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY (+ VITE_SITE_URL)
npm run dev              # http://localhost:5173
```

Sebelum itu, jalankan `supabase/schema.sql` di SQL Editor project Supabase-mu. Langkah lengkap ada di [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Dokumentasi
| Dokumen | Isi |
|---|---|
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Setup Supabase dari nol, deploy Vercel, checklist rilis |
| [docs/ARSITEKTUR.md](docs/ARSITEKTUR.md) | Struktur folder, alur data, tabel, RPC, realtime |
| [docs/PANDUAN-KODE.md](docs/PANDUAN-KODE.md) | Aturan kode, konvensi desain, cara menambah fitur |

## Fitur
- Peta dan daftar lokasi jamah, diurutkan dari yang terdekat (GPS hanya di perangkat).
- Klaim tanpa login; satu porsi per perangkat per sesi.
- Kupon QR bertanda tangan HMAC, tetap bisa dibuka saat offline.
- Login: Google atau email/password, buat jadwal, pindai kupon, walk-in, rilis no-show, rekap CSV/JSON/WhatsApp.
- Stok tersinkron langsung lewat Supabase Realtime.
- RLS ketat: publik hanya baca, semua perubahan stok lewat RPC `SECURITY DEFINER`.

## Perintah
```bash
npm run dev      # server lokal
npm run build    # build static ke dist/
npm run preview  # cek hasil build
```

## Keamanan Singkat
`anon key` memang publik dan dilindungi RLS. Jangan pernah menaruh `service_role key` di frontend. Secret HMAC QR disimpan di tabel private `public.app_secrets` (tanpa policy RLS) dan tidak boleh ditulis di repo. Rotasi secret hanya saat tidak ada sesi live, karena kupon yang sudah terbit akan gagal verifikasi.

## Peran AI (Disclosure STACK 2026)
Fitur "waktu selesai sesi", hardening keamanan (RLS/RPC/audit), dan penyusunan skrip SQL pada rilis ini dikerjakan bersama asisten AI (Pi/Claude). Manusia tetap memutuskan desain, meninjau setiap perubahan, menjalankan migrasi di Supabase, dan menguji di perangkat. Kode yang belum diuji di perangkat nyata tidak diklaim selesai.
