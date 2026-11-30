import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { RotateCw, X, Sparkles } from 'lucide-react'

const SNOOZE_MS = 10 * 60 * 1000

export default function UpdateBanner() {
  const [mode, setMode] = useState('hidden') // hidden | banner | pill
  const snooze = useRef(null)

  const activate = useCallback(() => {
    clearTimeout(snooze.current)
    setMode((m) => (m === 'hidden' ? 'banner' : m === 'pill' ? 'banner' : m))
  }, [])

  useEffect(() => {
    const check = async () => {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
        if (!res.ok) return
        const json = await res.json()
        if (json.version && json.version !== __APP_VERSION__) activate()
      } catch { /* offline: biarkan */ }
    }

    const onSwUpdate = () => activate()
    const onFocus = () => check()
    const onVisible = () => { if (document.visibilityState === 'visible') check() }

    window.addEventListener('app_update', onSwUpdate)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    check()
    if (window.swRegistration?.waiting) activate()

    const timer = setInterval(check, 5 * 60 * 1000)
    return () => {
      clearInterval(timer)
      clearTimeout(snooze.current)
      window.removeEventListener('app_update', onSwUpdate)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [activate])

  const later = () => {
    setMode('pill')
    clearTimeout(snooze.current)
    snooze.current = setTimeout(() => setMode('banner'), SNOOZE_MS)
  }

  const reload = async () => {
    try {
      const keys = await caches.keys()
      await Promise.all(keys.map((k) => caches.delete(k)))
    } catch { /* cache tidak tersedia */ }
    const reg = window.swRegistration
    if (reg?.waiting) {
      reg.waiting.postMessage({ type: 'SKIP_WAITING' })
      await new Promise((r) => setTimeout(r, 400))
    }
    // localStorage tidak disentuh: kupon warga tetap tersimpan.
    window.location.reload()
  }

  return (
    <>
      <AnimatePresence>
        {mode === 'pill' && (
          <motion.button
            key="pill"
            initial={{ y: -12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -12, opacity: 0 }}
            onClick={() => setMode('banner')}
            className="fixed top-[max(8px,env(safe-area-inset-top))] right-3 z-50 min-h-[36px] px-3 rounded-full bg-kunyit text-white text-[11px] font-bold shadow-lg flex items-center gap-1.5"
          >
            <Sparkles size={12} />
            Versi baru tersedia · Perbarui
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {mode === 'banner' && (
          <motion.div
            key="banner"
            initial={{ y: -24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -24, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className="fixed inset-x-0 top-0 z-50 pt-[env(safe-area-inset-top)] bg-card border-b border-border shadow-lg"
          >
            <div className="mx-auto w-full max-w-[430px] md:max-w-2xl lg:max-w-6xl px-5 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="text-sm font-extrabold text-ink">Pembaruan Aplikasi Tersedia</h4>
                  <p className="text-[11px] text-stone mt-0.5 leading-relaxed">
                    Versi terbaru Sebungkus sudah siap agar fitur dan keamanan tetap optimal.
                  </p>
                </div>
                <button
                  onClick={later}
                  aria-label="Tutup pengingat pembaruan"
                  className="w-8 h-8 -mr-1 rounded-full text-stone flex items-center justify-center hover:bg-alabaster"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="flex gap-2 mt-3">
                <button
                  onClick={reload}
                  className="flex-1 min-h-[42px] rounded-xl bg-pandan text-white text-xs font-bold active:scale-[0.98] flex items-center justify-center gap-1.5"
                >
                  <RotateCw size={14} /> Perbarui Sekarang
                </button>
                <button
                  onClick={later}
                  className="min-h-[42px] px-4 rounded-xl border border-border text-xs font-bold text-ink active:scale-[0.98]"
                >
                  Nanti
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
