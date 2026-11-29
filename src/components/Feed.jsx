import { motion } from 'framer-motion'
import { useStore } from '../store'
import { dist } from '../hooks/useLocation'
import SpotCard from './SpotCard'
import EmptyPlateIllustration from './vectors/EmptyPlateIllustration'

const cardVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', stiffness: 300, damping: 22, staggerChildren: 0.08 },
  },
}

export default function Feed({ onTicket, onOpen, loc }) {
  const { sessions } = useStore()
  const list = sessions.filter((s) => s.status !== 'closed')
  if (loc) list.sort((a, b) => dist(loc.lat, loc.lng, a.lat, a.lng) - dist(loc.lat, loc.lng, b.lat, b.lng))
  else list.sort((a, b) => new Date(`${a.date}T${a.time}:00+07:00`).getTime() - new Date(`${b.date}T${b.time}:00+07:00`).getTime())

  return (
    <motion.div variants={cardVariants} initial="hidden" animate="visible" className="pt-1">
      {list.length === 0 ? (
        <div className="text-center py-10">
          <EmptyPlateIllustration className="w-48 mx-auto mb-3" />
          <p className="text-stone text-sm">Belum ada jamah yang dibuka.</p>
        </div>
      ) : (
        list.map((s) => (
          <SpotCard key={s.id} sessionId={s.id} onTicket={onTicket} onOpen={onOpen} loc={loc} />
        ))
      )}
    </motion.div>
  )
}
