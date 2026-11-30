import { motion, AnimatePresence } from 'framer-motion'
import { Share, PlusSquare, MoreVertical, MonitorDown, X } from 'lucide-react'

export default function InstallSheet({ open, onClose, mode }) {
  const ios = mode === 'ios'

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-center items-end sm:items-center">
          <motion.div
            className="absolute inset-0 bg-ink/55"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            className="relative w-full max-w-[430px] bg-card rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 pb-[max(20px,env(safe-area-inset-bottom))] sb-safe-bottom"
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
          >
            <div className="flex items-start justify-between mb-1">
              <div>
                <h2 className="text-base font-extrabold text-ink">Pasang Sebungkus</h2>
                <p className="text-xs text-stone mt-0.5">Akses lebih cepat tanpa membuka browser.</p>
              </div>
              <button
                onClick={onClose}
                aria-label="Tutup panduan pasang"
                className="w-10 h-10 -mr-2 -mt-2 rounded-full flex items-center justify-center text-stone hover:bg-alabaster"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {ios ? (
                <>
                  <Step n={1} icon={<Share size={16} />} title="Ketuk tombol Bagikan" body="Tombol Bagikan ada di bilah bawah Safari." />
                  <Step n={2} icon={<PlusSquare size={16} />} title="Pilih Tambah ke Layar Utama" body="Gulir daftar lalu ketuk, Sebungkus muncul di layar utama." />
                </>
              ) : (
                <>
                  <Step n={1} icon={<MonitorDown size={16} />} title="Cari ikon pasang di bilah alamat" body="Chromium (Chrome, Edge, Brave) menampilkan ikon pasang di kanan bilah alamat." />
                  <Step n={2} icon={<MoreVertical size={16} />} title="Atau lewat menu browser" body="Menu Browser, lalu pilih Pasang Sebungkus / Install App." />
                </>
              )}
            </div>

            <button
              onClick={onClose}
              className="mt-5 w-full min-h-[46px] rounded-xl bg-ink text-white text-sm font-bold active:scale-[0.97]"
            >
              Mengerti
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

function Step({ n, icon, title, body }) {
  return (
    <div className="flex items-start gap-3 bg-alabaster border border-border rounded-xl px-3.5 py-3">
      <span className="w-7 h-7 rounded-full bg-card border border-border text-ink flex items-center justify-center shrink-0">
        {icon}
      </span>
      <div className="min-w-0">
        <div className="text-xs font-extrabold text-ink leading-snug">
          {n}. {title}
        </div>
        <p className="text-[11px] text-stone leading-relaxed mt-0.5">{body}</p>
      </div>
    </div>
  )
}
