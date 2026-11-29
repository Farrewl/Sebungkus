export function mapPinHtml(status, count = 0) {
  const fill = status === 'live' ? '#D95D24' : status === 'confirmed' ? '#B45309' : '#78716C'
  const inner =
    status === 'live'
      ? `<circle cx="20" cy="18" r="7.5" fill="#FFFDF9" stroke="${fill}" strokeWidth="2" />`
      : status === 'confirmed'
        ? `<g><circle cx="20" cy="12.5" r="5.5" fill="${fill}"/><path d="M20 9.8V15M20 12.5L16.2 16.2" stroke="#FAF7F2" strokeWidth="1.5" strokeLinecap="round" /></g>`
        : `<circle cx="20" cy="18" r="8" fill="${fill}" /><circle cx="20" cy="18" r="3" fill="#FFFDF9" />`

  const pulses =
    status === 'live'
      ? `<g class="sb-pulse"><circle cx="20" cy="18" r="7.5" fill="none" stroke="${fill}" strokeWidth="2" /></g><g class="sb-pulse sb-pulse-d2"><circle cx="20" cy="18" r="7.5" fill="none" stroke="${fill}" strokeWidth="2" /></g>`
      : ''

  const badge =
    status === 'live'
      ? ''
      : `<g><rect x="14" y="0" width="12" height="9" rx="2" fill="#FAF7F2" stroke="${fill}" strokeWidth="1.25" /><circle cx="20" cy="4.5" r="1.2" fill="${fill}" /><path d="M18.8 9.5V13.5H21V9.5Z" fill="${fill}" /></g>`

  const pathPart = `<path d="M20 2C11.5 2 6 7.5 6 13.5C6 23 3 28 3 35.5L3 40.5L37 40.5L37 35.5C37 28 34 23 34 13.5C34 7.5 28.5 2 20 2Z" fill="${fill}" stroke="#1C1917" strokeWidth="1.75" strokeLinejoin="round"/>`
  const html = `<div class="sb-pin-wrap sb-pin-${status}"><svg viewBox="0 0 40 52" width="40" height="52" xmlns="http://www.w3.org/2000/svg">${pathPart}${inner}${pulses}${badge}</svg><span class="sb-pin-count">${count}</span></div>`
  return html
}

export default function MapPinMarkerSvg({ status = 'live', count = 0, size = 40 }) {
  const fill = status === 'live' ? '#D95D24' : status === 'confirmed' ? '#B45309' : '#78716C'
  const inner =
    status === 'live' ? (
      <circle cx="20" cy="18" r="7.5" fill="#FFFDF9" stroke={fill} strokeWidth="2" />
    ) : status === 'confirmed' ? (
      <g>
        <circle cx="20" cy="12.5" r="5.5" fill={fill} />
        <path d="M20 9.8V15M20 12.5L16.2 16.2" stroke="#FAF7F2" strokeWidth="1.5" strokeLinecap="round" />
      </g>
    ) : (
      <>
        <circle cx="20" cy="18" r="8" fill={fill} />
        <circle cx="20" cy="18" r="3" fill="#FFFDF9" />
      </>
    )

  const pulses =
    status === 'live' ? (
      <>
        <g className="sb-pulse">
          <circle cx="20" cy="18" r="7.5" fill="none" stroke={fill} strokeWidth="2" />
        </g>
        <g className="sb-pulse sb-pulse-d2">
          <circle cx="20" cy="18" r="7.5" fill="none" stroke={fill} strokeWidth="2" />
        </g>
      </>
    ) : null

  const badge =
    status === 'live' ? null : (
      <g>
        <rect x="14" y="0" width="12" height="9" rx="2" fill="#FAF7F2" stroke={fill} strokeWidth="1.25" />
        <circle cx="20" cy="4.5" r="1.2" fill={fill} />
        <path d="M18.8 9.5V13.5H21V9.5Z" fill={fill} />
      </g>
    )

  return (
    <svg
      width={size}
      height={size * (52 / 40)}
      viewBox="0 0 40 52"
      fill="none"
      aria-hidden="true"
      className={`sb-pin sb-pin-${status}`}
    >
      <path
        d="M20 2C11.5 2 6 7.5 6 13.5C6 23 3 28 3 35.5L3 40.5L37 40.5L37 35.5C37 28 34 23 34 13.5C34 7.5 28.5 2 20 2Z"
        fill={fill}
        stroke="#1C1917"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      {inner}
      {pulses}
      {badge}
    </svg>
  )
}
