import { motion } from 'framer-motion'

const DIGITS = '0123456789'
const ROW_H = 26

function Digit({ value }) {
  return (
    <span
      className="relative inline-block overflow-hidden align-bottom"
      style={{ height: ROW_H, width: '0.68em' }}
    >
      <motion.span
        className="block font-bold tabular-nums"
        initial={false}
        animate={{ y: -value * ROW_H }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      >
        {DIGITS.split('').map((d) => (
          <span key={d} className="block" style={{ height: ROW_H, lineHeight: `${ROW_H}px` }}>
            {d}
          </span>
        ))}
      </motion.span>
    </span>
  )
}

export function RollNumber({ value, className = '' }) {
  return (
    <span className={['inline-flex', className].filter(Boolean).join(' ')}>
      {String(Math.max(0, value)).split('').map((d, i) => (
        <Digit key={i} value={Number(d)} />
      ))}
    </span>
  )
}
