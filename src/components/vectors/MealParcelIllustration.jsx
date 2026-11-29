export default function MealParcelIllustration({ className = '', compact = false }) {
  const vb = compact ? '0 0 180 90' : '0 0 360 180'
  return (
    <svg viewBox={vb} className={className} fill="none" aria-hidden="true" role="img">
      {/* table surface */}
      <rect x="6" y={compact ? 44 : 112} width="348" height={compact ? 30 : 56} rx="10" fill="#EFE3D0" />
      {/* parcel */}
      <path
        d={compact ? 'M26 45L58 22L90 18L122 22L154 45L154 72L26 72Z' : 'M40 150L180 66L320 150Z'}
        fill={compact ? '#E8CFA8' : '#E8CFA8'}
        stroke="#B84A16"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d={compact ? 'M26 45L90 18L154 45L90 72Z' : 'M40 150L180 66L320 150Z'}
        fill={compact ? '#F6E8CF' : '#F6E8CF'}
        stroke="#B84A16"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d={compact ? 'M58 22L26 45L90 18L58 22ZM90 18L154 45L90 72Z' : 'M40 150L180 66L320 150Z'}
        stroke="#B84A16"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <path d={compact ? 'M112 38H138V46H112V38Z' : 'M150 104H210V112H150V104Z'} fill="#D95D24" />
      {/* rising steam */}
      <path className="sb-steam" d={compact ? 'M56 30q5-9 0-17q-5-8 0-16' : 'M120 58q7-12 0-24q-7-12 0-24'} stroke="#78716C" strokeWidth="2.5" strokeLinecap="round" />
      <path className="sb-steam sb-steam-delay" d={compact ? 'M78 26q5-9 0-17q-5-8 0-16' : 'M150 54q6-10 0-20q-6-10 0-20'} stroke="#78716C" strokeWidth="2.5" strokeLinecap="round" />
      <path className="sb-steam sb-steam-delay2" d={compact ? 'M122 28q5-9 0-17q-5-8 0-16' : 'M200 56q7-12 0-24q-7-12 0-24'} stroke="#78716C" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}
