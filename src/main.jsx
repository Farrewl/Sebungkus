import { Component } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import App from './App'

import './index.css'


if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      window.swRegistration = reg
      reg.onupdatefound = () => {
        const sw = reg.installing
        if (sw) sw.onstatechange = () => { if (sw.state === 'installed' && navigator.serviceWorker.controller) window.dispatchEvent(new Event('app_update')) }
      }
    }).catch(() => {})
  })
}

// Global chunk error recovery
window.addEventListener('vite:preloadError', () => window.location.reload())
window.addEventListener('error', (e) => { if (e.message?.includes('ChunkLoadError')) window.location.reload() }, true)

class ErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }

  // Pulihkan diri: buang Service Worker + cache lama, lalu muat ulang.
  handleReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations()
        await Promise.all(regs.map((r) => r.unregister()))
      }
    } catch {}
    try {
      if ('caches' in window) {
        const keys = await caches.keys()
        await Promise.all(keys.map((k) => caches.delete(k)))
      }
    } catch {}
    window.location.reload()
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="min-h-[100dvh] max-w-[430px] mx-auto flex items-center justify-center bg-alabaster p-6 text-center">
        <div>
          <h2 className="text-base font-extrabold text-ink mb-2">Aplikasi gagal dimuat</h2>
          <p className="text-xs text-stone mb-4">Muat ulang halaman. Kalau masih gagal, periksa koneksi lalu coba lagi.</p>
          <button onClick={this.handleReload} className="min-h-[44px] px-4 rounded-xl bg-ink text-white text-xs font-bold">Muat Ulang</button>
          {this.state.error?.message && (
            <p className="text-[10px] text-stone/70 mt-3 font-mono break-words leading-relaxed">
              {this.state.error.message}
            </p>
          )}
        </div>
      </div>
    )
  }
}

createRoot(document.getElementById('root')).render(
  <MotionConfig reducedMotion="user">
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </MotionConfig>,
)
