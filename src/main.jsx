import { Component } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import App from './App'
import './index.css'

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
}

class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="min-h-[100dvh] max-w-[430px] mx-auto flex items-center justify-center bg-alabaster p-6 text-center">
        <div>
          <h2 className="text-base font-extrabold text-ink mb-2">Aplikasi gagal dimuat</h2>
          <p className="text-xs text-stone mb-4">Muat ulang halaman. Kalau masih gagal, periksa koneksi lalu coba lagi.</p>
          <button
            onClick={() => window.location.reload()}
            className="min-h-[44px] px-4 rounded-xl bg-ink text-white text-xs font-bold"
          >
            Muat Ulang
          </button>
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
