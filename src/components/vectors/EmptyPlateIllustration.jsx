export default function EmptyPlateIllustration({ className = '' }) {
  return (
    <svg viewBox="0 0 160 120" className={className} fill="none" aria-hidden="true" role="img" aria-label="Plate illustration">
      {/* table shadow */}
      <ellipse cx="80" cy="99" rx="44" ry="6" fill="#EFE3D0" />
      {/* ceramic plate */}
      <ellipse cx="80" cy="69" rx="47" ry="33" fill="#F6F0E6" stroke="#78716C" strokeWidth="2" />
      <ellipse cx="80" cy="69" rx="38" ry="26" fill="none" stroke="#E0D5C7" strokeWidth="1.5" />
      {/* delicate inner geometric arc */}
      <path d="M62 69C62 56 70 49 80 49C90 49 98 56 98 69" stroke="#D9CBB8" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="80" cy="61" r="2.2" fill="#D95D24" />
      <circle cx="64" cy="62" r="1.6" fill="#B45309" />
      <circle cx="96" cy="62" r="1.6" fill="#15803D" />
      {/* botanical sprig resting on the plate */}
      <path d="M92 52C100 46 108 44 116 44" stroke="#15803D" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M100 47C99 40 101 36 106 32C106 40 104 45 100 47Z" fill="#DCEDDE" stroke="#15803D" strokeWidth="1.25" strokeLinejoin="round" />
      <path d="M108 44C112 39 118 38 124 39C120 44 114 46 108 44Z" fill="#DCEDDE" stroke="#15803D" strokeWidth="1.25" strokeLinejoin="round" />
      <path d="M86 56C83 50 84 46 88 42C90 48 89 53 86 56Z" fill="#DCEDDE" stroke="#15803D" strokeWidth="1.25" strokeLinejoin="round" />
      {/* folded napkin corner */}
      <path d="M40 82L52 82L52 94L40 94V82Z" fill="#E7E0D5" stroke="#B8A99A" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}
