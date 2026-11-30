import { motion } from 'framer-motion'
import { QRCodeSVG } from 'qrcode.react'
import { getSession } from '../store'
import TicketOrnamentSvg from './vectors/TicketOrnamentSvg'
import VerifiedStampSvg from './vectors/VerifiedStampSvg'

export default function TicketModal({ ticket, onClose }) {
  const used = ticket.redeemed
  const s = getSession(ticket.sessionId)

  return (
    <div className="fixed inset-0 z-50 flex justify-center">
      <motion.div
        className="absolute inset-0 bg-ink/55"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <div className="relative w-full max-w-[430px] flex items-center justify-center p-5 sb-safe-bottom">
        <motion.div
          initial={{ y: 60, rotateX: -75, opacity: 0, scale: 0.92 }}
          animate={{ y: 0, rotateX: 0, opacity: 1, scale: 1 }}
          exit={{ y: 80, rotateX: -30, opacity: 0, scale: 0.95 }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          style={{ perspective: 800 }}
          className="w-full"
        >
          <div className="relative overflow-hidden bg-card border border-border rounded-2xl shadow-2xl">
            {/* holographic warm shimmer - runs once on open */}
            <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-2xl">
              <motion.div
                className="absolute inset-y-0 w-1/2 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(105deg, transparent 20%, rgba(217,93,36,0.15) 45%, rgba(255,255,255,0.7) 50%, rgba(21,128,61,0.12) 55%, transparent 80%)',
                }}
                initial={{ x: '-120%', skewX: -18 }}
                animate={{ x: '250%', skewX: -18 }}
                transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
              />
            </div>

            {/* body */}
            <div className={`${used ? 'bg-stone/80' : 'bg-kunyit'} text-white px-5 py-4 rounded-t-2xl transition-colors`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-widest uppercase opacity-90">
                  Kupon Makan · Sebungkus
                </span>
                <span className="bg-white/20 rounded px-2 py-0.5 text-[11px] font-bold">
                  1 Porsi
                </span>
              </div>
              <h2 className="text-xl font-extrabold mt-1 leading-tight">
                {s ? s.title : 'Jamah Komunitas'}
              </h2>
              {s && (
                <div className="mt-0.5 flex items-center justify-between">
                  <p className="text-xs opacity-90">{s.time} · {s.address}</p>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}`}
                    target="_blank" rel="noreferrer"
                    className="text-[10px] font-bold underline bg-white/20 px-2 py-0.5 rounded ml-2 flex-shrink-0"
                  >
                    Petunjuk Arah
                  </a>
                </div>
              )}
            </div>

            <div className="px-5 py-6 flex flex-col items-center">
              <div className="relative bg-card rounded-xl border border-border p-4 shadow-inner">
                <QRCodeSVG
                  value={ticket.payload || ticket.code}
                  size={196}
                  level="M"
                  fgColor="#1C1917"
                  bgColor="#FFFDF9"
                  style={used ? { opacity: 0.1, filter: 'blur(1px)' } : {}}
                />
                {used && (
                  <div className="absolute inset-0 flex items-center justify-center rotate-[-12deg]">
                    <div className="border-4 border-ink/20 text-ink/40 font-black text-2xl px-4 py-2 rounded-xl uppercase tracking-tighter">
                      Sudah Ditukar
                    </div>
                  </div>
                )}
              </div>
              <div className="mt-4 flex items-center gap-2">
                <span className="text-xs text-stone">Kode kupon</span>
                <span className="font-mono text-sm font-bold tracking-widest text-ink bg-alabaster border border-border rounded px-2 py-1">
                  {ticket.code}
                </span>
              </div>

              {used ? (
                <div className="mt-4 flex items-center gap-2 bg-stone/10 border border-stone/25 text-stone rounded-full px-4 py-1.5">
                  <span className="text-xs font-bold uppercase tracking-tight">Kupon Sudah Diproses</span>
                </div>
              ) : (
                <motion.div
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: 0.35, type: 'spring', stiffness: 300, damping: 18 }}
                  className="mt-4 flex items-center gap-2 bg-pandan/10 border border-pandan/25 text-pandan rounded-full px-3 py-1.5"
                >
                  <VerifiedStampSvg size={18} animate />
                  <span className="text-xs font-bold">Siap Ditunjukkan ke Panitia</span>
                </motion.div>
              )}
            </div>

            {/* perforation + stub */}
            <div className="relative overflow-hidden">
              <TicketOrnamentSvg className="w-full" />
            </div>
            <div className="px-5 py-3 bg-alabaster rounded-b-2xl flex items-center justify-between">
              <span className="text-[11px] text-stone">
                Kupon berlaku sekali · tunjukkan saat pengambilan
              </span>
              <button
                onClick={onClose}
                className="text-xs font-bold text-kunyit min-h-[44px] px-3 active:scale-95"
              >
                Simpan &amp; Tutup
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
