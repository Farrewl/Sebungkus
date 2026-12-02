import { useState, useCallback, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, ScanLine, Plus } from 'lucide-react'
import {
  useStore,
  undoWalkIn,
  sessionStats,
  createSession,
  setSessionStatus,
  claimWalkIn,
  extendSession,
  closeSessionNow,
  organizerSignIn,
  organizerSignUp,
  organizerSignInWithGoogle,
  releaseNoShow,
  logoutOrganizer,
  recapSession,
  sessionEnded,
  nowServer,
  fmtWIB,
} from '../store'
import { RollNumber } from './RollNumber'
import EmptyPlateIllustration from './vectors/EmptyPlateIllustration'
import Turnstile, { TURNSTILE_KEY } from './Turnstile'

const NEXT_STATUS = { scheduled: 'confirmed_h1', confirmed_h1: 'live', live: 'closed' }
const NEXT_LABEL = { scheduled: 'Konfirmasi H-1', confirmed_h1: 'Mulai Live', live: 'Tutup Sesi' }
const STATUS_STYLE = {
  scheduled: 'bg-stone/10 text-stone border-stone/20',
  confirmed_h1: 'bg-kunyit/10 text-kunyit border-kunyit/25',
  live: 'bg-pandan/10 text-pandan border-pandan/25',
  closed: 'bg-stone/10 text-stone border-stone/20',
}
const STATUS_TEXT = { scheduled: 'Terjadwal', confirmed_h1: 'Dikonfirmasi H-1', live: 'Live', closed: 'Selesai' }

// Ubah epoch (detik) ke string datetime-local zona WIB (+07:00), bukan jam perangkat.
function toWibInput(ts) {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(ts))
  const g = (t) => p.find((x) => x.type === t)?.value || ''
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`
}
function startTs(date, time) { return new Date(`${date}T${time}:00+07:00`).getTime() }

function exportRecap(recap, format) {
  const s = recap.session
  let data, type, name
  if (format === 'json') {
    data = JSON.stringify(recap, null, 2)
    type = 'application/json'
    name = `rekap-${s.id}.json`
  } else {
    const rows = [
      ['Sesi', 'Lokasi', 'Tanggal', 'Jam', 'Total Porsi', 'QR Dipesan', 'QR Ditukar', 'Walk-in', 'Tidak Diambil'],
      [s.title, s.address, s.date, s.time, recap.totalPortions, recap.qrClaimed, recap.qrRedeemed, recap.walkinServed, recap.unclaimed],
    ]
    data = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    type = 'text/csv'
    name = `rekap-${s.id}.csv`
  }
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

function AuthForm() {
  const [mode, setMode] = useState('in')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [captchaToken, setCaptchaToken] = useState(null)

  const onToken = useCallback((token) => setCaptchaToken(token), [])

  const submit = async (e) => {
    e.preventDefault()
    setErr(null)
    setBusy(true)
    const res = mode === 'in'
      ? await organizerSignIn(email.trim(), password, captchaToken)
      : await organizerSignUp(email.trim(), password, name.trim(), captchaToken)
    setBusy(false)
    if (!res.ok) setErr(res.message)
    else if (res.message) setErr(res.message)
  }

  const googleLogin = async () => {
    setErr(null)
    setBusy(true)
    const res = await organizerSignInWithGoogle()
    setBusy(false)
    if (!res.ok) setErr(res.message || 'Gagal masuk dengan Google. Periksa koneksi lalu coba lagi.')
  }

  return (
    <form onSubmit={submit} className="px-5 py-6">
      <p className="text-sm text-ink/70 mb-4 leading-relaxed">
        Masuk untuk membuat jadwal, memindai kupon, dan menutup sesi pembagian.
      </p>
      <div className="flex gap-1 bg-alabaster border border-border rounded-xl p-1 mb-4">
        {[['in', 'Masuk'], ['up', 'Daftar']].map(([k, label]) => (
          <button type="button" key={k} onClick={() => { setMode(k); setErr(null) }}
            className={`flex-1 min-h-[38px] rounded-lg text-xs font-bold transition ${mode === k ? 'bg-card text-ink shadow-sm border border-border' : 'text-stone'}`}>
            {label}
          </button>
        ))}
      </div>
      <button type="button" onClick={googleLogin} disabled={busy}
        className="w-full min-h-[48px] rounded-xl border border-border bg-card text-sm font-bold text-ink flex items-center justify-center gap-2 active:scale-[0.97] disabled:opacity-60">
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
        Lanjutkan dengan Google
      </button>

      <div className="flex items-center gap-2 my-4">
        <span className="h-px flex-1 bg-border" />
        <span className="text-[10px] font-bold text-stone uppercase tracking-wider">atau email</span>
        <span className="h-px flex-1 bg-border" />
      </div>

      {mode === 'up' && (
        <>
          <label className="block text-xs font-bold text-stone mb-1.5">Nama komunitas / masjid</label>
          <input value={name} onChange={(e) => setName(e.target.value)} required
            placeholder="Contoh: DKM Al-Falah"
            className="w-full min-h-[48px] rounded-xl border border-border bg-card px-4 text-sm mb-3 outline-none focus:border-kunyit" />
        </>
      )}
      <label className="block text-xs font-bold text-stone mb-1.5">Email</label>
      <input value={email} onChange={(e) => setEmail(e.target.value)} required type="email"
        placeholder="panitia@contoh.org"
        className="w-full min-h-[48px] rounded-xl border border-border bg-card px-4 text-sm mb-3 outline-none focus:border-kunyit" />
      <label className="block text-xs font-bold text-stone mb-1.5">Password</label>
      <input value={password} onChange={(e) => setPassword(e.target.value)} required type="password" minLength={6}
        placeholder="Minimal 6 karakter"
        className="w-full min-h-[48px] rounded-xl border border-border bg-card px-4 text-sm mb-3 outline-none focus:border-kunyit" />
      <Turnstile onToken={onToken} />
      {err && <p className="text-xs text-kunyit mb-3">{err}</p>}
      <button disabled={busy || (Boolean(TURNSTILE_KEY) && !captchaToken)}
        className="w-full min-h-[48px] rounded-xl bg-kunyit text-white font-bold active:scale-[0.97] disabled:opacity-60">
        {busy ? 'Memproses...' : mode === 'in' ? 'Masuk' : 'Daftar Penyelenggara'}
      </button>
    </form>
  )
}

function CreateForm({ onDone }) {
  const today = new Date().toISOString().slice(0, 10)
  const [form, setForm] = useState({
    title: '',
    food: '',
    venue: '',
    address: '',
    lat: -6.9175,
    lng: 107.6191,
    date: today,
    time: '06:00',
    totalPortions: 40,
    qrQuota: 24,
  })
  const [endsAt, setEndsAt] = useState(() => toWibInput(startTs(today, '06:00') + 2 * 3600 * 1000))
  const [gettingLoc, setGettingLoc] = useState(false)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [endsAtTouched, setEndsAtTouched] = useState(false)

  const set = (k) => (e) => {
    const v = e.target.value
    setForm((f) => ({ ...f, [k]: v }))
    if ((k === 'date' || k === 'time') && !endsAtTouched) {
      const nextDate = k === 'date' ? v : form.date
      const nextTime = k === 'time' ? v : form.time
      setEndsAt(toWibInput(startTs(nextDate, nextTime) + 2 * 3600 * 1000))
    }
  }

  const start = startTs(form.date, form.time)
  const end = endsAt ? new Date(`${endsAt}:00+07:00`).getTime() : NaN
  const durationMs = end - start
  const timeError = !Number.isFinite(end)
    ? 'Waktu selesai wajib diisi.'
    : end <= start
      ? 'Waktu selesai harus setelah waktu mulai.'
      : end > start + 12 * 3600 * 1000
        ? 'Durasi sesi maksimal 12 jam dari waktu mulai.'
        : null
  const durationHours = durationMs > 0 ? Math.round((durationMs / 3600000) * 10) / 10 : 0
  const hm = (v) => (v || '').slice(11, 16)

  const getGps = () => {
    if (!navigator.geolocation) return setErr('GPS tidak didukung')
    setGettingLoc(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude
        const lng = pos.coords.longitude
        setForm((f) => ({ ...f, lat, lng }))
        setGettingLoc(false)
        setErr(null)
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=id`)
          if (res.ok) {
            const data = await res.json()
            if (data && data.display_name) setForm((f) => ({ ...f, address: data.display_name }))
          }
        } catch {}
      },
      (e) => { setErr('Gagal ambil GPS: ' + e.message); setGettingLoc(false) },
      { enableHighAccuracy: true }
    )
  }

  const submit = async (e) => {
    e.preventDefault()
    const total = Math.floor(Number(form.totalPortions))
    const qr = Math.floor(Number(form.qrQuota))
    if (!form.title.trim() || !form.food.trim() || !form.venue.trim() || !form.address.trim()) {
      return setErr('Judul, menu, nama tempat, dan alamat wajib diisi.')
    }
    if (!Number.isFinite(total) || total < 1) return setErr('Total porsi minimal 1.')
    if (!Number.isFinite(qr) || qr < 0) return setErr('Kuota QR tidak boleh negatif.')
    if (qr > total) return setErr('Kuota QR tidak boleh melebihi total porsi.')
    if (timeError) return setErr(timeError)
    setErr(null)
    setBusy(true)
    const res = await createSession({ ...form, endsAt })
    setBusy(false)
    if (!res.ok) return setErr(res.message)
    onDone()
  }

  return (
    <form onSubmit={submit} className="bg-alabaster border border-border rounded-2xl p-4 mb-4">
      <h4 className="text-sm font-extrabold text-ink mb-3">Jadwal pembagian baru</h4>
      <input value={form.title} onChange={set('title')} placeholder="Judul, mis. Jumat Berkah"
        className="w-full min-h-[46px] rounded-xl border border-border bg-card px-3 text-sm mb-2 outline-none focus:border-kunyit" />
      <input value={form.food} onChange={set('food')} placeholder="Menu, mis. Nasi padang · ayam goreng"
        className="w-full min-h-[46px] rounded-xl border border-border bg-card px-3 text-sm mb-2 outline-none focus:border-kunyit" />
      <input value={form.venue} onChange={set('venue')} placeholder="Nama Tempat/Masjid, mis. Masjid Al-Falah"
        className="w-full min-h-[46px] rounded-xl border border-border bg-card px-3 text-sm mb-2 outline-none focus:border-kunyit" />
      <input value={form.address} onChange={set('address')} placeholder="Alamat lengkap, mis. Jl. Cibadak No. 45"
        className="w-full min-h-[46px] rounded-xl border border-border bg-card px-3 text-sm mb-2 outline-none focus:border-kunyit" />

      <div className="flex items-center gap-2 mb-3">
        <button type="button" onClick={getGps} disabled={gettingLoc}
          className="flex-1 min-h-[40px] rounded-xl bg-card border border-border text-xs font-bold text-ink active:scale-95">
          {gettingLoc ? 'Mengambil GPS...' : 'Gunakan Koordinat GPS Saya'}
        </button>
        <span className="text-[10px] text-stone font-mono">{Number(form.lat).toFixed(4)}, {Number(form.lng).toFixed(4)}</span>
      </div>
      <p className="text-[10px] text-stone/80 -mt-1 mb-3">GPS mengisi koordinat dan otomatis isi alamat via reverse geocode.</p>

      <div className="grid grid-cols-2 gap-2 mb-2">
        <label className="text-xs text-stone">
          Tanggal
          <input type="date" value={form.date} onChange={set('date')}
            className="mt-1 w-full min-h-[46px] rounded-xl border border-border bg-card px-3 text-sm text-ink outline-none focus:border-kunyit" />
        </label>
        <label className="text-xs text-stone">
          Mulai (WIB)
          <input type="time" value={form.time} onChange={set('time')}
            className="mt-1 w-full min-h-[46px] rounded-xl border border-border bg-card px-3 text-sm text-ink outline-none focus:border-kunyit" />
        </label>
      </div>

      <label className="block text-xs text-stone mb-1">
        Waktu selesai (WIB)
        <input
          type="datetime-local"
          value={endsAt}
          onChange={(e) => { setEndsAtTouched(true); setEndsAt(e.target.value) }}
          aria-describedby="ends-at-help"
          aria-invalid={Boolean(timeError)}
          className={`mt-1 w-full min-h-[46px] rounded-xl border bg-card px-3 text-sm text-ink outline-none ${timeError ? 'border-kunyit' : 'border-border focus:border-kunyit'}`}
        />
      </label>
      <p id="ends-at-help" className="text-[11px] text-stone mb-1 leading-relaxed">
        Setelah waktu ini, semua kupon otomatis hangus, termasuk yang sudah di-scan.
      </p>
      {timeError ? (
        <p className="text-[11px] text-kunyit font-bold mb-2">{timeError}</p>
      ) : (
        <p className="text-[11px] text-pandan font-bold mb-2">
          Sesi berjalan {form.time} sampai {hm(endsAt)} WIB ({durationHours} jam)
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 mb-2">
        <label className="text-xs text-stone">
          Total porsi
          <input type="number" min="1" value={form.totalPortions} onChange={set('totalPortions')}
            className="mt-1 w-full min-h-[46px] rounded-xl border border-border bg-card px-3 text-sm text-ink outline-none focus:border-kunyit" />
        </label>
        <label className="text-xs text-stone">
          Kuota QR
          <input type="number" min="0" value={form.qrQuota} onChange={set('qrQuota')}
            className="mt-1 w-full min-h-[46px] rounded-xl border border-border bg-card px-3 text-sm text-ink outline-none focus:border-kunyit" />
        </label>
      </div>
      <p className="text-[11px] text-stone mb-2">
        Kuota walk-in otomatis: {Math.max(0, Number(form.totalPortions) - Number(form.qrQuota))} porsi
      </p>
      {err && <p className="text-xs text-kunyit mb-2">{err}</p>}
      <button disabled={busy || Boolean(timeError)}
        className="w-full min-h-[48px] rounded-xl bg-kunyit text-white font-bold active:scale-[0.97] disabled:opacity-60">
        {busy ? 'Menyimpan...' : 'Simpan Jadwal'}
      </button>
    </form>
  )
}

function RecapCard({ session }) {
  const recap = recapSession(session.id)
  return (
    <motion.div layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
      className="bg-card border border-border rounded-2xl p-4 mb-3">
      <h4 className="text-sm font-extrabold text-ink">{session.title}</h4>
      <p className="text-xs text-stone mb-1">{session.date} · {session.time} · {session.address}</p>
      <p className="text-[11px] text-stone mb-3">
        {session.closedReason === 'auto_timeout'
          ? `Ditutup otomatis pukul ${fmtWIB(session.closedAt || session.endsAt)} WIB`
          : session.closedAt
            ? `Ditutup pukul ${fmtWIB(session.closedAt)} WIB`
            : 'Sesi selesai'}
      </p>
      <div className="grid grid-cols-2 gap-2 mb-3">
        {[
          ['Total porsi', recap.totalPortions],
          ['QR ditukar', recap.qrRedeemed],
          ['Kupon hangus', recap.voided],
          ['Walk-in', recap.walkinServed],
        ].map(([label, val]) => (
          <div key={label} className="bg-alabaster border border-border rounded-xl px-3 py-2">
            <div className="text-[11px] text-stone">{label}</div>
            <div className="text-lg font-extrabold text-ink tabular-nums">{val}</div>
          </div>
        ))}
      </div>
      <div className="flex gap-2 mb-2">
        <button onClick={() => exportRecap(recap, 'csv')}
          className="flex-1 min-h-[44px] rounded-xl border border-border text-xs font-bold text-ink active:scale-95">
          Ekspor CSV
        </button>
        <button onClick={() => exportRecap(recap, 'json')}
          className="flex-1 min-h-[44px] rounded-xl border border-border text-xs font-bold text-ink active:scale-95">
          Ekspor JSON
        </button>
      </div>
      <button
        onClick={() => {
          const txt = `Rekap Sesi Sebungkus: ${session.title}
` +
            `Lokasi: ${session.address}
` +
            `Porsi terlayani: ${recap.served}/${recap.totalPortions} (${recap.qrRedeemed} QR + ${recap.walkinServed} Walk-in)
` +
            `Sisa tidak diambil: ${recap.unclaimed}`
          window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank')
        }}
        className="w-full min-h-[44px] rounded-xl bg-pandan/10 border border-pandan/30 text-pandan text-xs font-bold active:scale-95 flex items-center justify-center gap-1"
      >
        Bagikan Laporan WhatsApp
      </button>
    </motion.div>
  )
}

function Countdown({ endsAt }) {
  const [left, setLeft] = useState(() => (endsAt ? Math.max(0, endsAt - nowServer()) : 0))
  const [announce, setAnnounce] = useState('')

  useEffect(() => {
    if (!endsAt) return
    const tick = () => setLeft(Math.max(0, endsAt - nowServer()))
    tick()
    const id = setInterval(tick, 1000)
    const onVis = () => { if (!document.hidden) tick() }
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis) }
  }, [endsAt])

  const mins = Math.floor(left / 60)
  const hrs = Math.floor(mins / 60)
  const remMins = mins % 60
  const secs = Math.floor(left % 60)
  const low = left > 0 && left <= 900 // < 15 menit

  // Umumkan hanya pada ambang penting, bukan tiap detik.
  useEffect(() => {
    if (left <= 0) setAnnounce('Waktu sesi habis')
    else if (mins === 15) setAnnounce('Sisa waktu sesi 15 menit')
    else if (mins === 5) setAnnounce('Sisa waktu sesi 5 menit')
    else if (mins === 1) setAnnounce('Sisa waktu sesi 1 menit')
  }, [mins, left])

  if (!endsAt) return null
  const label = hrs > 0 ? `${hrs}j ${remMins}m lagi` : mins > 0 ? `${mins}m ${secs}d lagi` : left > 0 ? `${secs} detik lagi` : 'Waktu habis'

  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-bold tabular-nums ${low ? 'bg-ochre/15 text-ochre border border-ochre/30 animate-pulse' : 'bg-stone/10 text-stone'}`}>
      {label}
      <span aria-live="polite" className="sr-only">{announce}</span>
    </span>
  )
}

function Dashboard({ onScan, initialTab, initialCreate }) {
  const { sessions, organizer } = useStore()
  const [tab, setTab] = useState(initialTab || 'jadwal')
  const [creating, setCreating] = useState(Boolean(initialCreate))
  const [busyKey, setBusyKey] = useState('')
  const [err, setErr] = useState(null)
  const [confirmCloseId, setConfirmCloseId] = useState(null)
  const [bannerDismissed, setBannerDismissed] = useState(false)

  const mine = organizer.id ? sessions.filter((s) => s.organizerId === organizer.id) : []
  const running = mine.filter((s) => !sessionEnded(s))
  const finished = mine.filter((s) => sessionEnded(s))
  const autoClosed = mine.find((s) => s.status === 'closed' && s.closedReason === 'auto_timeout' && s.closedAt && nowServer() - s.closedAt < 1800 && !bannerDismissed)

  const run = async (key, fn) => {
    if (busyKey) return
    setBusyKey(key)
    setErr(null)
    const res = await fn()
    setBusyKey('')
    if (res && !res.ok) setErr(res.message || 'Terjadi kesalahan.')
  }

  return (
    <div className="px-5 pb-8">
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="text-xs text-stone">Masuk sebagai</div>
          <div className="text-sm font-extrabold text-ink">{organizer.name}</div>
        </div>
        <button onClick={logoutOrganizer} className="text-xs font-bold text-stone underline underline-offset-2">
          Keluar
        </button>
      </div>

      {autoClosed && (
        <div className="mb-4 bg-ochre/10 border border-ochre/30 rounded-2xl p-4 flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-ochre">Sesi Ditutup Otomatis</div>
            <p className="text-xs text-ink/80 mt-0.5 leading-relaxed">
              Sesi &quot;{autoClosed.title}&quot; berakhir pukul {fmtWIB(autoClosed.closedAt || autoClosed.endsAt)} WIB dan semua kupon aktif ditandai hangus.
            </p>
            <button
              onClick={() => setTab('rekap')}
              className="mt-2 text-xs font-bold text-ink underline underline-offset-2"
            >
              Lihat Rekap Sesi
            </button>
          </div>
          <button
            onClick={() => setBannerDismissed(true)}
            aria-label="Tutup pemberitahuan"
            className="text-stone hover:text-ink text-xs font-bold p-1"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {err && (
        <div className="mb-3 bg-kunyit/10 border border-kunyit/25 text-kunyit rounded-xl p-3 text-xs font-bold">
          {err}
        </div>
      )}

      <div className="flex gap-1 bg-alabaster border border-border rounded-xl p-1 mb-4">
        {[
          ['jadwal', 'Jadwal'],
          ['scan', 'Scan QR'],
          ['rekap', 'Rekap'],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex-1 min-h-[40px] rounded-lg text-xs font-bold transition ${
              tab === key ? 'bg-card text-ink shadow-sm border border-border' : 'text-stone'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'jadwal' && (
        <>
          <button
            onClick={() => setCreating(!creating)}
            className="w-full min-h-[46px] rounded-xl border border-dashed border-kunyit/50 text-kunyit text-sm font-bold mb-3 active:scale-[0.98]"
          >
            {creating ? 'Batal' : (
              <span className="flex items-center justify-center gap-1">
                <Plus size={16} /> Buat Jadwal Bagi-Bagi
              </span>
            )}
          </button>
          {creating && <CreateForm onDone={() => setCreating(false)} />}

          {mine.length === 0 && !creating && (
            <div className="text-center bg-alabaster border border-border rounded-2xl px-5 py-8 mb-3">
              <EmptyPlateIllustration className="w-32 mx-auto mb-2" />
              <p className="text-sm font-extrabold text-ink">Belum ada jadwal yang kamu buat</p>
              <p className="text-xs text-stone mt-1 mb-4 leading-relaxed">
                Mulai jadwal pembagian pertama. Warga akan melihatnya di peta setelah kamu buka sesi.
              </p>
              <button
                onClick={() => setCreating(true)}
                className="min-h-[46px] px-4 rounded-xl bg-kunyit text-white text-xs font-bold active:scale-95"
              >
                Buat Jadwal Pertama
              </button>
            </div>
          )}

          {running.length > 0 && <h3 className="text-xs font-bold text-stone uppercase tracking-wider mb-2">Berjalan</h3>}
          {running.map((s) => {
            const { remaining, pctTotal } = sessionStats(s)
            const isBusy = busyKey === s.id
            const isClosing = confirmCloseId === s.id
            const activeTicketsEst = Math.max(0, s.qrClaimed - s.qrRedeemed)

            return (
              <div key={s.id} className="bg-card border border-border rounded-2xl p-4 mb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-extrabold text-ink leading-snug">{s.title}</h4>
                    <p className="text-xs text-stone">{s.date} · {s.time} - {fmtWIB(s.endsAt)} WIB</p>
                    <p className="text-xs text-stone">{s.venue}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded border ${STATUS_STYLE[s.status]}`}>
                      {STATUS_TEXT[s.status]}
                    </span>
                    <Countdown endsAt={s.endsAt} />
                  </div>
                </div>

                <div className="flex items-end gap-2 mt-3 mb-3">
                  <span className={`text-2xl font-extrabold ${pctTotal <= 20 ? 'text-ochre' : 'text-pandan'}`}>
                    <RollNumber value={remaining} />
                  </span>
                  <span className="text-xs text-stone mb-0.5">dari {s.totalPortions} porsi</span>
                </div>

                {/* Aksi utama */}
                <div className="flex flex-wrap gap-2 mb-2">
                  {(s.status === 'live' || s.status === 'confirmed_h1') && (
                    <>
                      <div className="flex-1 flex gap-1 min-w-[140px]">
                        <button
                          onClick={() => run(s.id, () => claimWalkIn(s.id))}
                          disabled={isBusy || remaining <= 0}
                          className="flex-1 min-h-[44px] rounded-xl bg-pandan text-white text-xs font-bold active:scale-95 disabled:bg-stone/30"
                        >
                          +1 Walk-in
                        </button>
                        <button
                          onClick={() => run(s.id, () => undoWalkIn(s.id))}
                          disabled={isBusy}
                          title="Batal 1 Walk-in"
                          className="min-h-[44px] px-2.5 rounded-xl border border-stone/30 text-stone text-xs font-bold active:scale-95 disabled:opacity-50"
                        >
                          -1
                        </button>
                      </div>
                      <button
                        onClick={onScan}
                        disabled={isBusy}
                        className="flex-1 min-h-[44px] rounded-xl border border-pandan text-pandan text-xs font-bold active:scale-95 disabled:opacity-50"
                      >
                        Scan QR
                      </button>
                      <button
                        onClick={() => run(s.id, () => releaseNoShow(s.id))}
                        disabled={isBusy}
                        title="Rilis kupon tidak diambil ke kuota walk-in"
                        className="min-h-[44px] px-3 rounded-xl border border-ochre/40 text-ochre text-[11px] font-bold active:scale-95 disabled:opacity-50"
                      >
                        Rilis
                      </button>
                    </>
                  )}
                  {NEXT_STATUS[s.status] && (
                    <button
                      onClick={() => run(s.id, () => setSessionStatus(s.id, NEXT_STATUS[s.status]))}
                      disabled={isBusy}
                      className="min-h-[44px] px-4 rounded-xl bg-ink text-white text-xs font-bold active:scale-95 disabled:opacity-50"
                    >
                      {NEXT_LABEL[s.status]}
                    </button>
                  )}
                </div>

                {/* Ekstensi waktu & tutup sesi manual */}
                <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-stone font-bold mr-1">Perpanjang:</span>
                    {[15, 30, 60].map((m) => (
                      <button
                        key={m}
                        onClick={() => run(s.id, () => extendSession(s.id, m))}
                        disabled={isBusy}
                        className="min-h-[36px] px-2.5 rounded-lg border border-border bg-alabaster text-[11px] font-bold text-ink active:scale-95 disabled:opacity-50"
                      >
                        +{m}m
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => setConfirmCloseId(s.id)}
                    disabled={isBusy}
                    className="min-h-[36px] px-3 rounded-lg border border-kunyit/40 text-kunyit text-[11px] font-bold active:scale-95"
                  >
                    Tutup Sekarang
                  </button>
                </div>

                {/* Konfirmasi tutup dua langkah */}
                {isClosing && (
                  <div className="mt-3 bg-kunyit/10 border border-kunyit/30 rounded-xl p-3">
                    <p className="text-xs text-ink font-bold mb-1">Konfirmasi Penutupan Sesi</p>
                    <p className="text-xs text-stone mb-3 leading-relaxed">
                      {activeTicketsEst} kupon aktif dan {s.qrRedeemed} kupon yang sudah di-scan akan ditandai hangus. Tindakan ini tidak bisa dibatalkan.
                    </p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setConfirmCloseId(null)}
                        className="flex-1 min-h-[44px] rounded-xl border border-border bg-card text-xs font-bold text-ink active:scale-95"
                      >
                        Batal
                      </button>
                      <button
                        onClick={() => run(s.id, async () => {
                          const res = await closeSessionNow(s.id)
                          if (res.ok) setConfirmCloseId(null)
                          return res
                        })}
                        disabled={isBusy}
                        className="flex-1 min-h-[44px] rounded-xl bg-kunyit text-white text-xs font-bold active:scale-95 disabled:opacity-50"
                      >
                        {isBusy ? 'Menutup...' : 'Ya, Tutup Sekarang'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}

          {finished.length > 0 && (
            <>
              <h3 className="text-xs font-bold text-stone uppercase tracking-wider mt-5 mb-2">Selesai ({finished.length})</h3>
              {finished.map((s) => (
                <div key={s.id} className="bg-alabaster border border-border rounded-2xl p-4 mb-3 opacity-80">
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="text-sm font-extrabold text-ink">{s.title}</h4>
                      <p className="text-xs text-stone">{s.date} · Selesai pukul {fmtWIB(s.closedAt || s.endsAt)} WIB</p>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-stone/10 text-stone">
                      Selesai
                    </span>
                  </div>
                </div>
              ))}
            </>
          )}
        </>
      )}

      {tab === 'scan' && (
        <div className="text-center py-10">
          <ScanLine size={36} className="mx-auto mb-3 text-kunyit" />
          <p className="text-sm text-ink/70 mb-5 max-w-[260px] mx-auto leading-relaxed">
            Buka kamera untuk memverifikasi kupon warga. Setiap kupon hanya bisa ditukar sekali sebelum sesi berakhir.
          </p>
          <button
            onClick={onScan}
            className="min-h-[48px] px-6 rounded-xl bg-kunyit text-white font-bold active:scale-[0.97]"
          >
            Buka Scanner
          </button>
        </div>
      )}

      {tab === 'rekap' && (
        <>
          {finished.length === 0 ? (
            <div className="text-center py-8">
              <EmptyPlateIllustration className="w-40 mx-auto mb-2" />
              <p className="text-sm text-stone">Belum ada sesi yang ditutup.</p>
            </div>
          ) : (
            finished.map((s) => <RecapCard key={s.id} session={s} />)
          )}
        </>
      )}
    </div>
  )
}
export default function OrganizerModal({ open, onClose, onScan, initialTab, initialCreate }) {
  const { organizer } = useStore()
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-40 flex justify-center">
          <motion.div
            className="absolute inset-0 bg-ink/45"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <div className="absolute inset-0 flex justify-center pointer-events-none">
            <motion.div
              className="w-full max-w-[430px] mt-auto pointer-events-auto bg-card rounded-t-3xl max-h-[92dvh] overflow-y-auto shadow-2xl sb-safe-bottom"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            >
              <div className="sticky top-0 z-10 bg-card pt-3 pb-3 px-5 border-b border-border/60">
                <div className="w-10 h-1.5 rounded-full bg-border mx-auto mb-3" />
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-extrabold text-ink">{organizer.isLoggedIn ? 'Penyelenggara' : 'Login'}</h2>
                  <button
                    onClick={onClose}
                    aria-label="Tutup"
                    className="w-10 h-10 -mr-2 rounded-full flex items-center justify-center text-stone hover:bg-alabaster"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>
              {organizer.isLoggedIn ? <Dashboard onScan={onScan} initialTab={initialTab} initialCreate={initialCreate} /> : <AuthForm />}
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  )
}
