import { useEffect, useRef } from 'react'

// Cloudflare Turnstile. Kalau VITE_TURNSTILE_SITE_KEY kosong, komponen render null
// dan onSubmit harus tetap jalan tanpa token.
export const TURNSTILE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || ''
const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

let scriptPromise = null
function loadScript() {
  if (!TURNSTILE_KEY) return Promise.resolve(null)
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = SRC
      s.async = true
      s.defer = true
      s.onload = () => resolve(window.turnstile)
      s.onerror = () => reject(new Error('Turnstile gagal dimuat'))
      document.head.appendChild(s)
    })
  }
  return scriptPromise
}

export default function Turnstile({ onToken }) {
  const ref = useRef(null)
  const widgetId = useRef(null)

  useEffect(() => {
    if (!TURNSTILE_KEY) return
    let cancelled = false

    loadScript()
      .then((ts) => {
        if (cancelled || !ts || !ref.current || widgetId.current) return
        widgetId.current = ts.render(ref.current, {
          sitekey: TURNSTILE_KEY,
          theme: 'light',
          language: 'id',
          callback: (token) => onToken(token),
          'expired-callback': () => onToken(null),
          'error-callback': () => onToken(null),
        })
      })
      .catch(() => onToken(null))

    return () => {
      cancelled = true
      if (window.turnstile && widgetId.current) {
        try { window.turnstile.remove(widgetId.current) } catch { /* widget sudah lepas */ }
      }
      widgetId.current = null
    }
  }, [onToken])

  if (!TURNSTILE_KEY) return null
  return <div ref={ref} className="mb-3 min-h-[65px]" />
}
