import { useEffect, useState } from 'react'

export function usePWA() {
  const [prompt, setPrompt] = useState(null)
  const [standalone, setStandalone] = useState(false)
  const [isIos, setIsIos] = useState(false)

  useEffect(() => {
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone
    setStandalone(isStandalone)

    // iPadOS pakai desktop UA (MacIntel) tapi punya layar sentuh.
const ipadDesktop = /MacIntel/.test(navigator.platform) && navigator.maxTouchPoints > 1
const ios = (/iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream) || ipadDesktop
    setIsIos(ios)

    const handler = (e) => {
      e.preventDefault()
      setPrompt(e)
    }

    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const install = async () => {
    if (standalone) return 'installed'
    if (prompt) {
      prompt.prompt()
      const { outcome } = await prompt.userChoice
      if (outcome === 'accepted') {
        setPrompt(null)
        return 'native-accepted'
      }
      return 'native-dismissed'
    }
    if (isIos) return 'ios'
    return 'manual'
  }

  return { install, standalone, isIos, canPrompt: !!prompt }
}
