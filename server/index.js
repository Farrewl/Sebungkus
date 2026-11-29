import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import crypto from 'crypto'
import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
import { initDb } from './db.js'
import { signToken, authRequired, ownsSession } from './auth.js'
import { mapSession, sessionStartMs } from './utils.js'

const app = express()
app.use(helmet())
app.use(cors({ origin: true, credentials: true }))
app.use(cookieParser())
app.use(express.json({ limit: '64kb' }))

const PORT = process.env.PORT || 3001
const QR_HMAC_SECRET = process.env.QR_HMAC_SECRET || 'dev_qr_secret_change_me'
const NO_SHOW_CUTOFF_MIN = Number(process.env.NO_SHOW_CUTOFF_MIN || 15)
const db = new DatabaseSync(process.env.DATABASE_URL || path.join(process.cwd(), 'dev.db'))
initDb(db)

function now() { return Date.now() }
function uid() { return crypto.randomUUID() }
function hashPin(pin) { return crypto.createHash('sha256').update(String(pin)).digest('hex') }
function signPayload(ticketId, sid, exp) {
  const body = `${ticketId}.${sid}.${exp}`
  return `${body}.${crypto.createHmac('sha256', QR_HMAC_SECRET).update(body).digest('hex')}`
}
function verifyPayload(code) {
  const parts = String(code || '').split('.')
  if (parts.length !== 4) return null
  const [ticketId, sid, expStr, sig] = parts
  const expected = crypto.createHmac('sha256', QR_HMAC_SECRET).update(`${ticketId}.${sid}.${expStr}`).digest('hex')
  if (sig !== expected) return null
  const exp = Number(expStr)
  return Number.isFinite(exp) && exp >= Math.floor(now() / 1000) ? { ticketId, sid, exp } : null
}
function sanitize(v) { return String(v || '').replace(/[<>"'`\\]/g, '').trim().slice(0, 200) }

app.get('/api/health', (req, res) => res.json({ ok: true }))

app.get('/api/sessions', (req, res) => {
  const rows = db.prepare('SELECT * FROM session ORDER BY created_at DESC LIMIT 50').all()
  res.json(rows.map(mapSession))
})

app.post('/api/organizer/login', (req, res) => {
  const { name, pin } = req.body || {}
  if (!name || !pin) return res.status(400).json({ error: 'Nama dan PIN wajib diisi.' })
  const org = db.prepare('SELECT * FROM organizer WHERE name = ?').get(String(name))
  if (org) {
    const ok = crypto.timingSafeEqual(Buffer.from(hashPin(pin)), Buffer.from(org.pin_hash))
    if (!ok) return res.status(401).json({ error: 'PIN salah.' })
    res.cookie('token', signToken(org.id), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax' })
    return res.json({ name: org.name })
  }
  const id = uid()
  db.prepare('INSERT INTO organizer (id,name,pin_hash) VALUES (?,?,?)').run(id, String(name).slice(0, 60), hashPin(pin))
  res.cookie('token', signToken(id), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax' })
  res.json({ name: String(name).slice(0, 60) })
})

app.get('/api/organizer/me', authRequired, (req, res) => res.json({ id: req.orgId }))

app.post('/api/organizer/logout', (req, res) => { res.clearCookie('token'); res.json({ ok: true }) })

app.post('/api/sessions', authRequired, (req, res) => {
  const b = req.body || {}
  const total = Math.max(1, Math.floor(Number(b.totalPortions) || 1))
  const qr = Math.max(0, Math.min(total, Math.floor(Number(b.qrQuota) || 0)))
  const s = {
    id: uid(), organizer_id: req.orgId,
    title: sanitize(b.title), food: sanitize(b.food), address: sanitize(b.address),
    lat: Number(b.lat), lng: Number(b.lng), date: sanitize(b.date), time: sanitize(b.time) || '18:00',
    status: 'SCHEDULED', total_portions: total, qr_quota: qr, walkin_quota: total - qr,
    qr_claimed: 0, qr_redeemed: 0, walkin_served: 0, created_at: now(),
  }
  db.prepare('INSERT INTO session (id,organizer_id,title,food,address,lat,lng,date,time,status,total_portions,qr_quota,walkin_quota,qr_claimed,qr_redeemed,walkin_served,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(s.id, s.organizer_id, s.title, s.food, s.address, s.lat, s.lng, s.date, s.time, s.status, s.total_portions, s.qr_quota, s.walkin_quota, s.qr_claimed, s.qr_redeemed, s.walkin_served, s.created_at)
  res.status(201).json(mapSession(s))
})

app.patch('/api/sessions/:id/status', authRequired, ownsSession(db), (req, res) => {
  const allowed = ['SCHEDULED', 'AWAITING_D1', 'CONFIRMED', 'LIVE', 'CLOSED']
  if (!allowed.includes(req.body.status)) return res.status(400).json({ error: 'Invalid status' })
  db.prepare('UPDATE session SET status = ? WHERE id = ?').run(req.body.status, req.params.id)
  res.json(mapSession(db.prepare('SELECT * FROM session WHERE id = ?').get(req.params.id)))
})

app.post('/api/claim', (req, res) => {
  const { sessionId } = req.body || {}
  if (!sessionId) return res.status(400).json({ error: 'session_id_required' })
  const rawDev = String(req.headers['x-device-token'] || 'anon:' + req.ip)
  const deviceHash = crypto.createHash('sha256').update(rawDev).digest('hex')
  if (db.prepare('SELECT 1 FROM session_device WHERE session_id = ? AND device_hash = ? LIMIT 1').get(sessionId, deviceHash)) {
    return res.status(409).json({ error: 'Kamu sudah mengambil porsi di sesi ini.' })
  }
  const rateKey = `${req.ip}:${deviceHash}`
  const last = db.prepare('SELECT created_at FROM claim_rate WHERE rate_key = ? LIMIT 1').get(rateKey)
  if (last && last.created_at > now() - 60000) return res.status(429).json({ error: 'Terlalu banyak permintaan. Tunggu sebentar.' })

  // atomic stock decrement, race-condition safe
  const claim = db.prepare(`UPDATE session SET qr_claimed = qr_claimed + 1 WHERE id = ? AND status IN ('LIVE','CONFIRMED') AND qr_claimed < qr_quota`).run(sessionId)
  if (claim.changes === 0) {
    const dup = db.prepare('SELECT 1 FROM session_device WHERE session_id = ? AND device_hash = ? LIMIT 1').get(sessionId, deviceHash)
    return res.status(409).json({ error: dup ? 'Kamu sudah mengambil porsi di sesi ini.' : 'Porsi sudah habis.' })
  }
  db.prepare('INSERT INTO claim_rate (rate_key,created_at) VALUES (?,?) ON CONFLICT(rate_key) DO UPDATE SET created_at = excluded.created_at').run(rateKey, now())
  db.prepare('INSERT INTO session_device (session_id,device_hash,created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING').run(sessionId, deviceHash, now())
  const exp = Math.floor(now() / 1000) + 86400
  const id = uid()
  const payload = signPayload(id, sessionId, exp)
  const code = 'SBG-' + crypto.randomBytes(3).toString('hex').toUpperCase()
  db.prepare('INSERT INTO ticket (id,session_id,code,payload,redeemed,redeemed_at,expires_at) VALUES (?,?,?,?,?,?,?)').run(id, sessionId, code, payload, 0, null, exp)
  res.cookie('device', crypto.createHmac('sha256', QR_HMAC_SECRET).update(deviceHash).digest('hex'), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax' })
  res.json({ ok: true, ticket: { id, code, payload, sessionId, expiresAt: exp } })
})

app.post('/api/redeem', authRequired, (req, res) => {
  const parsed = verifyPayload(req.body.code)
  if (!parsed) return res.status(404).json({ error: 'Kupon tidak valid atau kedaluwarsa.' })
  const session = db.prepare('SELECT organizer_id FROM session WHERE id = ?').get(parsed.sid)
  if (!session) return res.status(404).json({ error: 'Sesi tidak ditemukan.' })
  if (session.organizer_id !== req.orgId) return res.status(403).json({ error: 'Bukan sesi milikmu.' })
  const ticket = db.prepare('SELECT * FROM ticket WHERE id = ?').get(parsed.ticketId)
  if (!ticket) return res.status(404).json({ error: 'Kupon tidak ditemukan.' })
  if (ticket.redeemed !== 0) return res.status(409).json({ error: 'Kupon sudah dipakai.' })
  db.prepare('UPDATE ticket SET redeemed = 1, redeemed_at = ? WHERE id = ?').run(now(), ticket.id)
  db.prepare('UPDATE session SET qr_redeemed = qr_redeemed + 1 WHERE id = ?').run(ticket.session_id)
  res.json({ ok: true, ticket: { id: ticket.id, sessionId: ticket.session_id } })
})

app.post('/api/walkin', authRequired, ownsSession(db), (req, res) => {
  db.prepare('UPDATE session SET walkin_served = walkin_served + 1 WHERE id = ?').run(req.body.sessionId)
  res.json(mapSession(db.prepare('SELECT * FROM session WHERE id = ?').get(req.body.sessionId)))
})

app.post('/api/walkin/undo', authRequired, ownsSession(db), (req, res) => {
  db.prepare('UPDATE session SET walkin_served = MAX(0, walkin_served - 1) WHERE id = ?').run(req.body.sessionId)
  res.json(mapSession(db.prepare('SELECT * FROM session WHERE id = ?').get(req.body.sessionId)))
})

/* cron: D-1 gate + no-show auto-release */
setInterval(() => {
  const sessions = db.prepare('SELECT * FROM session').all()
  for (const s of sessions) {
    const start = sessionStartMs(s.date, s.time)
    if (s.status === 'SCHEDULED' && start - now() <= 86400000 && start > now()) {
      db.prepare("UPDATE session SET status = 'AWAITING_D1' WHERE id = ?").run(s.id)
    }
    if (s.status === 'LIVE' || s.status === 'CONFIRMED') {
      const cutoffSec = Math.floor((start + NO_SHOW_CUTOFF_MIN * 60000) / 1000)
      const pending = db.prepare('SELECT * FROM ticket WHERE session_id = ? AND redeemed = 0').all(s.id)
      for (const t of pending) {
        if (t.expires_at <= cutoffSec) {
          db.prepare('UPDATE ticket SET redeemed = -1 WHERE id = ?').run(t.id)
          db.prepare('UPDATE session SET qr_claimed = MAX(0,qr_claimed-1), walkin_quota = walkin_quota + 1 WHERE id = ?').run(s.id)
        }
      }
    }
  }
}, 60000).unref()

app.listen(PORT, () => console.log(`Sebungkus API on :${PORT}`))
export { app }
