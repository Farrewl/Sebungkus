# Arsitektur Sebungkus

## Gambaran
```
Browser (React SPA)
   |-- @supabase/supabase-js --> Supabase Postgres (data + RPC)
   |                         --> Supabase Auth (penyelenggara)
   |                         --> Supabase Realtime (stok langsung)
   |-- Leaflet + OpenStreetMap (peta, tile publik)
   |-- Service Worker (cache app shell, kupon offline)
```
Tidak ada backend Node. Semua logika kritis (kuota, klaim, redeem, rilis) hidup di fungsi PostgreSQL `SECURITY DEFINER`, jadi browser tidak bisa menulis kolom stok secara langsung.

## Struktur Folder
```
src/
  App.jsx                      Shell aplikasi: header, peta, feed, modal
  main.jsx                     Bootstrap React + registrasi service worker
  index.css                    Tailwind, token warna, gaya Leaflet, safe-area
  store.js                     Sumber kebenaran: state, Supabase query, RPC, realtime
  lib/supabase.js              Klien Supabase tunggal
  hooks/useLocation.js         Geolokasi + cache jarak
  components/
    Feed.jsx                   Daftar sesi, urut jarak/jam
    SpotCard.jsx               Kartu lokasi + tombol klaim
    MapView.jsx                Leaflet map, marker SVG, popup
    BottomSheet.jsx            Detail lokasi + klaim porsi
    TicketModal.jsx            Kupon QR + unduh/salin
    OrganizerModal.jsx         Auth penyelenggara, buat sesi, rekap
    Scanner.jsx                Pemindai QR + input kode manual
    RollNumber.jsx             Animasi angka stok
    vectors/                   Ilustrasi SVG buatan sendiri
supabase/
  schema.sql                   Skema, RLS, RPC, realtime, seed (idempoten)
public/
  manifest.webmanifest         Metadata PWA
  sw.js                        Service worker (cache-first)
  icon.svg                     Ikon aplikasi
```

## Alur Data
1. `main.jsx` merender `App`, yang memakai `useStore()`.
2. `store.js` mengambil `meal_sessions` (publik), menyimpan cache di `localStorage`, lalu berlangganan Realtime. Setiap event memicu `refresh()`.
3. `spots` diturunkan dari sesi (`deriveSpots`) sehingga tidak ada data lokasi ganda.
4. Klaim porsi:
   - Browser menghitung hash perangkat (SHA-256) dan memanggil RPC `claim_portion`.
   - RPC mengunci baris sesi, memeriksa kuota, menolak klaim ganda, mengurangi `qr_remaining`, dan menyisipkan `reservations`.
   - Kode kupon dikembalikan; kupon disimpan di perangkat agar tetap tampil offline.
5. Redeem di lokasi: `Scanner` memanggil RPC `redeem_qr_ticket` dengan kode tiket. RPC memverifikasi tanda tangan HMAC, status, dan sesi.
6. Rilis no-show: `release_expired_reservations` memindahkan sisa kupon kedaluwarsa ke `walkin_remaining` tanpa melewati total porsi.

## Tabel
| Tabel | Keterangan |
|---|---|
| `organizers` | Profil penyelenggara, `id` = `auth.users.id`, dibuat otomatis oleh trigger |
| `meal_sessions` | Jadwal pembagian: venue, alamat, koordinat, jam, status, kuota QR/walk-in, counter |
| `reservations` | Kupon per klaim: `code`, `payload`, `device_token_hash`, status, waktu kedaluwarsa |

## Fungsi RPC
| Fungsi | Dipanggil dari | Tugas |
|---|---|---|
| `claim_portion(p_session_id, p_device_token_hash)` | warga | Klaim 1 kupon, atomik, cegah klaim ganda |
| `redeem_qr_ticket(p_ticket_code, p_session_id)` | penyelenggara | Verifikasi HMAC dan tandai kupon terpakai |
| `record_walkin_claim(p_session_id, p_delta)` | penyelenggara | Tambah/kurangi porsi walk-in |
| `release_expired_reservations(p_session_id)` | penyelenggara / pg_cron | Kembalikan kuota kupon kedaluwarsa |

## Keamanan
- RLS aktif di semua tabel.
- `anon` hanya bisa `SELECT`; tidak ada policy `INSERT`/`UPDATE` untuk `reservations` atau kolom kuota.
- `guard_quota_columns` menolak perubahan kuota di luar RPC.
- Kode kupon memakai HMAC-SHA256 dengan secret di database; secret tidak pernah dikirim ke browser.
- Auth penyelenggara memakai Supabase Auth; policy menulis hanya untuk `auth.uid() = organizer_id`.

## Realtime
Satu channel global `sebungkus-live` berlangganan `postgres_changes` pada `meal_sessions`. Channel dibuat sekali di level modul dan tidak dihapus per komponen, sehingga tidak ada listener ganda.

## PWA
- `sw.js` menyimpan app shell (HTML, JS, CSS, ikon) dengan strategi cache-first lalu revalidate.
- Kupon dan data sesi terakhir disimpan di `localStorage`, jadi kupon tetap terbaca tanpa jaringan.
- Registrasi service worker hanya di build produksi (`import.meta.env.PROD`).
