import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { LoaderCircle } from 'lucide-react'
import { useStore, getSession, sessionStats, claimTicket, ticketActive, sessionEnded, fmtWIB } from '../store'
import { RollNumber } from './RollNumber'
import { dist } from '../hooks/useLocation'
import MealParcelIllustration from './vectors/MealParcelIllustration'

const STATUS = {
  scheduled: { label: 'Jadwal', color: 'bg-stone text-white' },
  confirmed_h1: { label: 'Konfirmasi H-1', color: 'bg-kunyit text-white' },
  live: { label: 'Sedia', color: 'bg-pandan text-white' },
  closed: { label: 'Tutup', color: 'bg-stone text-white' },
}

const CARD_VARIANTS = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', stiffness: 300, damping: 22 },
  },
}

export default function SpotCard({ sessionId, onTicket, onOpen, loc }) {
  const store = useStore()
  const s = getSession(sessionId)
  const [msg, setMsg] = useState(null)
  const [claiming, setClaiming] = useState(false)
  if (!s) return null

  const { remaining, pctTotal } = sessionStats(s)
  const ended = sessionEnded(s)
  const status = ended ? { label: 'Selesai', color: 'bg-stone text-white' } : STATUS[s.status]
  const low = pctTotal <= 20 && s.status === 'live'
  const anyTicket = store.tickets.find((t) => t.sessionId === s.id)
  const activeTicket = anyTicket && ticketActive(anyTicket) ? anyTicket : null
  const redeemedTicket = anyTicket?.redeemed ? anyTicket : null

  const handleClaim = async () => {
    if (claiming) return
    if (activeTicket) return onTicket(activeTicket)
    setMsg(null)
    setClaiming(true)
    const res = await claimTicket(s.id)
    setClaiming(false)
    if (res.ok) onTicket(res.ticket)
    else setMsg(res.reason || 'Gagal mengambil kupon. Coba lagi.')
  }

  return (
    <motion.div
      layoutId={`card-${sessionId}`}
      variants={CARD_VARIANTS}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.99 }}
      className="bg-card border border-border rounded-2xl p-4 shadow-sm mb-3"
    >
      <button className="w-full text-left" onClick={() => onOpen && onOpen(s.id)}>
        <div className="flex items-start gap-3">
          <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-alabaster border border-border flex items-center justify-center overflow-hidden">
            <MealParcelIllustration compact className="w-full h-full" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2 mb-1">
          {ended && <span className="text-[10px] text-stone font-bold">Selesai pukul {fmtWIB(s.closedAt || s.endsAt)} WIB</span>}
              <h3 className="text-[1.05rem] font-bold text-ink leading-tight">{s.title}</h3>
              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${status.color}`}>
                {status.label}
              </span>
            </div>
            <p className="text-sm text-ink/70 mb-3 leading-relaxed">{s.food}</p>
            <div className="flex items-center gap-3 mb-2 text-sm">
              <span className="text-ink/60">{s.time}</span>
              {loc && Number.isFinite(dist(loc.lat, loc.lng, s.lat, s.lng)) && (
                <span className="text-ink/50 text-xs">
                  {dist(loc.lat, loc.lng, s.lat, s.lng).toFixed(1)} km
                </span>
              )}
              <span className={`text-lg font-bold ${low ? 'text-ochre' : 'text-pandan'}`}>
                <RollNumber value={remaining} /> <span className="text-xs">porsi</span>
              </span>
              {low && (
                <span className="text-[10px] font-bold text-ochre border border-ochre/30 bg-ochre/10 px-2 py-0.5 rounded">
                  Stok rendah
                </span>
              )}
            </div>
          </div>
        </div>
      </button>
      {msg && (
        <div className="text-xs text-stone mb-2 flex items-center gap-1">
          <span>Perhatian:</span> {msg}
        </div>
      )}
      <button
        onClick={handleClaim}
        disabled={claiming || ended || remaining <= 0 || (s.status !== 'live' && s.status !== 'confirmed_h1') || redeemedTicket}
        className={`w-full min-h-[48px] rounded-xl font-bold text-white ${redeemedTicket ? 'bg-stone/50 cursor-default' : 'bg-kunyit hover:bg-kunyit-deep'} disabled:bg-stone/30 disabled:text-white/50 shadow-md active:scale-[0.97] transition flex items-center justify-center`}
      >
        {redeemedTicket ? (
          'Kupon Sudah Digunakan (1 Kupon/Perangkat)'
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={claiming ? 'loading' : activeTicket ? 'view' : remaining <= 0 ? 'empty' : 'claim'}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="flex items-center gap-2"
            >
              {ended ? 'Sesi sudah selesai' : claiming ? (
                <>
                  <LoaderCircle size={18} className="animate-spin" />
                  Menyiapkan kupon...
                </>
              ) : activeTicket ? (
                'Lihat Kupon Saya'
              ) : remaining <= 0 ? (
                'Stok Habis'
              ) : (
                'Ambil Kupon Makan'
              )}
            </motion.span>
          </AnimatePresence>
        )}
      </button>
      <p className="text-[11px] text-stone mt-2">{s.address}</p>
    </motion.div>
  )
}
