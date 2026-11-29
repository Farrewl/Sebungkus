import { lazy, Suspense, useCallback, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useStore, sessionStats, ticketActive, logoutOrganizer } from './store'
import ProfileMenu from './components/ProfileMenu'
import { useLocation } from './hooks/useLocation'
import { supabaseConfigured } from './lib/supabase'
import SebungkusBrandMark from './components/vectors/SebungkusBrandMark'
import { Ticket as TicketIcon } from 'lucide-react'
const MapView = lazy(() => import('./components/MapView'))
import Feed from './components/Feed'
import BottomSheet from './components/BottomSheet'
import TicketModal from './components/TicketModal'
const OrganizerModal = lazy(() => import('./components/OrganizerModal'))
const Scanner = lazy(() => import('./components/Scanner'))

const fmtCount = (n) => n.toLocaleString('id-ID')

function MainApp() {
  const { sessions, tickets, organizer, online } = useStore()
  const { loc, asking, error: locError, ask } = useLocation()
  const [sheet, setSheet] = useState(null) // { sessionId }
  const [ticket, setTicket] = useState(null)
  const [orgInit, setOrgInit] = useState(null)
  const [orgOpen, setOrgOpen] = useState(false)
  const openOrganizer = (opts) => { setOrgInit(opts || null); setOrgOpen(true) }
  const [scanning, setScanning] = useState(false)

  const activeTickets = tickets.filter(ticketActive)
  const liveSessions = sessions.filter((s) => s.status === 'live')
  const totalRemaining = liveSessions.reduce((a, s) => a + sessionStats(s).remaining, 0)
  const myTicket = activeTickets[0]

  const openSpot = useCallback((sessionId) => setSheet({ sessionId }), [])
  const openFromMap = useCallback((sessionId) => { if (sessionId) setSheet({ sessionId }) }, [])

  return (
    <div className="min-h-[100dvh] bg-alabaster flex justify-center">
      <div className="w-full max-w-[430px] min-h-[100dvh] bg-alabaster relative shadow-[0_0_48px_rgba(28,25,23,0.06)]">
        {/* Header */}
        <header className="sticky top-0 z-30 bg-alabaster/90 backdrop-blur-md border-b border-border/70 pt-[env(safe-area-inset-top)]">
          <div className="px-5 pt-4 pb-3 flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <SebungkusBrandMark size={32} />
                <h1 className="text-lg font-extrabold text-ink tracking-tight">Sebungkus</h1>
              </div>
              <p className="text-[11px] text-stone mt-0.5">
                Jamah komunitas gratis · {liveSessions.length} lokasi buka
              </p>
            </div>
            <div className="flex items-center gap-1">
              {!online && (
                <span className="text-[10px] font-bold text-ochre border border-ochre/30 bg-ochre/10 px-2 py-1 rounded-md" title="Mode offline: data dari perangkat">
                  Offline
                </span>
              )}
              {organizer.isLoggedIn ? (
                <ProfileMenu
                  name={organizer.name}
                  onOpen={openOrganizer}
                  onScan={() => setScanning(true)}
                  onLogout={logoutOrganizer}
                />
              ) : (
                <button
                  onClick={() => openOrganizer()}
                  className="min-h-[44px] px-4 rounded-xl text-xs font-bold text-ink border border-border bg-card active:scale-95"
                >
                  Login
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Live banner */}
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-5 mt-4 bg-card border border-border rounded-2xl px-4 py-3 flex items-center gap-3"
        >
          <motion.span
            animate={{ scale: [1, 1.35, 1], opacity: [1, 0.6, 1] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            className="w-2.5 h-2.5 rounded-full bg-pandan"
          />
          <div className="flex-1">
            <div className="text-sm font-extrabold text-ink tabular-nums">
              {fmtCount(totalRemaining)} porsi siap dibagikan
            </div>
            <div className="text-[11px] text-stone">
              {liveSessions.length} lokasi sedang buka · tanpa login
            </div>
          </div>
        </motion.div>

        {!loc && (
          <div className="mx-5 mt-3 bg-card border border-border rounded-2xl px-4 py-3">
            <div className="text-sm font-extrabold text-ink">Aktifkan lokasi untuk urutkan terdekat</div>
            <p className="text-[11px] text-stone mt-0.5 mb-2">
              Lokasi hanya dipakai di perangkatmu, tidak dikirim ke server.
            </p>
            <button
              onClick={ask}
              disabled={asking}
              className="min-h-[44px] px-4 rounded-xl bg-ink text-white text-xs font-bold active:scale-95 disabled:opacity-60"
            >
              {asking ? 'Meminta izin...' : 'Izinkan Lokasi'}
            </button>
            {locError && <p className="text-[11px] text-kunyit mt-2">Izin ditolak. Daftar diurutkan per jam.</p>}
          </div>
        )}

        {/* Map */}
        <div className="mx-5 mt-4 rounded-2xl overflow-hidden border border-border shadow-sm isolate">
          <Suspense fallback={<div className="h-[300px] animate-pulse rounded-xl bg-stone/10" />}>
            <MapView loc={loc} onSelectSpot={openFromMap} />
          </Suspense>
        </div>

        {/* List */}
        <div className="px-5 mt-5">
          <div className="flex items-baseline justify-between mb-2">
            <h2 className="text-sm font-extrabold text-ink">Jamah terdekat</h2>
            <span className="text-[11px] text-stone">Diperbarui langsung</span>
          </div>
          <Feed loc={loc} onTicket={setTicket} onOpen={(sessionId) => openSpot(sessionId)} />
        </div>

        <div className="h-24" />

        {/* Sticky my ticket */}
        <AnimatePresence>
          {myTicket && (
            <motion.div
              initial={{ y: 80, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 80, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 bg-gradient-to-t from-alabaster via-alabaster to-transparent z-30"
            >
              <button
                onClick={() => setTicket(myTicket)}
                className="w-full min-h-[52px] rounded-2xl bg-ink text-white font-bold flex items-center justify-between px-4 shadow-xl active:scale-[0.98]"
              >
                <span className="flex items-center gap-2 text-sm">
                  <TicketIcon size={18} className="text-white/80" /> Kupon saya aktif
                </span>
                <span className="font-mono text-xs tracking-widest bg-white/15 rounded px-2 py-1">
                  {myTicket.code}
                </span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {sheet && (
            <BottomSheet
              data={sheet}
              onClose={() => setSheet(null)}
              onOpen={openSpot}
              onTicket={(t) => {
                setSheet(null)
                setTicket(t)
              }}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {ticket && ticketActive(ticket) && <TicketModal ticket={ticket} onClose={() => setTicket(null)} />}
        </AnimatePresence>

        <Suspense fallback={null}>
          <OrganizerModal
            open={orgOpen}
            onClose={() => setOrgOpen(false)}
            onScan={() => { setOrgOpen(false); setScanning(true) }}
            initialTab={orgInit?.tab}
            initialCreate={orgInit?.create}
          />
        </Suspense>

        <AnimatePresence>
          {scanning && (
            <Suspense fallback={null}>
              <Scanner onClose={() => { setScanning(false); setOrgOpen(true) }} />
            </Suspense>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}


export default function App() {
  if (!supabaseConfigured) {
    return (
      <div className="min-h-[100dvh] max-w-[430px] mx-auto flex items-center justify-center bg-alabaster">
        <div className="p-6 text-center">
          <h2 className="text-base font-extrabold text-ink mb-2">Konfigurasi Supabase Belum Diterapkan</h2>
          <p className="text-xs text-stone leading-relaxed">
            Isi <code className="font-mono bg-card px-1 py-0.5 rounded border border-border">VITE_SUPABASE_URL</code> dan{' '}
            <code className="font-mono bg-card px-1 py-0.5 rounded border border-border">VITE_SUPABASE_ANON_KEY</code> di
            environment variables Vercel atau file <code className="font-mono">.env</code> lokal.
          </p>
        </div>
      </div>
    )
  }
  return <MainApp />
}