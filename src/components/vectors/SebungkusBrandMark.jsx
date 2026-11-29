export default function SebungkusBrandMark({ size = 40, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      aria-hidden="true"
      role="img"
    >
      {/* nasi bungkus parcel */}
      <path
        d="M24 4L36 9L40 20L36 35L24 40L12 35L8 20L12 9L24 4Z"
        fill="#F3E3C8"
        stroke="#B84A16"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M24 10L32 14L34 21L32 33L24 37L16 33L14 21L16 14L24 10Z"
        fill="#E8CFA8"
        stroke="#B84A16"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M21 23H27V27H21V23Z" fill="#D95D24" />
      <path
        d="M13 27C17 24 21 22 24 22C27 22 31 24 35 27"
        fill="none"
        stroke="#B84A16"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* community spark */}
      <path
        d="M33 3C34 7 37 10 41 11C37 12 34 15 33 19C32 15 29 12 25 11C29 10 32 7 33 3Z"
        fill="#B45309"
        stroke="#8a3f06"
        strokeWidth="1.25"
      />
    </svg>
  )
}
