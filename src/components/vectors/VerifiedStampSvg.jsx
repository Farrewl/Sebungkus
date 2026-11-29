import { motion } from 'framer-motion'

export default function VerifiedStampSvg({ size = 64, animate = false }) {
  const pathD = 'M30 52 L42 64 L71 43'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      aria-label="verified stamp"
    >
      {/* scalloped outer border */}
      <circle cx="50" cy="50" r="46" fill="#FAF7F2" stroke="#15803D" strokeWidth="2.5" />
      <circle cx="50" cy="50" r="42" fill="none" stroke="#E7E0D5" strokeWidth="1.25" strokeDasharray="6 4" />
      {/* animated check path */}
      <motion.path
        d={pathD}
        initial={{ pathLength: 0 }}
        animate={{ pathLength: animate ? 1 : 0 }}
        transition={{ duration: 0.55, ease: 'easeOut' }}
        stroke="#15803D"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
