// Sebungkus — jendela waktu sesi (murni, tanpa React/DOM).
// Satu-satunya aturan "sesi masih terbuka" untuk tampilan warga.

export const FALLBACK_DURATION_SECONDS = 3 * 3600 // backfill DB: date+time WIB + 3 jam

export function sessionEndMs(s) {
  if (!s) return 0
  if (s.endsAt) return s.endsAt * 1000
  const base = new Date(`${s.date || '1970-01-01'} ${s.time || '00:00'}:00+07:00`)
  return Math.floor(base.getTime() / 1000) * 1000 + FALLBACK_DURATION_SECONDS * 1000
}

export function isSessionOpen(s, nowMs) {
  if (!s) return false
  return s.status !== 'closed' && nowMs < sessionEndMs(s)
}

export function selectOpenSessions(sessions, nowMs) {
  return (sessions || []).filter((s) => isSessionOpen(s, nowMs))
}
