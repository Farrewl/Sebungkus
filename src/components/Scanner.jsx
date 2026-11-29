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

  const doVerify = async (code) => {
    if (scanning.current) return
    scanning.current = true
    setErrorMsg(null)
    const payload = code.trim()
    const res = await redeemTicket(payload)
    setResult(res)
    if (!res.ok) {
      scanning.current = false
      setErrorMsg(res.message || 'Kupon tidak valid')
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
        { fps: 10, qrbox: { width: 220, height: 220 } },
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
        if (n === 'NotAllowedError') setCamError('Izin kamera ditolak. Gunakan input kode di bawah.')
        else if (n === 'NotFoundError') setCamError('Kamera tidak ditemukan. Gunakan input kode di bawah.')
        else if (n === 'NotReadableError') setCamError('Kamera sedang dipakai aplikasi lain. Gunakan input kode di bawah.')
        else if (!window.isSecureContext) setCamError('Kamera butuh HTTPS. Gunakan input kode di bawah.')
        else setCamError('Kamera tidak tersedia. Gunakan input kode di bawah.')
      })
    } catch {
      if (mounted) setCamError('Kamera tidak bisa dimulai. Gunakan input kode di bawah.')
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
    <div className="fixed inset-0 z-50 flex justify-center">
      <div className="absolute inset-0 bg-ink/90" onClick={onClose} />
      <div className="relative w-full max-w-[430px] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4">
          <div>
            <h2 className="text-white text-lg font-extrabold">Pindai Kupon QR</h2>
            <p className="text-white/60 text-xs">Arahkan kamera ke kupon warga</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Tutup scanner"
            className="w-11 h-11 rounded-full bg-white/10 text-white flex items-center justify-center active:scale-95"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center px-5 pb-6">
          {!camError ? (
            <div className="relative w-[270px] h-[270px]">
              <div id="sb-reader" className="w-full h-full rounded-2xl overflow-hidden [&_video]:object-cover" />
              {/* scanline pulse */}
              <motion.div
                className="pointer-events-none absolute inset-x-0 h-20 z-10"
                style={{
                  background: 'linear-gradient(to bottom, transparent, rgba(21,128,61,0.22), transparent)',
                }}
                animate={{ y: [-80, 270] }}
                transition={{ duration: 2.6, repeat: Infinity, ease: 'linear' }}
              />
              {/* corner bracket viewfinder */}
              <div className="pointer-events-none absolute inset-0">
                <span className="sb-viewfinder-corner top-left animate" />
                <span className="sb-viewfinder-corner top-right animate" />
                <span className="sb-viewfinder-corner bottom-left animate" />
                <span className="sb-viewfinder-corner bottom-right animate" />
              </div>
            </div>
          ) : (
            <div className="text-center text-white/70 px-4">
              <CameraOff size={34} className="mx-auto mb-2" />
              <p className="text-sm mb-4">{camError}</p>
            </div>
          )}

          <div className="w-full mt-6">
            <div className="flex gap-2">
              <input
                value={manual}
                onChange={(e) => setManual(e.target.value)}
                placeholder="Tempel kode kupon (SBG-...)"
                className="flex-1 min-h-[48px] rounded-xl bg-white/10 border border-white/20 text-white placeholder:text-white/40 px-4 font-mono tracking-widest uppercase"
              />
              <button
                onClick={() => manual.trim() && doVerify(manual)}
                className="min-h-[48px] px-4 rounded-xl bg-pandan text-white font-bold active:scale-95"
              >
                Verifikasi
              </button>
            </div>
            {errorMsg && (
              <div className="mt-3 text-xs text-center bg-white/10 border border-white/15 rounded-lg px-3 py-2 text-white/80">
                {errorMsg}
              </div>
            )}
          </div>
        </div>

        <AnimatePresence>
          {result && result.ok && (
            <motion.div
              className="absolute inset-0 flex items-center justify-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <motion.div
                className="absolute w-40 h-40 rounded-full bg-pandan/70"
                initial={{ scale: 0 }}
                animate={{ scale: 3 }}
                transition={{ duration: 0.6, ease: 'easeOut' }}
              />
              <motion.div
                className="relative z-10"
                initial={{ scale: 0, rotate: -30 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 300, damping: 16, delay: 0.15 }}
              >
                <VerifiedStampSvg size={96} animate />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
