require('dotenv').config()
const express = require('express')
const cors = require('cors')
const helmet = require('helmet')
const jwt = require('jsonwebtoken')
const crypto = require('crypto')
const { DatabaseSync } = require('node:sqlite')
const path = require('path')

const app = express()
app.use(helmet())
app.use(cors({ origin: true, credentials: true }))
app.use(express.json({ limit: '64kb' }))

const PORT = process.env.PORT || 3001
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me'
const QR_HMAC_SECRET = process.env.QR_HMAC_SECRET || 'dev_qr_secret_change_me'
const NO_SHOW_CUTOFF_MIN = Number(process.env.NO_SHOW_CUTOFF_MIN || 15)
const WIB_MS = 7 * 60 * 60 * 1000

const db = new DatabaseSync(process.env.DATABASE_URL || path.join(__dirname, '..', 'dev.db'))
db.exec(`
  CREATE TABLE IF NOT EXISTS organizer (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    pin_hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS session (
    id TEXT PRIMARY KEY,
    organizer_id TEXT NOT NULL,
    title TEXT NOT NULL,
    food TEXT NOT NULL,
    address TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    date TEXT NOT NULL,
    time TEXT NOT NULL,
    status TEXT NOT NULL,
    total_portions INTEGER NOT NULL,
    qr_quota INTEGER NOT NULL,
    walkin_quota INTEGER NOT NULL,
    qr_claimed INTEGER NOT NULL DEFAULT 0,
    qr_redeemed INTEGER NOT NULL DEFAULT 0,
    walkin_served INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ticket (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    code TEXT NOT NULL UNIQUE,
    redeemed INTEGER NOT NULL DEFAULT 0,
    redeemed_at INTEGER,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS session_device (
    session_id TEXT NOT NULL,
    device_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (session_id, device_hash)
  );
  CREATE TABLE IF NOT EXISTS claim_rate (
    rate_key TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
  );
`)

function now() { return Date.now() }
function uid() { return crypto.randomUUID() }
function hashPin(pin) { return crypto.createHash('sha256').update(String(pin)).digest('hex') }
function signPayload(sessionId, expiresAtSec) { return `${sessionId}.${expiresAtSec}.${crypto.createHmac('sha256', QR_HMAC_SECRET).update(`${sessionId}.${expiresAtSec}`).digest('hex')}` }
function verifyPayload(code) {
  const parts = String(code || '').split('.')
  if (parts.length !== 3) return null
  const [sessionId, expStr, sig] = parts
  const expected = crypto.createHmac('sha256', QR_HMAC_SECRET).update(`${sessionId}.${expStr}`).digest('hex')
  if (sig !== expected) return null
  const exp = Number(expStr)
  if (!Number.isFinite(exp) || exp < now() / 1000) return null
  return { sessionId, expiresAtSec: exp }
}
function sanitize(str) { return String(str || '').replace(/[<>"'`\\]/g, '').trim().slice(0, 200) }
function startEpoch(s) { return Math.floor(new Date(`${s.date || '1970-01-01'}T${s.time || '18:00'}:00+07:00`).getTime() - WIB_MS) }
function signToken(orgId) { return jwt.sign({ id: orgId }, JWT_SECRET, { expiresIn: '7d' }) }

function authRequired(req, res, next) {
  const token = req.cookies?.token || (req.headers.authorization || '').split(' ')[1]
  if (!token) return res.status(401).json({ error: 'Unauthorized' })
  try {
    const payload = jwt.verify(token, JWT_SECRET)
    req.orgId = payload.id
    next()
  } catch { res.status(401).json({ error: 'Invalid token' }) }
}

app.post('/api/organizer/login', (req, res) => {
  const { name, pin } = req.body || {}
  if (!name || !pin) return res.status(400).json({ error: 'name_and_pin_required' })
  const org = db.prepare('SELECT * FROM organizer WHERE name = ?').get(String(name))
  if (org) {
    const ok = crypto.timingSafeEqual(Buffer.from(hashPin(pin)), Buffer.from(org.pin_hash))
    if (!ok) return res.status(401).json({ error: 'PIN salah' })
    const token = signToken(org.id)
    res.cookie('token', token, { httpOnly: true, secure: false, sameSite: 'lax' })
    return res.json({ name: org.name })
  }
  const orgId = uid()
  db.prepare('INSERT INTO organizer (id, name, pin_hash) VALUES (?, ?, ?)').run(orgId, String(name).slice(0, 60), hashPin(pin))
  const token = signToken(orgId)
  res.cookie('token', token, { httpOnly: true, secure: false, sameSite: 'lax' })
  res.json({ name: String(name).slice(0, 60) })
})

app.get('/api/organizer/me', authRequired, (req, res) => res.json({ id: req.orgId }))

app.get('/api/sessions', authRequired, (req, res) => {
  const sessions = db.prepare('SELECT * FROM session ORDER BY created_at DESC LIMIT 50').all()
  res.json(sessions)
})

app.post('/api/sessions', authRequired, (req, res) => {
  const b = req.body || {}
  const totalPortions = Math.max(1, Math.floor(Number(b.totalPortions) || 1))
  const qrQuota = Math.max(0, Math.floor(Number(b.qrQuota) || 0))
  const session = {
    id: uid(), organizer_id: req.orgId,
    title: sanitize(b.title), food: sanitize(b.food), address: sanitize(b.address),
    lat: Number(b.lat), lng: Number(b.lng), date: sanitize(b.date), time: sanitize(b.time) || '18:00',
    status: 'SCHEDULED', totalPortions, qrQuota, walkinQuota: Math.max(0, Math.floor(Number(b.walkinQuota) || totalPortions - qrQuota)),
    qr_claimed: 0, qr_redeemed: 0, walkin_served: 0, created_at: now(),
  }
  db.prepare('INSERT INTO session (id, organizer_id, title, food, address, lat, lng, date, time, status, total_portions, qr_quota, walkin_quota, qr_claimed, qr_redeemed, walkin_served, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(session.id, session.organizer_id, session.title, session.food, session.address, session.lat, session.lng, session.date, session.time, session.status, session.totalPortions, session.qrQuota, session.walkinQuota, session.qr_claimed, session.qr_redeemed, session.walkin_served, session.created_at)
  res.status(201).json({ id: session.id })
})

app.patch('/api/sessions/:id/status', authRequired, (req, res) => {
  db.prepare('UPDATE session SET status = ? WHERE id = ?').run(req.body.status, req.params.id)
  res.json(db.prepare('SELECT * FROM session WHERE id = ?').get(req.params.id))
})

app.post('/api/claim', (req, res) => {
  const { sessionId } = req.body || {}
  if (!sessionId) return res.status(400).json({ error: 'session_id_required' })
  const deviceHash = String(req.headers['x-device-token'] || crypto.createHash('sha256').update('anon:' + req.ip).digest('hex'))
  const rateKey = `${req.ip}:${deviceHash}`
  const lastRow = db.prepare('SELECT created_at FROM claim_rate WHERE rate_key = ? LIMIT 1').get(rateKey)
  if (lastRow && lastRow.created_at > now() - 60 * 1000) return res.status(429).json({ error: 'rate_limited' })
  db.prepare('INSERT INTO claim_rate (rate_key, created_at) VALUES (?, ?) ON CONFLICT(rate_key) DO UPDATE SET created_at = excluded.created_at').run(rateKey, now())

  const upd = db.prepare(`UPDATE session SET qr_claimed = qr_claimed + 1 WHERE id = ? AND status IN ('LIVE','CONFIRMED') AND qr_claimed < qr_quota`).run(sessionId)
  if (upd.changes === 0) {
    const dup = db.prepare('SELECT 1 FROM session_device WHERE session_id = ? AND device_hash = ? LIMIT 1').get(sessionId, deviceHash)
    const status = db.prepare('SELECT status FROM session WHERE id = ?').get(sessionId)
    if (status && (status.status === 'LIVE' || status.status === 'CONFIRMED') && !dup) return res.status(409).json({ error: 'device_already_claimed' })
    return res.status(409).json({ error: 'no_stock' })
  }
  const session = db.prepare('SELECT * FROM session WHERE id = ?').get(sessionId)
  const expiresAtSec = Math.floor(now() / 1000) + 86400
  const payload = signPayload(sessionId, expiresAtSec)
  const ticketId = uid()
  db.prepare('INSERT INTO ticket (id, session_id, code, redeemed, redeemed_at, expires_at) VALUES (?,?,?,?,?,?)')
    .run(ticketId, sessionId, payload, 0, null, expiresAtSec)
  db.prepare('INSERT INTO session_device (session_id, device_hash, created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING').run(sessionId, deviceHash, now())
  return res.json({ ok: true, ticket: { id: ticketId, code: payload, payload, expiresAt: expiresAtSec, sessionId } })
})

app.post('/api/redeem', (req, res) => {
  const { code } = req.body || {}
  const parsed = verifyPayload(code)
  if (!parsed) return res.status(404).json({ error: 'invalid_ticket' })
  const ticket = db.prepare('SELECT * FROM ticket WHERE session_id = ? AND redeemed = 0 ORDER BY created_at DESC LIMIT 1').get(parsed.sessionId)
  if (!ticket) return res.status(404).json({ error: 'not_found' })
  db.prepare('UPDATE ticket SET redeemed = 1, redeemed_at = ? WHERE id = ?').run(now(), ticket.id)
  db.prepare('UPDATE session SET qr_redeemed = qr_redeemed + 1 WHERE id = ?').run(ticket.session_id)
  res.json({ ok: true, ticket: { id: ticket.id, sessionId: ticket.session_id, redeemed: 1, redeemedAt: ticket.redeemed_at } })
})

app.post('/api/walkin', (req, res) => {
  const { sessionId } = req.body || {}
  if (!sessionId) return res.status(400).json({ error: 'session_id_required' })
  db.prepare('UPDATE session SET walkin_served = walkin_served + 1 WHERE id = ?').run(sessionId)
  res.json(db.prepare('SELECT * FROM session WHERE id = ?').get(sessionId))
})

app.post('/api/walkin/undo', (req, res) => {
  const { sessionId } = req.body || {}
  if (!sessionId) return res.status(400).json({ error: 'session_id_required' })
  db.prepare('UPDATE session SET walkin_served = MAX(0, walkin_served - 1) WHERE id = ?').run(sessionId)
  res.json(db.prepare('SELECT * FROM session WHERE id = ?').get(sessionId))
})

app.get('/api/health', (req, res) => res.json({ ok: true }))

// D-1 confirmation gate + no-show auto-release cron
const startCron = setInterval(() => {
  const sessions = db.prepare('SELECT * FROM session').all()
  for (const s of sessions) {
    const start = startEpoch(s)
    const isOpen = s.status === 'LIVE' || s.status === 'CONFIRMED'
    const cutoffMs = start + (NO_SHOW_CUTOFF_MIN * 60 * 1000) - WIB_MS
    const unredeemed = db.prepare('SELECT * FROM ticket WHERE session_id = ? AND redeemed = 0').all(s.id)
    for (const t of unredeemed) {
      const expiredSec = Math.floor(cutoffMs / 1000)
      if (t.expires_at <= expiredSec || Date.now() > expiredSec * 1000) {
        db.prepare('UPDATE ticket SET redeemed = -1, redeemed_at = NULL, expires_at = ? WHERE id = ?').run(expiredSec, t.id)
        db.prepare('UPDATE session SET qr_claimed = MAX(0, qr_claimed - 1), walkin_quota = walkin_quota + 1 WHERE id = ?').run(s.id)
      }
    }
  }
}, 60 * 1000)
if (process.env.NODE_ENV !== 'production') setInterval(() => {}, 1e9) // keep ref

app.listen(PORT, () => console.log(`Sebungkus API listening on :${PORT}`))
