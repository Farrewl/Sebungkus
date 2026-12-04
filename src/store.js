// Sebungkus — Full Supabase store (serverless).
import { useEffect, useReducer } from 'react'
import { supabase } from './lib/supabase'
import { getAuthRedirectUrl } from './lib/siteUrl'
import { sessionEndMs, isSessionOpen, selectOpenSessions } from './lib/sessionWindow'
export { sessionEndMs, isSessionOpen, selectOpenSessions }

const KEY = 'sebungkus:v3'
const EMPTY = { sessions: [], tickets: [], organizer: { id: '', name: '', isLoggedIn: false }, online: false }

// Selisih jam perangkat vs server (detik). Server satu-satunya sumber kebenaran.
let clockOffset = 0
export function nowServer() { return Date.now() / 1000 + clockOffset }

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const saved = { ...EMPTY, ...JSON.parse(raw), online: false }
      // Kupon hangus/kedaluwarsa dibersihkan dari perangkat; kupon redeemed tetap sebagai riwayat.
      saved.tickets = (saved.tickets || []).filter(
        (t) => !t.voided && !t.expired && (!t.expiresAt || nowServer() < t.expiresAt),
      )
      return saved
    }
  } catch {}
  return EMPTY
}

let state = load()
const listeners = new Set()
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)) } catch {} emit() }
function emit() { listeners.forEach((l) => l()) }

export function subscribe(listener) {
  const onStorage = () => { state = load(); listener() }
  window.addEventListener('storage', onStorage)
  listeners.add(listener)
  return () => { window.removeEventListener('storage', onStorage); listeners.delete(listener) }
}

function readCookie(name) {
  try {
    const m = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'))
    return m ? decodeURIComponent(m[2]) : ''
  } catch { return '' }
}

function deviceId() {
  let id = ''
  try { id = localStorage.getItem('sebungkus:device') || '' } catch {}
  if (!id) { try { id = sessionStorage.getItem('sebungkus:device') || '' } catch {} }
  if (!id) id = readCookie('sb_device')
  if (!id) {
    id = crypto.randomUUID()
  }
  try { localStorage.setItem('sebungkus:device', id) } catch {}
  try { sessionStorage.setItem('sebungkus:device', id) } catch {}
  try { document.cookie = `sb_device=${id}; path=/; max-age=31536000; SameSite=Lax` } catch {}
  return id
}

async function deviceHash() {
  const data = new TextEncoder().encode(deviceId())
  const buf = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function fromRow(r) {
  return {
    id: r.id, organizerId: r.organizer_id, title: r.title, food: r.menu || '',
    venue: r.venue || '', address: r.address, lat: r.lat, lng: r.lng,
    date: r.date, time: r.time, status: r.status,
    totalPortions: r.qr_quota + r.walkin_quota,
    qrQuota: r.qr_quota, walkinQuota: r.walkin_quota,
    qrRemaining: r.qr_remaining, walkinRemaining: r.walkin_remaining,
    qrClaimed: Math.max(0, r.qr_quota - r.qr_remaining),
    qrRedeemed: r.qr_redeemed || 0, walkinServed: r.walkin_served || 0,
    cutoffMinutes: r.cutoff_minutes, createdAt: Date.parse(r.created_at),
    endsAt: r.ends_at ? Date.parse(r.ends_at) / 1000 : null,
    closedAt: r.closed_at ? Date.parse(r.closed_at) / 1000 : null,
    closedReason: r.closed_reason || null,
  }
}

export async function refresh() {
  const { data: st } = await supabase.rpc('server_time')
  if (st) clockOffset = Date.parse(st) / 1000 - Date.now() / 1000
  const { data, error } = await supabase.from('meal_sessions').select('*').order('created_at', { ascending: false }).limit(100)
  if (error) {
    if (state.online) { state = { ...state, online: false }; emit() }
    return state
  }
  state = { ...state, sessions: data.map(fromRow), online: true }
  await syncTickets()
  save()
  return state
}

// Tandai kupon yang sudah di-scan, kedaluwarsa, atau sesinya tutup, lalu buang dari cache.
async function syncTickets() {
  if (!state.tickets.length) return
  const hash = await deviceHash()
  const { data, error } = await supabase.rpc('device_tickets', { p_device_token_hash: hash })
  if (error || !Array.isArray(data)) return

  const byCode = new Map(data.map((r) => [r.code, r]))
  let changed = false
  const updated = state.tickets.map((t) => {
    const row = byCode.get(t.code)
    if (!row) return t
    const redeemed = row.status === 'redeemed'
    const voided = Boolean(row.voided)
    const expired = row.status === 'expired_released' || nowServer() >= Number(row.expires_at)
    const endsAt = row.ends_at ? Number(row.ends_at) : t.endsAt
    if (t.redeemed !== redeemed || t.expired !== expired || t.voided !== voided || t.endsAt !== endsAt) {
      changed = true
      return { ...t, redeemed, expired, voided, endsAt }
    }
    return t
  })
  if (changed) {
    state = { ...state, tickets: updated }
    save()
  }
}

// Sinkronkan sesi kedaluwarsa ke database. Gagal jaringan/auth tidak boleh melempar.
// Penyaringan tampilan tetap di turunan openSessions (SSOT), jadi sesi lewat ends_at
// langsung hilang dari kartu/peta/tanpa menunggu cron; state.sessions utuh untuk organizer.
// Guard modul-level: useStore dipakai banyak komponen, sweep cukup sekali per 60 detik.
let sweepInFlight = false
let lastSweepAt = 0
async function sweepExpiredSessions() {
  const now = Date.now()
  if (sweepInFlight || now - lastSweepAt < 60000) return
  sweepInFlight = true
  lastSweepAt = now
  try {
    if (Array.isArray(state.sessions)) {
      const nowMs = now + clockOffset * 1000
      if (state.sessions.some((s) => !isSessionOpen(s, nowMs))) emit()
    }
    const { error } = await supabase.rpc('sweep_expired_sessions')
    if (error) console.warn('sweep_expired_sessions:', error.message)
  } catch (e) {
    console.warn('sweep_expired_sessions gagal:', e?.message || e)
  } finally {
    sweepInFlight = false
  }
}

export function deriveSpots(sessions) {
  const seen = new Map()
  for (const s of sessions) {
    const id = 'spot-' + (s.venue || s.address || s.id).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)
    if (!seen.has(id)) seen.set(id, { id, name: s.venue || 'Lokasi Jamah', lat: s.lat, lng: s.lng, address: s.address })
  }
  return [...seen.values()]
}

let channel = null
export function useStore() {
  const [, force] = useReducer((x) => x + 1, 0)
  useEffect(() => {
    const unsub = subscribe(() => force((x) => x + 1))
    const ticker = setInterval(() => emit(), 30000)
    sweepExpiredSessions().then(() => refresh())
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) syncOrganizer(data.session)
    })
    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        syncOrganizer(session)
        // Bersihkan hash URL (access_token) agar link tetap rapi setelah login OAuth.
        if (event === 'SIGNED_IN' && (window.location.hash || window.location.href.includes('#'))) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search)
        }
      }
      else {
        state = { ...state, organizer: { id: '', name: '', isLoggedIn: false } }
        save()
      }
    })
    if (!channel) {
      channel = supabase
        .channel('sebungkus-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'meal_sessions' }, () => refresh())
        .subscribe()
    }
    const onVisDb = () => { 
      if (document.visibilityState === 'visible') {
        emit()
        refresh()
        sweepExpiredSessions().then(() => refresh())
      }
    }
    document.addEventListener('visibilitychange', onVisDb)
    return () => {
      unsub()
      clearInterval(ticker)
      authSub.subscription.unsubscribe()
      document.removeEventListener('visibilitychange', onVisDb)
    }
  }, [])
  const nowMs = Date.now() + (clockOffset * 1000)
  const openSessions = selectOpenSessions(state.sessions, nowMs)
  const liveSessions = openSessions.filter(s => s.status === 'live')
  return { ...state, spots: deriveSpots(openSessions), openSessions, liveSessions, sessionEnded, ticketActive, fmtWIB, nowServer }
}

async function syncOrganizer(session) {
  const { data } = await supabase.from('organizers').select('name, address, lat, lng').eq('id', session.user.id).maybeSingle()
  if (!data) {
    // Profil belum ada (akun lama / trigger belum jalan): buat idempoten sebelum bisa membuat sesi.
    const name = session.user.user_metadata?.name || session.user.email || 'Penyelenggara'
    await supabase.from('organizers').upsert({ id: session.user.id, name }, { onConflict: 'id' })
    state = { ...state, organizer: { id: session.user.id, name, isLoggedIn: true } }
    save()
    return
  }
  state = { ...state, organizer: { id: session.user.id, name: data.name || session.user.email || '', isLoggedIn: true } }
  save()
}

export function getSession(id) { return state.sessions.find((s) => s.id === id) }

export function ticketActive(t) {
  if (!t || t.redeemed || t.expired || t.voided) return false
  if (t.expiresAt && nowServer() > t.expiresAt) return false
  const s = state.sessions.find((x) => x.id === t.sessionId)
  if (!s) return true // sesi belum dimuat; serahkan ke syncTickets
  if (s.status === 'closed') return false
  if (s.endsAt && nowServer() >= s.endsAt) return false
  return true
}



// Sesi dianggap selesai di klien juga, tanpa menunggu cron.
export function sessionEnded(s) {
  if (!s) return true
  return !isSessionOpen(s, Date.now() + clockOffset * 1000)
}

// Input datetime-local ditafsirkan sebagai WIB (+07:00 eksplisit), bukan jam perangkat.
export function wibLocalToIso(value) {
  if (!value) return null
  return new Date(`${value}:00+07:00`).toISOString()
}

export const WIB_TZ = 'Asia/Jakarta'
export function fmtWIB(ts) {
  if (!ts) return '--:--'
  return new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: WIB_TZ }).format(new Date(ts * 1000))
}
export function sessionStats(s) {
  const remainingQR = s.qrRemaining ?? Math.max(0, s.qrQuota - s.qrClaimed)
  const remainingWalkin = s.walkinRemaining ?? Math.max(0, s.walkinQuota - s.walkinServed)
  const remaining = Math.max(0, remainingQR) + Math.max(0, remainingWalkin)
  return { remainingQR, remainingWalkin, remaining, pctTotal: Math.round((remaining / (s.totalPortions || 1)) * 100) }
}

// Dashboard hanya boleh menyentuh jadwal milik akun yang sedang login.
export function ownsSession(id) {
  const s = state.sessions.find((x) => x.id === id)
  return Boolean(s && state.organizer.isLoggedIn && s.organizerId === state.organizer.id)
}

const DENIED = 'Akses ditolak: jadwal ini milik penyelenggara lain.'

const ERROR_TEXT = {
  SESSION_ENDED: 'Sesi sudah selesai.',
  ALREADY_USED: 'Kupon sudah dipakai.',
  TICKET_INVALID: 'Kupon tidak valid atau kedaluwarsa.',
  LOGIN_REQUIRED: 'Login penyelenggara diperlukan.',
}
export function mapError(msg) {
  const raw = String(msg || '')
  for (const [code, text] of Object.entries(ERROR_TEXT)) {
    if (raw.toUpperCase().includes(code)) return text
  }
  return raw || 'Terjadi kesalahan. Coba lagi.'
}

export async function createSession(data) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, message: 'Login penyelenggara diperlukan.' }
  await supabase.rpc('ensure_organizer_profile')

  const totalPortions = Math.floor(Number(data.totalPortions))
  const qrQuota = Math.floor(Number(data.qrQuota))
  if (!Number.isFinite(totalPortions) || totalPortions < 1)
    return { ok: false, message: 'Total porsi minimal 1.' }
  if (!Number.isFinite(qrQuota) || qrQuota < 0 || qrQuota > totalPortions)
    return { ok: false, message: 'Kuota QR harus antara 0 dan total porsi.' }

  const endsAt = wibLocalToIso(data.endsAt)
  if (!endsAt) return { ok: false, message: 'Waktu selesai wajib diisi.' }

  const { data: rpc, error } = await supabase.rpc('create_session', {
    p_title: data.title, p_menu: data.food, p_venue: data.venue, p_address: data.address,
    p_lat: Number(data.lat), p_lng: Number(data.lng),
    p_date: data.date, p_time: data.time, p_ends_at: endsAt,
    p_qr_quota: qrQuota, p_total_portions: totalPortions,
  })
  if (error) return { ok: false, message: mapError(error.message) }
  if (rpc?.error) return { ok: false, message: mapError(rpc.error) }
  await refresh()
  return { ok: true }
}

export async function extendSession(id, minutes) {
  if (!ownsSession(id)) return { ok: false, message: DENIED }
  const { data, error } = await supabase.rpc('extend_session', { p_session_id: id, p_minutes: minutes })
  if (error) return { ok: false, message: mapError(error.message) }
  if (data?.error) return { ok: false, message: mapError(data.error) }
  await refresh()
  return { ok: true }
}

export async function closeSessionNow(id) {
  if (!ownsSession(id)) return { ok: false, message: DENIED }
  const { data, error } = await supabase.rpc('close_session_now', { p_session_id: id })
  if (error) return { ok: false, message: mapError(error.message) }
  if (data?.error) return { ok: false, message: mapError(data.error) }
  await refresh()
  return { ok: true, recap: data }
}

export async function setSessionStatus(id, status) {
  if (!ownsSession(id)) return { ok: false, message: DENIED }
  // Mutasi status lewat RPC: server memverifikasi owner dan merilis no-show saat ditutup.
  const { data, error } = await supabase.rpc('update_session_status', { p_session_id: id, p_status: status })
  if (error) return { ok: false, message: error.message }
  if (data?.error) return { ok: false, message: data.error }
  await refresh()
  return { ok: true }
}

export async function claimTicket(sessionId) {
  const hash = await deviceHash()
  const { data, error } = await supabase.rpc('claim_portion', { p_session_id: sessionId, p_device_token_hash: hash })
  if (error) return { ok: false, reason: mapError(error.message) }
  if (data?.error) return { ok: false, reason: mapError(data.error) }
  if (data?.ticket) {
    const ticket = {
      code: data.ticket.code, payload: data.ticket.payload, sessionId,
      issuedAt: Date.now(), expiresAt: data.ticket.expiresAt,
      endsAt: data.ticket.endsAt || null, redeemed: false, expired: false, voided: false,
    }
    state.tickets.push(ticket)
    save()
    await refresh()
    return { ok: true, ticket }
  }
  return { ok: false, reason: 'Gagal mengambil porsi.' }
}

export async function redeemTicket(code) {
  const raw = String(code || '').trim()
  if (!raw) return { ok: false, message: 'Kupon tidak valid.' }
  const parts = raw.split('.')
  const isPayload = parts.length === 4
  const ticketCode = (isPayload ? parts[0] : raw).toUpperCase()
  const { data, error } = await supabase.rpc('redeem_qr_ticket', {
    p_ticket_code: ticketCode,
    p_payload: isPayload ? raw : null,
  })
  if (error) return { ok: false, message: mapError(error.message), code: String(error.message || '').toUpperCase() }
  if (data?.error) return { ok: false, message: mapError(data.error), code: String(data.error).toUpperCase() }
  const t = state.tickets.find((x) => x.code === ticketCode)
  if (t) { t.redeemed = true; save() }
  await refresh()
  return { ok: true, ticket: t }
}

export async function claimWalkIn(sessionId) {
  if (!ownsSession(sessionId)) return { ok: false, message: DENIED }
  const { data, error } = await supabase.rpc('record_walkin_claim', { p_session_id: sessionId, p_delta: 1 })
  if (error) return { ok: false, message: error.message }
  if (data?.error) return { ok: false, message: data.error }
  await refresh()
  return { ok: true }
}

export async function undoWalkIn(sessionId) {
  if (!ownsSession(sessionId)) return { ok: false, message: DENIED }
  const { data, error } = await supabase.rpc('record_walkin_claim', { p_session_id: sessionId, p_delta: -1 })
  if (error) return { ok: false, message: error.message }
  if (data?.error) return { ok: false, message: data.error }
  await refresh()
  return { ok: true }
}

export async function releaseNoShow(sessionId) {
  if (!ownsSession(sessionId)) return { ok: false, message: DENIED }
  const { data, error } = await supabase.rpc('release_expired_reservations', { p_session_id: sessionId })
  if (error) return { ok: false, message: error.message }
  await refresh()
  return { ok: true, released: data }
}

export async function organizerSignIn(email, password, captchaToken) {
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
    options: captchaToken ? { captchaToken } : undefined,
  })
  if (error) return { ok: false, message: error.message || 'Email atau password salah.' }
  return { ok: true }
}

export async function organizerSignUp(email, password, name, captchaToken) {
  const { error } = await supabase.auth.signUp({
    email, password,
    options: {
      data: { name },
      emailRedirectTo: getAuthRedirectUrl(),
      ...(captchaToken ? { captchaToken } : {}),
    },
  })
  if (error) return { ok: false, message: error.message }
  const { data } = await supabase.auth.getSession()
  if (!data.session) return { ok: true, message: 'Cek email untuk konfirmasi.' }
  return { ok: true }
}

export async function organizerSignInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: getAuthRedirectUrl() },
  })
  if (error) {
    return {
      ok: false,
      message: error.message || 'Gagal masuk dengan Google. Periksa koneksi lalu coba lagi.',
    }
  }
  return { ok: true }
}

export async function logoutOrganizer() {
  await supabase.auth.signOut()
  state = { ...state, organizer: { id: '', name: '', isLoggedIn: false } }
  save()
}

export function recapSession(id) {
  const s = getSession(id)
  if (!s) return null
  const { remaining } = sessionStats(s)
  return {
    session: s, totalPortions: s.totalPortions,
    qrClaimed: s.qrClaimed, qrRedeemed: s.qrRedeemed, walkinServed: s.walkinServed,
    served: s.qrRedeemed + s.walkinServed,
    unclaimed: Math.max(0, s.qrClaimed - s.qrRedeemed),
    voided: s.status === 'closed' ? Math.max(0, s.qrClaimed - s.qrRedeemed) : 0,
    remaining,
  }
}
