import { motion } from 'framer-motion'
import { X } from 'lucide-react'
import { useStore, getSession, sessionStats, claimTicket, ticketActive } from '../store'
import { RollNumber } from './RollNumber'
import MealParcelIllustration from './vectors/MealParcelIllustration'

const statusLabel = {
  scheduled: 'Jadwal',
  confirmed_h1: 'Konfirmasi H-1',
  live: 'Sedia',
  closed: 'Tutup',
}

export default function BottomSheet({ data, onClose, onTicket, onOpen }) {
  const store = useStore()
  const focus = getSession(data.sessionId)
  const spot = focus ? { name: focus.venue, address: focus.address, lat: focus.lat, lng: focus.lng } : null
  const sessions = focus ? store.sessions.filter((s) => s.lat === focus.lat && s.lng === focus.lng && s.status !== 'closed') : []

  if (!spot || !focus) return null
  const { remaining, pctTotal, remainingQR, remainingWalkin } = sessionStats(focus)
  const anyTicket = store.tickets.find((t) => t.sessionId === focus.id)
  const activeTicket = anyTicket && ticketActive(anyTicket) ? anyTicket : null
  const redeemedTicket = anyTicket?.redeemed ? anyTicket : null
  const low = pctTotal <= 20 && focus.status === 'live'
  const canClaim = remaining > 0 && (focus.status === 'live' || focus.status === 'confirmed_h1')

  const handleClaim = async () => {
    if (activeTicket) return onTicket(activeTicket)
    const res = await claimTicket(focus.id)
    if (res.ok) onTicket(res.ticket)
  }

  return (
    <div className="fixed inset-0 z-40">
      <motion.div
        className="absolute inset-0 bg-ink/45"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <div className="absolute inset-0 flex justify-center pointer-events-none">
        <motion.div
          className="w-full max-w-[430px] mt-auto pointer-events-auto bg-card rounded-t-3xl max-h-[86dvh] overflow-y-auto shadow-2xl sb-safe-bottom"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', stiffness: 320, damping: 30 }}
          drag="y"
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0.04, bottom: 0.5 }}
          onDragEnd={(e, info) => {
            if (info.offset.y > 120 || info.velocity.y > 700) onClose()
          }}
        >
          <div className="sticky top-0 z-10 bg-card pt-3 pb-3 px-5 border-b border-border/60">
            <div className="w-10 h-1.5 rounded-full bg-border mx-auto mb-3" style={{ touchAction: 'none' }} />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-extrabold text-ink leading-tight">{spot.name}</h2>
                <p className="text-xs text-stone mt-0.5">{spot.address}</p>
              </div>
              <button
                onClick={onClose}
                aria-label="Tutup"
                className="w-10 h-10 -mr-2 rounded-full flex items-center justify-center text-stone hover:bg-alabaster active:scale-95"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="px-5 pb-8 pt-4">
            <div className="mb-5 rounded-2xl overflow-hidden bg-alabaster border border-border aspect-[2/1] flex items-center justify-center relative">
              <MealParcelIllustration className="w-full h-full" />
              <div className="absolute bottom-0 inset-x-0 h-1/3 bg-gradient-to-t from-alabaster to-transparent opacity-40" />
            </div>

            <motion.div
              layoutId={`card-${focus.id}`}
              className="bg-alabaster border border-border rounded-2xl p-4"
            >
              <div className="flex items-center gap-2 mb-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-kunyit bg-kunyit/10 border border-kunyit/20 px-2 py-0.5 rounded">
                  {statusLabel[focus.status]}
                </span>
                <span className="text-xs text-stone">
                  {focus.time} · {focus.date}
                </span>
              </div>
              <h3 className="text-xl font-extrabold text-ink leading-tight">{focus.title}</h3>
              <p className="text-sm text-ink/70 mt-1 mb-4">{focus.food}</p>

              <div className="flex items-end gap-2 mb-1">
                <span className={`text-2xl font-extrabold ${low ? 'text-ochre' : 'text-pandan'}`}>
                  <RollNumber value={remaining} />
                </span>
                <span className="text-sm text-stone mb-1">porsi tersisa</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs mb-4">
                <div className="bg-card border border-border rounded-lg px-3 py-2">
                  <div className="text-stone">Kupon QR</div>
                  <div className="font-bold text-ink tabular-nums">{remainingQR} porsi</div>
                </div>
                <div className="bg-card border border-border rounded-lg px-3 py-2">
                  <div className="text-stone">Walk-in</div>
                  <div className="font-bold text-ink tabular-nums">{remainingWalkin} porsi</div>
                </div>
              </div>

              {redeemedTicket ? (
                <div className="text-sm font-bold text-stone text-center py-3 bg-alabaster rounded-xl">
                  Kupon Sudah Digunakan (1 Kupon / Perangkat)
                </div>
              ) : (
                <button
                  onClick={handleClaim}
                  disabled={!canClaim && !activeTicket}
                  className="w-full min-h-[48px] rounded-xl font-bold text-white bg-kunyit hover:bg-kunyit-deep disabled:bg-stone/30 disabled:text-white/50 shadow-md active:scale-[0.97] transition"
                >
                  {activeTicket
                    ? 'Lihat Kupon Saya'
                    : !canClaim
                      ? 'Stok Habis / Belum Buka'
                      : 'Ambil Kupon Makan'}
                </button>
              )}
              <p className="text-[11px] text-stone mt-2 text-center">
                Tanpa login. Cukup tunjukkan kupon QR di lokasi.
              </p>
            </motion.div>

            {sessions.filter((s) => s.id !== focus.id).length > 0 && (
              <>
                <h4 className="text-sm font-bold text-ink mt-6 mb-2">Jadwal lain di sini</h4>
                {sessions
                  .filter((s) => s.id !== focus.id)
                  .map((s) => {
                    const st = sessionStats(s)
                    return (
                      <button
                        key={s.id}
                        onClick={() => {
                          onClose()
                          if (onOpen) onOpen(s.id)
                        }}
                        className="w-full text-left bg-card border border-border rounded-xl px-4 py-3 mb-2 flex items-center justify-between active:scale-[0.99]"
                      >
                        <div>
                          <div className="text-sm font-bold text-ink">{s.title}</div>
                          <div className="text-xs text-stone">
                            {s.time} · {statusLabel[s.status]}
                          </div>
                        </div>
                        <span className="text-sm font-bold text-pandan tabular-nums">
                          {st.remaining}
                        </span>
                      </button>
                    )
                  })}
              </>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  )
}
