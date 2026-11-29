# Sebungkus

Peta jamah gratis komunitas dan pelacak stok porsi langsung (live) untuk acara seperti Jumat Berkah, dapur komunitas, dan gerakan relawan makanan.

## Menjalankan

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # build produksi ke dist/
npm run preview  # cek hasil build
```

## Alur Warga (tanpa login)

1. Buka aplikasi. Anda langsung melihat peta Bandung dan daftar jamah terdekat. Tidak ada layar registrasi.
2. Pilih kartu jamah atau pin di peta, lalu tekan **Ambil Kupon Makan**.
3. Voucher QR bergaris perforasi muncul dengan status **Siap Ditunjukkan ke Panitia**. Kupon disimpan di perangkat (`localStorage`) dan kuota porsi langsung berkurang.
4. Kupon yang masih aktif dapat dibuka lagi lewat tombol **Kupon saya aktif** di bagian bawah layar.

Catatan: satu perangkat hanya dapat memegang satu kupon aktif per sesi (pencegahan pemesanan ganda).

## Alur Penyelenggara

1. Tekan **Mode Penyelenggara** di header.
2. Masuk dengan nama apa pun dan PIN demo **1234**.
3. Tab **Jadwal**: buat jadwal baru (judul, menu, lokasi, tanggal, jam, total porsi, pembagian kuota QR vs walk-in), lalu jalankan status `Terjadwal -> Dikonfirmasi -> Live -> Selesai`. Tombol **+1 Walk-in** mencatat porsi tanpa ponsel.
4. Tab **Scan QR**: buka kamera dan pindai kupon warga, atau masukkan kode manual (mis. `SBG-XXXXXX`) bila kamera tidak tersedia. Kupon sah langsung ditandai terpakai; kupon ganda ditolak.
5. Tab **Rekap**: lihat sesi yang sudah ditutup (porsi QR ditukar, walk-in, tidak diambil) dan ekspor CSV/JSON.

## Data

Semua data disimpan di `localStorage` dengan kunci `sebungkus:v1` melalui lapisan `src/store.js`. Struktur data dibuat menyerupai tabel SQLite (sesi, spot, tiket, organisator) agar mudah dipindah ke API sungguhan. Hapus kunci tersebut di DevTools untuk mengembalikan data contoh.

Data contoh: Masjid Raya Al-Falah (Live, stok rendah), Masjid Al-Lathif (H-0 terkonfirmasi), Dapur Komunitas Pasir Kaliki (H-1 terkonfirmasi), dan satu sesi selesai untuk melihat rekap.

## Tumpukan

Vite, React, Tailwind CSS, Framer Motion, Leaflet + OpenStreetMap, `qrcode.react`, `html5-qrcode`, `lucide-react` (ikon kontrol kecil). Ilustrasi dan pin peta adalah SVG buatan sendiri di `src/components/vectors/`.
