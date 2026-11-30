// Sebungkus — Full Supabase store (serverless).
import { useEffect, useReducer } from 'react'
import { supabase } from './lib/supabase'

const KEY = 'sebungkus:v3'
const EMPTY = { sessions: [], tickets: [], organizer: { id: '', name: '', isLoggedIn: false }, online: false }

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const saved = { ...EMPTY, ...JSON.parse(raw), online: false }
      // Kupon yang sudah ditukar/kedaluwarsa dibuang permanen dari perangkat.
      saved.tickets = (saved.tickets || []).filter(
        (t) => !t.redeemed && !t.expired && (!t.expiresAt || Date.now() / 1000 < t.expiresAt),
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
  }
}

export async function refresh() {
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
    const expired = row.status === 'expired_released' || Date.now() / 1000 >= Number(row.expires_at)
    if (t.redeemed !== redeemed || t.expired !== expired) {
      changed = true
      return { ...t, redeemed, expired }
    }
    return t
  })
  if (changed) {
    state = { ...state, tickets: updated }
    save()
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
    refresh()
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) syncOrganizer(data.session)
    })
    const { data: authSub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (session) syncOrganizer(session)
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
    const onVis = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      unsub()
      authSub.subscription.unsubscribe()
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])
  return { ...state, spots: deriveSpots(state.sessions) }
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
  if (!t || t.redeemed || t.expired) return false
  if (t.expiresAt && Date.now() / 1000 > t.expiresAt) return false
  const s = state.sessions.find((x) => x.id === t.sessionId)
  if (!s) return true // sesi belum dimuat; serahkan ke syncTickets
  if (s.status === 'closed') return false
  // Sesi lewat 6 jam dari jadwal = hangus walau organizer lupa menutup.
  const end = new Date(`${s.date}T${s.time}:00+07:00`).getTime() + 6 * 60 * 60 * 1000
  return Date.now() <= end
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

export async function createSession(data) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, message: 'Login penyelenggara diperlukan.' }
  // Pastikan profil organizers ada sebelum insert (trigger bisa terlewat untuk akun lama).
  await supabase.rpc('ensure_organizer_profile')

  // walkin_quota dihitung di sini: form tidak membawa walkinQuota, Number(undefined) = NaN -> null.
  const totalPortions = Math.floor(Number(data.totalPortions))
  const qrQuota = Math.floor(Number(data.qrQuota))
  if (!Number.isFinite(totalPortions) || totalPortions < 1)
    return { ok: false, message: 'Total porsi minimal 1.' }
  if (!Number.isFinite(qrQuota) || qrQuota < 0 || qrQuota > totalPortions)
    return { ok: false, message: 'Kuota QR harus antara 0 dan total porsi.' }
  const walkinQuota = Math.max(0, totalPortions - qrQuota)

  const { error } = await supabase.from('meal_sessions').insert({
    organizer_id: user.id,
    title: data.title, menu: data.food, venue: data.venue, address: data.address,
    lat: Number(data.lat), lng: Number(data.lng), date: data.date, time: data.time,
    qr_quota: qrQuota, qr_remaining: qrQuota,
    walkin_quota: walkinQuota, walkin_remaining: walkinQuota,
  })
  if (error) return { ok: false, message: error.message }
  await refresh()
  return { ok: true }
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
  if (error) return { ok: false, reason: error.message }
  if (data?.error) return { ok: false, reason: data.error }
  if (data?.ticket) {
    const ticket = {
      code: data.ticket.code, payload: data.ticket.payload, sessionId,
      issuedAt: Date.now(), expiresAt: data.ticket.expiresAt, redeemed: false, expired: false,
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
  if (error) return { ok: false, message: error.message }
  if (data?.error) return { ok: false, message: data.error }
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
    options: { data: { name }, ...(captchaToken ? { captchaToken } : {}) },
  })
  if (error) return { ok: false, message: error.message }
  const { data } = await supabase.auth.getSession()
  if (!data.session) return { ok: true, message: 'Cek email untuk konfirmasi.' }
  return { ok: true }
}

export async function organizerSignInWithGoogle(captchaToken) {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      ...(captchaToken ? { captchaToken } : {}),
    },
  })
  if (error) return { ok: false, message: error.message }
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
    remaining,
  }
}
