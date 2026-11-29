import 'dotenv/config'
import crypto from 'crypto'
import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
import { initDb } from './db.js'
const db = new DatabaseSync(process.env.DATABASE_URL || path.join(process.cwd(), 'dev.db'))
initDb(db)
const uid = () => crypto.randomUUID()
const hashPin = (p) => crypto.createHash('sha256').update(String(p)).digest('hex')
const now = Date.now()
const day = (d) => new Date(now + d * 86400000).toISOString().slice(0, 10)

db.exec('DELETE FROM ticket; DELETE FROM session_device; DELETE FROM claim_rate; DELETE FROM session; DELETE FROM organizer;')
const orgId = uid()
db.prepare('INSERT INTO organizer (id,name,pin_hash) VALUES (?,?,?)').run(orgId, 'DKM Al-Falah', hashPin('1234'))

const spots = [
  ['Masjid Raya Al-Falah', 'Jl. Cibadak No.45, Cibeunying Kidul, Bandung', -6.9175, 107.6191],
  ['Masjid Al-Lathif', 'Jl. Cihampelas No.12, Astana Anyar, Bandung', -6.8956, 107.6043],
  ['Dapur Komunitas Pasir Kaliki', 'Jl. Raya Pasir Kaliki, Sukajadi, Bandung', -6.9083, 107.5985],
]
const rows = [
  [spots[0], 'Jumat Berkah Ibadah Subuh', 'Nasi padang, ayam goreng, lalapan', 0, '05:30', 'LIVE', 60, 35, 25, 33, 19, 16],
  [spots[1], 'Jamah Subuh Keluarga', 'Nasi uduk, sayur lodeh, tempe orek', 1, '07:00', 'CONFIRMED', 40, 20, 20, 0, 0, 0],
  [spots[2], 'Community Jamah Keluarga', 'Soto ayam, keripik, es teh manis', 3, '11:00', 'AWAITING_D1', 40, 15, 25, 9, 2, 1],
  [spots[0], 'Jumat Berkah Al-Falah (Kemarin)', 'Nasi goreng spesial, ayam, kerupuk', -1, '05:30', 'CLOSED', 60, 35, 25, 34, 21, 12],
]
for (const [spot, title, food, d, time, status, total, qr, walkin, qc, qred, ws] of rows) {
  db.prepare('INSERT INTO session (id,organizer_id,title,food,address,lat,lng,date,time,status,total_portions,qr_quota,walkin_quota,qr_claimed,qr_redeemed,walkin_served,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(uid(), orgId, title, food, spot[1], spot[2], spot[3], day(d), time, status, total, qr, walkin, qc, qred, ws, now)
}
console.log('Seed selesai: organizer demo "DKM Al-Falah", PIN 1234, 4 sesi.')
