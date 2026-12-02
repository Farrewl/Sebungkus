import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, CameraOff } from 'lucide-react'
import { Html5Qrcode } from 'html5-qrcode'
import { redeemTicket } from '../store'
import VerifiedStampSvg from './vectors/VerifiedStampSvg'

export default function Scanner({ onClose }) {
  const scanning = useRef(false)
  const [camError, setCamError] = useState(null)
  const [manual, setManual] = useState('')
  const [result, setResult] = useState(null)
  const [errorMsg, setErrorMsg] = useState(null)
const [sessionEnded, setSessionEnded] = useState(false)

  const doVerify = async (code) => {
    if (scanning.current) return
    scanning.current = true
    setErrorMsg(null)
    const payload = code.trim()
    const res = await redeemTicket(payload)
    setResult(res)
    if (!res.ok) {
      scanning.current = false
      if (res.code === 'SESSION_ENDED') {
        setSessionEnded(true)
        try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]) } catch {}
      } else {
        setErrorMsg(res.message || 'Kupon tidak valid')
      }
      return
    }
    setTimeout(() => onClose(), 1700)
  }

  useEffect(() => {
    if (camError) return
    const el = document.getElementById('sb-reader')
    if (!el) return
    let mounted = true
    let qr
    try {
      qr = new Html5Qrcode('sb-reader', { verbose: false })
      qr.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          aspectRatio: 1.0,
          qrbox: (vw, vh) => {
            const size = Math.floor(Math.min(vw, vh) * 0.72)
            return { width: size, height: size }
          },
        },
        (decoded) => {
          if (mounted) doVerify(decoded)
        },
        () => {},
      ).then(() => {
        const v = document.querySelector('#sb-reader video')
        if (v) { v.setAttribute('playsinline', 'true'); v.setAttribute('muted', 'true'); v.playsInline = true; v.muted = true }
      }).catch((err) => {
        if (!mounted) return
        const n = err?.name || ''
        if (n === 'NotAllowedError') setCamError('Izin kamera ditolak. Masukkan kode manual di bawah.')
        else if (n === 'NotFoundError') setCamError('Kamera tidak ditemukan. Masukkan kode manual di bawah.')
        else if (n === 'NotReadableError') setCamError('Kamera dipakai aplikasi lain. Masukkan kode manual di bawah.')
        else if (!window.isSecureContext) setCamError('Kamera butuh HTTPS. Masukkan kode manual di bawah.')
        else setCamError('Kamera tidak tersedia. Masukkan kode manual di bawah.')
      })
    } catch {
      if (mounted) setCamError('Kamera tidak bisa dimulai. Masukkan kode manual di bawah.')
    }
    return () => {
      mounted = false
      if (qr && qr.isScanning) {
        try {
          qr.stop().then(() => qr.clear()).catch(() => {})
        } catch {}
      }
    }
  }, [camError])

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-ink/85 backdrop-blur-sm">
      <div className="relative w-full max-w-[430px] flex flex-col bg-card rounded-t-3xl sm:rounded-3xl mt-auto sm:my-auto sm:max-h-[88dvh] overflow-hidden shadow-2xl sb-safe-bottom">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-alabaster">
          <div>
            <h2 className="text-base font-extrabold text-ink">Pindai Kupon QR</h2>
            <p className="text-xs text-stone">Arahkan kamera ke QR kupon warga</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Tutup scanner"
            className="w-10 h-10 rounded-full bg-card border border-border text-stone flex items-center justify-center active:scale-95"
          >
            <X size={18} />
          </button>
        </div>

        {/* Viewport */}
        <div className="flex-1 flex flex-col items-center justify-center p-6 bg-alabaster/60">
          {sessionEnded ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 bg-ink/85 backdrop-blur-sm w-full">
              <div className="mb-4 w-16 h-16 rounded-full bg-kunyit/10 flex items-center justify-center text-kunyit">
                <svg className="w-8 h-8 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
              </div>
              <p className="text-base font-extrabold text-ink mb-1">Sesi Sudah Selesai</p>
              <p className="text-sm text-ink/70 mb-8 max-w-[240px] mx-auto text-center leading-relaxed">
                Acara pembagian porsi telah berakhir. Kupon warga tidak lagi berlaku untuk sesi ini.
              </p>
              <button
                onClick={() => { setSessionEnded(false); setErrorMsg(null) }}
                className="min-h-[46px] px-6 rounded-xl bg-kunyit text-white font-bold active:scale-95"
              >
                Kembali
              </button>
            </div>
          ) : (!camError ? (
            <div className="relative aspect-square w-full max-w-[300px] mx-auto overflow-hidden rounded-2xl bg-stone-900 border border-border shadow-lg">
              <div id="sb-reader" className="sb-qr-reader w-full h-full" />
              
              {/* Sudut viewfinder di atas feed full-bleed */}
              <div className="pointer-events-none absolute inset-0 z-10">
                <span className="sb-viewfinder-corner top-left" />
                <span className="sb-viewfinder-corner top-right" />
                <span className="sb-viewfinder-corner bottom-left" />
                <span className="sb-viewfinder-corner bottom-right" />
              </div>
            </div>
          ) : (
            <div className="text-center text-stone px-4 py-8 bg-card rounded-2xl border border-border w-full">
              <CameraOff size={32} className="mx-auto mb-2 text-kunyit" />
              <p className="text-xs text-ink font-bold mb-1">Kamera Tidak Aktif</p>
              <p className="text-xs text-stone">{camError}</p>
            </div>
          ))}

          {/* Manual input fallback */}
          <div className="w-full mt-6">
            <label className="block text-xs font-bold text-stone mb-1.5">Atau masukkan kode kupon manual</label>
            <div className="flex gap-2">
              <input
                value={manual}
                onChange={(e) => setManual(e.target.value)}
                placeholder="SBG-XXXX"
                className="flex-1 min-h-[46px] rounded-xl bg-card border border-border text-ink placeholder:text-stone/50 px-4 font-mono tracking-widest uppercase text-sm outline-none focus:border-pandan"
              />
              <button
                onClick={() => manual.trim() && doVerify(manual)}
                className="min-h-[46px] px-4 rounded-xl bg-pandan text-white text-xs font-bold active:scale-95 shadow-sm"
              >
                Verifikasi
              </button>
            </div>
            {errorMsg && (
              <div className="mt-3 text-xs text-center bg-kunyit/10 border border-kunyit/20 rounded-xl p-2.5 text-kunyit font-bold">
                {errorMsg}
              </div>
            )}
          </div>
        </div>

        {/* Success Stamp Overlay */}
        <AnimatePresence>
          {result && result.ok && (
            <motion.div
              className="absolute inset-0 bg-ink/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 z-50 text-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <motion.div
                initial={{ scale: 0.6, rotate: -15, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 20 }}
                className="bg-card border border-border rounded-3xl p-6 shadow-2xl max-w-[280px] w-full flex flex-col items-center"
              >
                <VerifiedStampSvg size={84} animate />
                <h3 className="text-base font-extrabold text-ink mt-3">Kupon Berhasil Ditukar</h3>
                <p className="text-xs text-stone mt-1">Porsi tercatat untuk warga.</p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

      </div>
    </div>
  )
}
