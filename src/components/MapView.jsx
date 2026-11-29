import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { useStore, sessionStats } from '../store'
import { mapPinHtml } from './vectors/MapPinMarkerSvg'

export default function MapView({ onSelectSpot }) {
  const { sessions, spots } = useStore()
  const mapRef = useRef(null)
  const [map, setMap] = useState(null)

  useEffect(() => {
    if (!mapRef.current) return
    const m = L.map(mapRef.current, {
      center: [-6.914, 107.609],
      zoom: 14,
      zoomControl: false,
      scrollWheelZoom: false,
    })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(m)
    setMap(m)
    window.__sbResizeHandler = () => m.invalidateSize()
    window.addEventListener('resize', window.__sbResizeHandler)
    return () => { window.removeEventListener('resize', window.__sbResizeHandler); m.remove() }
  }, [])

  useEffect(() => {
    if (!map) return
    map.eachLayer((layer) => {
      if (layer instanceof L.TileLayer) return
      map.removeLayer(layer)
    })

    spots.forEach((spot) => {
      const spotSessions = sessions.filter((x) => x.lat === spot.lat && x.lng === spot.lng)
      const s = spotSessions.find((x) => x.status === 'live' || x.status === 'confirmed')
      const { remaining } = s ? sessionStats(s) : { remaining: 0 }
      const status = s ? s.status : 'closed'
      const marker = L.marker([spot.lat, spot.lng], {
        icon: L.divIcon({ className: '', html: mapPinHtml(status, remaining), iconSize: [40, 52], iconAnchor: [20, 50] }),
      })
      marker.addTo(map)
      marker.on('click', () => {
        onSelectSpot(s ? s.id : null)
        map.flyTo([spot.lat, spot.lng], 16, { duration: 1 })
      })
      marker.bindPopup(
        `<div class="sb-popup"><strong>${spot.name}</strong><br>${s ? s.title : '—'}<br>Sisa: ${remaining} porsi</div>`,
        { className: 'sb-popup', direction: 'top', offset: [0, -12] },
      )
    })
  }, [sessions, map])

  return <div id="sb-map" className="w-full h-[300px]" ref={mapRef} />
}
