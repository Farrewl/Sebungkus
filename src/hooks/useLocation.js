import { useState, useEffect } from 'react'

export function useLocation() {
  const [loc, setLoc] = useState(() => {
    try {
      const saved = localStorage.getItem('sebungkus:loc')
      return saved ? JSON.parse(saved) : null
    } catch { return null }
  })
  const [error, setError] = useState(null)
  const [asking, setAsking] = useState(false)

  const ask = () => {
    if (!navigator.geolocation) return setError('Lokasi tidak didukung')
    setAsking(true)
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const d = { lat: pos.coords.latitude, lng: pos.coords.longitude, timestamp: Date.now() }
          setLoc(d)
          setError(null)
          setAsking(false)
          try { localStorage.setItem('sebungkus:loc', JSON.stringify(d)) } catch {}
        },
        (err) => { setError(err.message); setAsking(false) },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      )
    } catch {
      setError('Lokasi tidak bisa diakses di browser ini')
      setAsking(false)
    }
  }

  useEffect(() => {
    if (navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' }).then((res) => {
        if (res.state === 'granted') ask()
      }).catch(() => {})
    }
  }, [])

  return { loc, error, asking, ask }
}

export function dist(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return Infinity
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLon = (lon2 - lon1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}
