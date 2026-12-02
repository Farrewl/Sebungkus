// Sebungkus — URL kanonis untuk redirect autentikasi Supabase.
//
// Host aplikasi seharusnya selalu https://sebungkus.vercel.app. Sebelum ada
// kontak jaringan, gunakan window.location.origin (dev lokal / jaringan
// lokal). Saat produksi, pakai VITE_SITE_URL jika tersedia agar OAuth dan
// konfirmasi email kembali ke domain produksi — tidak pernah ke preview URL
// deployment lain.

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '[::1]'])

// Jaringan lokal saat dev (mis. uji di ponsel lewat Wi-Fi): tetap pakai origin.
function isLocalDevHost(host) {
  if (LOCAL_HOSTS.has(host)) return true
  if (host.endsWith('.local')) return true
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || a === 127
}

export function getAuthRedirectUrl() {
  if (typeof window === 'undefined') return ''

  const host = window.location.hostname
  const origin = window.location.origin

  // Dev lokal / jaringan LAN: kembali ke halaman yang sedang dibuka.
  if (isLocalDevHost(host)) return origin

  const envUrl = typeof import.meta.env === 'object' ? import.meta.env.VITE_SITE_URL : undefined
  if (envUrl) {
    const u = new URL(envUrl)
    return `${u.protocol}//${u.host}` // origin saja, tanpa path / hash / trailing slash
  }

  return origin
}

export function isCanonicalHost() {
  if (typeof window === 'undefined') return true
  return window.location.hostname === 'sebungkus.vercel.app'
}
