// Skrip uji murni untuk seleksi sesi terbuka.
// Jalankan dengan: node scripts/test-sessions.js

import assert from 'node:assert/strict'
import { selectOpenSessions, isSessionOpen, sessionEndMs } from '../src/lib/sessionWindow.js'

const nowSec = 1700000000
const nowMs = nowSec * 1000

const cases = [
  {
    name: '1. Sesi live di masa depan (endsAt > now)',
    session: { id: '1', status: 'live', endsAt: nowSec + 3600 },
    expectedOpen: true,
  },
  {
    name: '2. Sesi closed di masa depan',
    session: { id: '2', status: 'closed', endsAt: nowSec + 3600 },
    expectedOpen: false,
  },
  {
    name: '3. Sesi live tapi endsAt sudah lewat',
    session: { id: '3', status: 'live', endsAt: nowSec - 1 },
    expectedOpen: false,
  },
  {
    name: '4. Sesi scheduled di masa depan',
    session: { id: '4', status: 'scheduled', endsAt: nowSec + 7200 },
    expectedOpen: true,
  },
  {
    name: '5. Sesi endsAt tepat sama dengan now',
    session: { id: '5', status: 'live', endsAt: nowSec },
    expectedOpen: false,
  },
  {
    name: '6. Fallback sesi tanpa endsAt (date+time + 3h)',
    // 2026-01-01 10:00 WIB (UTC+7) = 2026-01-01 03:00 UTC = 1767236400
    // + 3 jam (10800s) = 1767247200
    session: { id: '6', status: 'live', date: '2026-01-01', time: '10:00' },
    expectedOpenAt: 1767247199 * 1000,
    expectedClosedAt: 1767247200 * 1000,
  },
]

console.log('=== UJI MURNI SESSION WINDOW ===')

for (const c of cases) {
  if ('expectedOpen' in c) {
    const actual = isSessionOpen(c.session, nowMs)
    assert.equal(actual, c.expectedOpen, `${c.name} gagal (didapat ${actual})`)
    console.log(`[PASS] ${c.name}`)
  } else {
    assert.equal(isSessionOpen(c.session, c.expectedOpenAt), true, `${c.name} - at open failed`)
    assert.equal(isSessionOpen(c.session, c.expectedClosedAt), false, `${c.name} - at close failed`)
    console.log(`[PASS] ${c.name}`)
  }
}

const list = cases.filter((c) => c.session).map((c) => c.session)
const selected = selectOpenSessions(list, nowMs)
const selectedIds = selected.map((s) => s.id)
assert.deepEqual(selectedIds, ['1', '4', '6'], 'selectOpenSessions filter tidak sesuai')
console.log(`[PASS] selectOpenSessions menyaring ${selectedIds.length} dari ${list.length} sesi`)

console.log('SEMUA UJI MURNI LULUS')
