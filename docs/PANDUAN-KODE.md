# Panduan Kode

## Aturan yang Tidak Boleh Dilanggar
1. **Nol emoji Unicode** di mana pun (`src/`, `docs/`, `supabase/`). Ikon memakai `lucide-react` atau SVG sendiri.
2. **Warga tidak pernah login.** Klaim porsi harus selesai dalam dua ketukan.
3. **Hanya RPC yang boleh mengubah stok.** Jangan menambah policy `UPDATE` untuk `anon`.
4. **Jangan memakai `service_role key`** di frontend.
5. **Mobile dulu.** Uji di lebar 360px sebelum lebar desktop.

## Gaya Visual
Token warna ada di `src/index.css` (`@theme`):

| Token | Nilai | Pemakaian |
|---|---|---|
| `alabaster` | `#FAF7F2` | Latar utama |
| `card` | `#FFFDF9` | Kartu dan sheet |
| `terracotta` | `#D95D24` | Aksen utama, aksi |
| `pandan` | `#15803D` | Status tersedia/berhasil |
| `ochre` | `#B45309` | Peringatan, offline |
| `ink` | `#1C1917` | Teks dan tombol gelap |

Ilustrasi baru masuk ke `src/components/vectors/` sebagai komponen SVG dengan dua tone (warna aksen + `ink`), tanpa emoji dan tanpa gambar raster.

## Animasi
`framer-motion` dipakai dalam tiga fase:
- **Sebelum**: masuk halus (`opacity`, geser kecil).
- **Selama**: umpan balik langsung (skala tombol, pulsa stok).
- **Sesudah**: keluar cepat, tanpa menggeser layout.

Hindari animasi tak berujung selain indikator status (mis. titik hijau live).

## Menambah Fitur
1. Perubahan data -> tambah kolom di `supabase/schema.sql` **dan** jalankan ulang file (idempoten).
2. Operasi tulis -> tambah fungsi `SECURITY DEFINER` baru, lalu `revoke` dari `public` dan `grant` ke `anon` atau `authenticated` sesuai peran.
3. Panggil dari `src/store.js` lewat `supabase.rpc(...)`; jangan menaruh logika kuota di komponen.
4. Komponen tetap tipis: ambil data dan aksi dari store.
5. Setelah selesai: `npm run build` harus bersih tanpa peringatan.

## Checklist Sebelum Commit
```bash
npm run build
grep -rnP '(\p{Emoji_Presentation}|\p{Extended_Pictographic})' src supabase docs   # harus kosong
```
- Tidak ada `console.log` sisa debug.
- Tidak ada file `.env` yang ikut ter-commit.
- Uji klaim porsi dua kali di perangkat yang sama: harus ditolak dengan pesan jelas.

## Troubleshooting
| Gejala | Penyebab umum | Perbaikan |
|---|---|---|
| Layar kosong | Env Supabase belum diisi | Cek `VITE_SUPABASE_URL` di `.env` atau Vercel |
| `row-level security` saat buat sesi | Belum login atau baris `organizers` tidak ada | Masuk lewat Mode Penyelenggara |
| Kupon gagal di-redeem | HMAC secret berubah setelah kupon dibuat | Pastikan secret tetap sama |
| Peta abu-abu | Wadah berubah ukuran | `map.invalidateSize()` sudah dipanggil pada resize |
| Refresh 404 di Vercel | `vercel.json` hilang | Pastikan rewrite ke `/index.html` ada |
