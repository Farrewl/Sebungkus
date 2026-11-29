export default function TicketOrnamentSvg({ className = '' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 100 14"
      width="100%"
      height="14"
      fill="none"
      aria-hidden="true"
      aria-label="Perforated voucher ornament divider"
    >
      <path
        d="M0 7 H100"
        stroke="#E7E0D5"
        strokeWidth="2"
        strokeDasharray="0.3 6"
        strokeLinecap="round"
      />
      {/* corner perforations */}
      <circle cx="2" cy="7" r="1.2" fill="#78716C" />
      <circle cx="98" cy="7" r="1.2" fill="#78716C" />
    </svg>
  )
}
