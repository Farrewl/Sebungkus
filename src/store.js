// Sebungkus — mock persistence layer (localStorage, SQLite-compatible shape)
// Swappable later for a real /api backend — every public function returns plain data.
import { useEffect, useReducer, useSyncExternalStore } from 'react'

const KEY = 'sebungkus:v1'

const DAYS = (d) => {
  const x = new Date(Date.now() + d * 86400000)
  return x.toISOString().slice(0, 10)
}

function seedState() {
  const today = DAYS(0)
  const tomorrow = DAYS(1)
  const yesterday = DAYS(-1)
  return {
    sessions: [
      {
        id: 's1', spotId: 'spot-alif',
        title: 'Jumat Berkah Ibadah Subuh',
        food: 'Nasi padang · ayam goreng · lalapan',
        date: today, time: '05:30',
        status: 'live',
        recurring: 'weekly-friday',
        totalPortions: 60, qrQuota: 35, walkinQuota: 25,
        qrClaimed: 33, qrRedeemed: 19, walkinServed: 16,
        address: 'Jl. Cibadak No.45 · Cibeunying Kidul, Bandung',
        lat: -6.9175, lng: 107.6191,
        createdAt: Date.now() - 2 * 86400000,
      },
      {
        id: 's2', spotId: 'spot-lathif',
        title: 'Jamah Subuh Keluarga',
        food: 'Nasi uduk · sayur lodeh · tempe orek',
        date: tomorrow, time: '07:00',
        status: 'confirmed',
        recurring: 'weekly-friday',
        totalPortions: 40, qrQuota: 20, walkinQuota: 20,
        qrClaimed: 0, qrRedeemed: 0, walkinServed: 0,
        address: 'Jl. Cihampelas No.12 · Astana Anyar, Bandung',
        lat: -6.8956, lng: 107.6043,
        createdAt: Date.now() - 86400000,
      },
      {
        id: 's3', spotId: 'spot-pasir',
        title: 'Community Jamah Keluarga',
        food: 'Soto ayam · keripik · es teh manis',
        date: DAYS(3), time: '11:00',
        status: 'confirmed',
        recurring: 'weekly-monday',
        totalPortions: 40, qrQuota: 15, walkinQuota: 25,
        qrClaimed: 9, qrRedeemed: 2, walkinServed: 1,
        address: 'Jl. Raya Pasir Kaliki · Kec. Sukajadi, Bandung',
        lat: -6.9083, lng: 107.5985,
        createdAt: Date.now() - 5 * 86400000,
      },
      {
        id: 's4', spotId: 'spot-alif',
        title: 'Jumat Berkah Al-Falah (Kemarin)',
        food: 'Nasi goreng spesial · ayam · kerupuk',
        date: yesterday, time: '05:30',
        status: 'closed',
        totalPortions: 60, qrQuota: 35, walkinQuota: 25,
        qrClaimed: 34, qrRedeemed: 21, walkinServed: 12,
        address: 'Jl. Cibadak No.45 · Cibeunying Kidul, Bandung',
        lat: -6.9175, lng: 107.6191,
        createdAt: Date.now() - 3 * 86400000,
      },
    ],
    spots: [
      { id: 'spot-alif', name: 'Masjid Raya Al-Falah', lat: -6.9175, lng: 107.6191, address: 'Jl. Cibadak No.45 · Cibeunying Kidul, Bandung' },
      { id: 'spot-lathif', name: 'Masjid Al-Lathif', lat: -6.8956, lng: 107.6043, address: 'Jl. Cihampelas No.12 · Astana Anyar, Bandung' },
      { id: 'spot-pasir', name: 'Dapur Komunitas Pasir Kaliki', lat: -6.9083, lng: 107.5985, address: 'Jl. Raya Pasir Kaliki · Kec. Sukajadi, Bandung' },
    ],
    tickets: [],
    organizer: { name: '', pin: '', isLoggedIn: false, demoPin: '1234' },
  }
}

let state = load()
const listeners = new Set()

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw)
  } catch {}
  return seedState()
}

function save() {
  localStorage.setItem(KEY, JSON.stringify(state))
  emit()
}

function emit() {
  listeners.forEach((l) => l())
}

export function getState() {
  return state
}

export function subscribe(listener) {
  const onStorage = () => {
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) state = JSON.parse(raw)
    } catch {}
    listener()
  }
  window.addEventListener('storage', onStorage) // keep tabs in sync
  listeners.add(listener)
  return () => {
    window.removeEventListener('storage', onStorage)
    listeners.delete(listener)
  }
}

export function useStore() {
  const [, force] = useReducer((x) => x + 1, 0)
  useEffect(() => {
    const unsub = subscribe(() => force((x) => x + 1))
    return unsub
  }, [])
  return state
}

export function getSession(id) {
  return state.sessions.find((s) => s.id === id)
}

export function getSpot(id) {
  return state.spots.find((s) => s.id === id)
}

export function sessionStats(s) {
  const remainingQR = Math.max(0, s.qrQuota - s.qrClaimed)
  const remainingWalkin = Math.max(0, s.walkinQuota - s.walkinServed)
  const remaining = remainingQR + remainingWalkin
  const pctTotal = Math.round((remaining / s.totalPortions) * 100)
  return { remainingQR, remainingWalkin, remaining, pctTotal }
}

export function createSession(data) {
  const spot = state.spots.find((s) => s.id === data.spotId)
  const s = {
    id: 's' + Date.now(),
    spotId: data.spotId,
    title: data.title,
    food: data.food,
    date: data.date,
    time: data.time,
    status: 'scheduled',
    recurring: data.recurring || null,
    totalPortions: Number(data.totalPortions),
    qrQuota: Number(data.qrQuota),
    walkinQuota: Number(data.walkinQuota),
    qrClaimed: 0,
    qrRedeemed: 0,
    walkinServed: 0,
    address: spot.address,
    lat: spot.lat,
    lng: spot.lng,
    createdAt: Date.now(),
  }
  state.sessions.push(s)
  save()
  return s
}

export function setSessionStatus(id, status) {
  const s = getSession(id)
  if (!s || s.status === status) return s
  s.status = status
  save()
  return s
}

export function claimTicket(sessionId) {
  const s = getSession(sessionId)
  if (!s || (s.status !== 'live' && s.status !== 'confirmed'))
    return { ok: false, reason: 'belum_dibuka' }
  const { remaining } = sessionStats(s)
  if (remaining <= 0) return { ok: false, reason: 'habis' }

  // device-level cooldown: one active unredeemed ticket per session
  const existing = state.tickets.find(
    (t) => t.sessionId === sessionId && !t.redeemed && !t.expired,
  )
  if (existing) return { ok: true, ticket: existing }

  const code = 'SBG-' + Math.random().toString(36).slice(2, 8).toUpperCase()
  const ticket = {
    code,
    sessionId,
    issuedAt: Date.now(),
    redeemed: false,
    expired: false,
  }
  state.tickets.push(ticket)
  s.qrClaimed += 1
  save()
  return { ok: true, ticket }
}

export function redeemTicket(code) {
  const ticket = state.tickets.find((t) => t.code === code)
  if (!ticket) return { ok: false, message: 'Kupon tidak valid atau tidak ditemukan.' }
  if (ticket.redeemed) return { ok: false, message: 'Kupon sudah dipakai sebelumnya.' }
  ticket.redeemed = true
  const s = getSession(ticket.sessionId)
  s.qrRedeemed += 1
  save()
  return { ok: true, ticket, session: s }
}

export function claimWalkIn(sessionId) {
  const s = getSession(sessionId)
  if (!s || (s.status !== 'live' && s.status !== 'confirmed'))
    return { ok: false, reason: 'belum_dibuka' }
  const { remaining } = sessionStats(s)
  if (remaining <= 0) return { ok: false, reason: 'habis' }
  s.walkinServed += 1
  save()
  return { ok: true, s }
}

export function loginOrganizer(name, pin) {
  const org = state.organizer
  if (pin !== org.demoPin) return { ok: false, message: 'PIN organisator salah.' }
  org.name = name
  org.pin = pin
  org.isLoggedIn = true
  save()
  return { ok: true, organizer: org }
}

export function logoutOrganizer() {
  state.organizer.isLoggedIn = false
  save()
}

export function recapSession(id) {
  const s = getSession(id)
  if (!s) return null
  const { remaining } = sessionStats(s)
  const recap = {
    session: s,
    totalPortions: s.totalPortions,
    qrClaimed: s.qrClaimed,
    qrRedeemed: s.qrRedeemed,
    walkinServed: s.walkinServed,
    served: s.qrRedeemed + s.walkinServed,
    unclaimed: Math.max(0, s.qrClaimed - s.qrRedeemed), // auto-released on close
    remaining,
  }
  return recap
}
