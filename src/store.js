// Sebungkus — hybrid store: live Express API with offline localStorage fallback.
import { useEffect, useReducer } from 'react'

const KEY = 'sebungkus:v1'
const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
const SPOTS = [
  { id: 'spot-alif', name: 'Masjid Raya Al-Falah', lat: -6.9175, lng: 107.6191, address: 'Jl. Cibadak No.45 · Cibeunying Kidul, Bandung' },
  { id: 'spot-lathif', name: 'Masjid Al-Lathif', lat: -6.8956, lng: 107.6043, address: 'Jl. Cihampelas No.12 · Astana Anyar, Bandung' },
  { id: 'spot-pasir', name: 'Dapur Komunitas Pasir Kaliki', lat: -6.9083, lng: 107.5985, address: 'Jl. Raya Pasir Kaliki · Kec. Sukajadi, Bandung' },
]
const DAYS = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10)

function seedState() {
  return {
    sessions: [
      { id: 's1', spotId: 'spot-alif', title: 'Jumat Berkah Ibadah Subuh', food: 'Nasi padang · ayam goreng · lalapan', date: DAYS(0), time: '05:30', status: 'live', totalPortions: 60, qrQuota: 35, walkinQuota: 25, qrClaimed: 33, qrRedeemed: 19, walkinServed: 16, address: SPOTS[0].address, lat: SPOTS[0].lat, lng: SPOTS[0].lng, createdAt: Date.now() - 2 * 86400000 },
      { id: 's2', spotId: 'spot-lathif', title: 'Jamah Subuh Keluarga', food: 'Nasi uduk · sayur lodeh · tempe orek', date: DAYS(1), time: '07:00', status: 'confirmed', totalPortions: 40, qrQuota: 20, walkinQuota: 20, qrClaimed: 0, qrRedeemed: 0, walkinServed: 0, address: SPOTS[1].address, lat: SPOTS[1].lat, lng: SPOTS[1].lng, createdAt: Date.now() - 86400000 },
      { id: 's3', spotId: 'spot-pasir', title: 'Community Jamah Keluarga', food: 'Soto ayam · keripik · es teh manis', date: DAYS(3), time: '11:00', status: 'confirmed', totalPortions: 40, qrQuota: 15, walkinQuota: 25, qrClaimed: 9, qrRedeemed: 2, walkinServed: 1, address: SPOTS[2].address, lat: SPOTS[2].lat, lng: SPOTS[2].lng, createdAt: Date.now() - 5 * 86400000 },
    ],
    spots: SPOTS,
    tickets: [],
    organizer: { name: '', pin: '', isLoggedIn: false, demoPin: '1234' },
    online: false,
  }
}

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw)
      s.spots = SPOTS
      s.online = false
      return s
    }
  } catch {}
  return seedState()
}

let state = load()
const listeners = new Set()
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch {}
  emit()
}
function emit() { listeners.forEach((l) => l()) }
export function getState() { return state }
export function subscribe(listener) {
  const onStorage = () => { state = load(); listener() }
  window.addEventListener('storage', onStorage)
  listeners.add(listener)
  return () => { window.removeEventListener('storage', onStorage); listeners.delete(listener) }
}

// device fingerprint for anti-abuse; sent as header, hashed server-side
function deviceId() {
  let id = localStorage.getItem('sebungkus:device')
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()))
    localStorage.setItem('sebungkus:device', id)
  }
  return id
}

async function api(path, options = {}) {
  try {
    const res = await fetch(API + path, {
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'x-device-token': deviceId(), ...(options.headers || {}) },
      ...options,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { __error: data.error || 'Permintaan gagal' }
    return data
  } catch { return null } // offline / server down
}

function matchSpot(s) {
  return SPOTS.find((p) => Math.abs(p.lat - s.lat) < 0.002 && Math.abs(p.lng - s.lng) < 0.002)?.id || 'spot-alif'
}
function fromApi(s) {
  return { ...s, spotId: matchSpot(s), recurring: null }
}

let polling = false
export async function refresh() {
  const rows = await api('/api/sessions')
  if (rows && !rows.__error) {
    state = { ...state, sessions: rows.map(fromApi), online: true }
    emit()
  } else if (state.online) {
    state = { ...state, online: false }
    emit()
  }
  return state
}

export function useStore() {
  const [, force] = useReducer((x) => x + 1, 0)
  useEffect(() => {
    const unsub = subscribe(() => force((x) => x + 1))
    refresh()
    if (!polling) {
      polling = true
      setInterval(refresh, 30000)
    }
    return unsub
  }, [])
  return state
}

export function getSession(id) { return state.sessions.find((s) => s.id === id) }
export function getSpot(id) { return SPOTS.find((s) => s.id === id) }
export function sessionStats(s) {
  const remainingQR = Math.max(0, s.qrQuota - s.qrClaimed)
  const remainingWalkin = Math.max(0, s.walkinQuota - s.walkinServed)
  const remaining = remainingQR + remainingWalkin
  return { remainingQR, remainingWalkin, remaining, pctTotal: Math.round((remaining / (s.totalPortions || 1)) * 100) }
}

export async function createSession(data) {
  const spot = getSpot(data.spotId) || SPOTS[0]
  const payload = {
    title: data.title, food: data.food, date: data.date, time: data.time,
    lat: spot.lat, lng: spot.lng, address: spot.address,
    totalPortions: Number(data.totalPortions), qrQuota: Number(data.qrQuota), walkinQuota: Number(data.walkinQuota),
  }
  const created = await api('/api/sessions', { method: 'POST', body: JSON.stringify(payload) })
  if (created && !created.__error) { await refresh(); return created }
  // offline fallback
  const local = { id: 'local-' + Date.now(), ...payload, spotId: spot.id, status: 'scheduled', qrClaimed: 0, qrRedeemed: 0, walkinServed: 0, createdAt: Date.now() }
  state.sessions.push(local); save()
  return local
}

export async function setSessionStatus(id, status) {
  const updated = await api(`/api/sessions/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: status.toUpperCase() }) })
  if (updated && !updated.__error) { await refresh(); return updated }
  const s = getSession(id)
  if (s) { s.status = status; save() }
  return s
}

export async function claimTicket(sessionId) {
  const created = await api('/api/claim', { method: 'POST', body: JSON.stringify({ sessionId }) })
  if (created?.__error) return { ok: false, reason: created.__error }
  if (created?.ticket) {
    await refresh()
    const ticket = { code: created.ticket.code, payload: created.ticket.payload, sessionId, issuedAt: Date.now(), redeemed: false, expired: false }
    state.tickets.push(ticket); save()
    return { ok: true, ticket }
  }
  if (created === null) {
    // offline fallback keeps demo usable without backend
    const s = getSession(sessionId)
    if (!s || (s.status !== 'live' && s.status !== 'confirmed')) return { ok: false, reason: 'belum_dibuka' }
    const ticket = { code: 'SBG-' + Math.random().toString(36).slice(2, 8).toUpperCase(), payload: 'OFFLINE.' + sessionId, sessionId, issuedAt: Date.now(), redeemed: false, expired: false }
    state.tickets.push(ticket); s.qrClaimed++; save()
    return { ok: true, ticket, offline: true }
  }
  return { ok: false, reason: created }
}

export async function redeemTicket(code) {
  const payload = String(code || '').trim()
  const res = await api('/api/redeem', { method: 'POST', body: JSON.stringify({ code: payload }) })
  if (res?.__error) return { ok: false, message: res.__error }
  if (res?.ok) {
    await refresh()
    const t = state.tickets.find((x) => x.payload === payload)
    if (t) { t.redeemed = true; save() }
    return { ok: true, ticket: t }
  }
  if (res === null) {
    const t = state.tickets.find((x) => x.payload === payload || x.code === payload)
    if (!t) return { ok: false, message: 'Kupon tidak ditemukan (offline).' }
    if (t.redeemed) return { ok: false, message: 'Kupon sudah dipakai.' }
    t.redeemed = true
    const s = getSession(t.sessionId)
    if (s) s.qrRedeemed++
    save()
    return { ok: true, ticket: t, session: s, offline: true }
  }
  return { ok: false, message: String(res) }
}

export async function claimWalkIn(sessionId) {
  const updated = await api('/api/walkin', { method: 'POST', body: JSON.stringify({ sessionId }) })
  if (updated && !updated.__error) { await refresh(); return { ok: true, s: updated } }
  const s = getSession(sessionId)
  if (!s) return { ok: false, reason: 'tidak_ditemukan' }
  s.walkinServed++; save()
  return { ok: true, s, offline: true }
}

export async function undoWalkIn(sessionId) {
  const updated = await api('/api/walkin/undo', { method: 'POST', body: JSON.stringify({ sessionId }) })
  if (updated && !updated.__error) { await refresh(); return { ok: true, s: updated } }
  const s = getSession(sessionId)
  if (s && s.walkinServed > 0) { s.walkinServed--; save() }
  return { ok: true, s, offline: true }
}

export async function loginOrganizer(name, pin) {
  const res = await api('/api/organizer/login', { method: 'POST', body: JSON.stringify({ name, pin }) })
  if (res?.__error) return { ok: false, message: res.__error }
  if (res) {
    state.organizer = { name: res.name, pin: '', isLoggedIn: true, demoPin: '1234' }
    save()
    return { ok: true, organizer: state.organizer }
  }
  if (pin !== state.organizer.demoPin) return { ok: false, message: 'PIN organisator salah.' }
  state.organizer = { name: name || 'Penyelenggara', pin, isLoggedIn: true, demoPin: '1234' }
  save()
  return { ok: true, organizer: state.organizer, offline: true }
}

export function logoutOrganizer() {
  state.organizer = { ...state.organizer, isLoggedIn: false }
  fetch(API + '/api/organizer/logout', { method: 'POST', credentials: 'include' }).catch(() => {})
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
