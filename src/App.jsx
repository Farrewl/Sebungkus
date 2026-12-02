import { lazy, Suspense, useCallback, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useStore, sessionStats, ticketActive, fmtWIB, nowServer, logoutOrganizer } from './store'
import ProfileMenu from './components/ProfileMenu'
import { useLocation } from './hooks/useLocation'
import { usePWA } from './hooks/usePWA'
import { supabaseConfigured } from './lib/supabase'
import SebungkusBrandMark from './components/vectors/SebungkusBrandMark'
import { Ticket as TicketIcon, Download } from 'lucide-react'
const MapView = lazy(() => import('./components/MapView'))
import Feed from './components/Feed'
import BottomSheet from './components/BottomSheet'
import TicketModal from './components/TicketModal'
import UpdateBanner from './components/UpdateBanner'
const OrganizerModal = lazy(() => import('./components/OrganizerModal'))
const Scanner = lazy(() => import('./components/Scanner'))
const InstallSheet = lazy(() => import('./components/InstallSheet'))

const fmtCount = (n) => n.toLocaleString('id-ID')

function MainApp() {
  const { liveSessions, openSessions, tickets, organizer, online } = useStore()
  const { loc, asking, error: locError, ask } = useLocation()
  const { install, standalone } = usePWA()
  const [sheet, setSheet] = useState(null) // { sessionId }
  const [ticket, setTicket] = useState(null)
  const [orgInit, setOrgInit] = useState(null)
  const [orgOpen, setOrgOpen] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [installMode, setInstallMode] = useState(null)

  const openOrganizer = (opts) => { setOrgInit(opts || null); setOrgOpen(true) }
  const openSpot = useCallback((sessionId) => setSheet({ sessionId }), [])
  const openFromMap = useCallback((sessionId) => { if (sessionId) setSheet({ sessionId }) }, [])

  const activeTickets = tickets.filter(ticketActive)
  const totalRemaining = liveSessions.reduce((a, s) => a + sessionStats(s).remaining, 0)
  const myTicket = activeTickets[0]

  const handleInstall = async () => {
    const res = await install()
    if (res === 'ios' || res === 'manual') setInstallMode(res)
  }

  return (
    <div className="min-h-[100dvh] bg-alabaster overflow-x-hidden">
      <UpdateBanner />
      {/* Header */}
      <header className="sticky top-0 z-30 bg-alabaster/90 backdrop-blur-md border-b border-border/70 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto w-full max-w-[430px] md:max-w-2xl lg:max-w-6xl px-5 lg:px-6 pt-4 pb-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <SebungkusBrandMark size={32} />
              <h1 className="text-lg font-extrabold text-ink tracking-tight">Sebungkus</h1>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!online && (
              <span className="hidden sm:inline text-[10px] font-bold text-ochre border border-ochre/30 bg-ochre/10 px-2 py-1 rounded-md" title="Mode offline: data dari perangkat">
                Offline
              </span>
            )}
            {standalone ? (
              <span className="text-[10px] font-bold text-pandan border border-pandan/30 bg-pandan/10 px-2 py-1 rounded-md">
                Terpasang
              </span>
            ) : (
              <button
                onClick={handleInstall}
                className="min-h-[44px] px-2.5 sm:px-3 rounded-xl text-[11px] font-bold text-ink border border-border bg-card active:scale-95 flex items-center gap-1.5"
              >
                <Download size={14} className="shrink-0" />
                <span className="min-[400px]:hidden">Unduh</span>
                <span className="hidden min-[400px]:inline">Unduh Aplikasi</span>
              </button>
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
                className="min-h-[44px] px-3.5 rounded-xl text-xs font-bold text-ink border border-border bg-card active:scale-95"
              >
                Login
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[430px] md:max-w-2xl lg:max-w-6xl lg:px-6 lg:py-6">
        <div className="lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
          {/* Left: status + map */}
          <section className="lg:col-span-7 lg:sticky lg:top-24">
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              className="mx-5 lg:mx-0 mt-4 lg:mt-0 bg-card border border-border rounded-2xl px-4 py-3 flex items-center gap-3"
            >
              {liveSessions.length > 0 ? (
                <motion.span
                  animate={{ scale: [1, 1.35, 1], opacity: [1, 0.6, 1] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                  className="w-2.5 h-2.5 rounded-full bg-pandan"
                />
              ) : (
                <span className="w-2.5 h-2.5 rounded-full bg-stone" />
              )}
              <div className="flex-1">
                <div className="text-sm font-extrabold text-ink tabular-nums">
                  {fmtCount(totalRemaining)} porsi siap dibagikan
                </div>
                <div className="text-[11px] text-stone">
                  {liveSessions.length} lokasi sedang buka
                  {liveSessions.length === 0 && openSessions.length > 0 ? ` · ${openSessions.length} jadwal akan datang` : ''}
                </div>
              </div>
            </motion.div>

            {!loc && (
              <div className="mx-5 lg:mx-0 mt-3 bg-card border border-border rounded-2xl px-4 py-3">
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

            <div className="mx-5 lg:mx-0 mt-4 rounded-2xl overflow-hidden border border-border shadow-sm isolate">
              <Suspense fallback={<div className="h-[300px] md:h-[360px] lg:h-[calc(100dvh-8rem)] animate-pulse rounded-xl bg-stone/10" />}>
                <MapView loc={loc} onSelectSpot={openFromMap} />
              </Suspense>
            </div>
          </section>

          {/* Right: list + ticket */}
          <section className="px-5 lg:px-0 mt-5 lg:mt-0 lg:col-span-5">
            <Feed loc={loc} onTicket={setTicket} onOpen={openSpot} />

            {myTicket && (
              <button
                onClick={() => setTicket(myTicket)}
                className="hidden lg:flex w-full mt-3 min-h-[52px] rounded-2xl bg-ink text-white font-bold items-center justify-between px-4 shadow-xl active:scale-[0.98]"
              >
                <span className="flex items-center gap-2 text-sm">
                  <TicketIcon size={18} className="text-white/80" /> Kupon saya aktif
                </span>
                <span className="font-mono text-xs tracking-widest bg-white/15 rounded px-2 py-1">
                  {myTicket.code}
                </span>
              </button>
            )}
          </section>
        </div>
      </main>

      <div className="h-24 lg:h-8" />

      {/* Sticky my ticket - mobile & tablet */}
      <AnimatePresence>
        {myTicket && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] md:max-w-2xl px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 bg-gradient-to-t from-alabaster via-alabaster to-transparent z-30 lg:hidden"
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

      <Suspense fallback={null}>
        <InstallSheet open={Boolean(installMode)} mode={installMode} onClose={() => setInstallMode(null)} />
      </Suspense>

      <AnimatePresence>
        {scanning && (
          <Suspense fallback={null}>
            <Scanner onClose={() => { setScanning(false); setOrgOpen(true) }} />
          </Suspense>
        )}
      </AnimatePresence>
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
