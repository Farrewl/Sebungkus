import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CalendarPlus, ScanLine, ClipboardList, LogOut, ChevronDown } from 'lucide-react'

const initials = (name) =>
  String(name || 'P')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()

export default function ProfileMenu({ name, onOpen, onScan, onLogout }) {
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false) }
    const onEsc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onEsc)
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onEsc) }
  }, [open])

  const item = (Icon, label, action) => (
    <button
      onClick={() => { setOpen(false); action() }}
      className="w-full flex items-center gap-2.5 px-3 min-h-[44px] text-left text-xs font-bold text-ink hover:bg-alabaster rounded-lg"
    >
      <Icon size={16} className="text-stone shrink-0" />
      {label}
    </button>
  )

  return (
    <div className="relative" ref={boxRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Menu akun penyelenggara"
        aria-expanded={open}
        className="flex items-center gap-1 min-h-[44px] pl-1 pr-2 rounded-xl border border-border bg-card active:scale-95"
      >
        <span className="w-8 h-8 rounded-full bg-pandan text-white text-[11px] font-extrabold flex items-center justify-center tracking-wide">
          {initials(name)}
        </span>
        <ChevronDown size={14} className={`text-stone transition ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 mt-2 w-56 bg-card border border-border rounded-xl shadow-xl p-1.5 z-50"
          >
            <div className="px-3 py-2 border-b border-border/70 mb-1">
              <div className="text-[10px] text-stone">Masuk sebagai</div>
              <div className="text-xs font-extrabold text-ink truncate">{name}</div>
            </div>
            {item(CalendarPlus, 'Buat Jadwal Bagi-Bagi', () => onOpen({ tab: 'jadwal', create: true }))}
            {item(ScanLine, 'Scan QR Kupon', onScan)}
            {item(ClipboardList, 'Rekap Sesi', () => onOpen({ tab: 'rekap' }))}
            <div className="h-px bg-border/70 my-1" />
            {item(LogOut, 'Keluar', onLogout)}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
