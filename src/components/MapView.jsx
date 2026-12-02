import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { useStore, sessionStats } from '../store'
import { mapPinHtml } from './vectors/MapPinMarkerSvg'

export default function MapView({ loc, onSelectSpot }) {
  const { sessions, spots, sessionEnded } = useStore()
  const mapRef = useRef(null)
  const groupRef = useRef(null)
  const userRef = useRef(null)
  const [map, setMap] = useState(null)

  useEffect(() => {
    if (!mapRef.current) return
    const m = L.map(mapRef.current, {
      center: loc ? [loc.lat, loc.lng] : [-6.914, 107.609],
      zoom: loc ? 15 : 14,
      zoomControl: false,
      scrollWheelZoom: false,
    })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: 'OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(m)
    groupRef.current = L.layerGroup().addTo(m)
    setMap(m)

    // Container berubah ukuran (resize, drawer, lazy load) wajib diberi tahu Leaflet.
    const invalidate = () => m.invalidateSize()
    window.addEventListener('resize', invalidate)
    // Pindah breakpoint (mobile/tablet/desktop) mengubah tinggi peta; beri jeda layout.
    const mq = window.matchMedia('(min-width: 1024px)')
    const onBreakpoint = () => setTimeout(invalidate, 150)
    mq.addEventListener('change', onBreakpoint)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(invalidate) : null
    if (ro) ro.observe(mapRef.current)

    return () => {
      window.removeEventListener('resize', invalidate)
      mq.removeEventListener('change', onBreakpoint)
      if (ro) ro.disconnect()
      m.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Titik pengguna + auto-center setiap GPS tersedia/berubah.
  useEffect(() => {
    if (!map || !loc) return
    const latlng = [loc.lat, loc.lng]
    if (userRef.current) {
      userRef.current.setLatLng(latlng)
    } else {
      userRef.current = L.circleMarker(latlng, {
        radius: 7,
        color: '#FFFDF9',
        weight: 3,
        fillColor: '#D95D24',
        fillOpacity: 1,
      })
        .addTo(map)
        .bindPopup('Lokasi kamu')
      L.circle(latlng, { radius: 120, color: '#D95D24', weight: 1, opacity: 0.35, fillOpacity: 0.08 }).addTo(map)
    }
    map.flyTo(latlng, 15, { duration: 1 })
  }, [loc, map])

  useEffect(() => {
    if (!map || !groupRef.current) return
    groupRef.current.clearLayers()

    spots.forEach((spot) => {
      const spotSessions = sessions.filter((x) => x.lat === spot.lat && x.lng === spot.lng)
      const s = spotSessions.find((x) => !sessionEnded(x) && (x.status === 'live' || x.status === 'confirmed_h1'))
      const { remaining } = s ? sessionStats(s) : { remaining: 0 }
      const status = s ? s.status : 'closed'
      const marker = L.marker([spot.lat, spot.lng], {
        icon: L.divIcon({ className: '', html: mapPinHtml(status, remaining), iconSize: [40, 52], iconAnchor: [20, 50] }),
      })
      marker.addTo(groupRef.current)
      marker.on('click', () => {
        if (s) onSelectSpot(s.id)
        map.flyTo([spot.lat, spot.lng], 16, { duration: 1 })
      })
      const esc = (txt) => String(txt || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]))
      const popupHtml = `<div class="sb-popup"><strong>${esc(spot.name)}</strong><br>${s ? esc(s.title) : 'Selesai'}<br>${s ? `Sisa: ${remaining} porsi` : 'Sesi sudah selesai'}</div>`
      marker.bindPopup(popupHtml, { className: 'sb-popup', direction: 'top', offset: [0, -12] })
    })
  }, [sessions, spots, map, onSelectSpot])

  return <div id="sb-map" className="w-full h-[300px] md:h-[360px] lg:h-[calc(100dvh-8rem)]" ref={mapRef} />
}
