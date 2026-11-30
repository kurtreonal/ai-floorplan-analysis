import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { canonicalLoopbackUrl } from './api/loopbackOrigin.js'

const canonicalUrl = canonicalLoopbackUrl(window.location.href, import.meta.env.VITE_API_BASE_URL?.trim())

if (canonicalUrl) {
  window.location.replace(canonicalUrl)
} else {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
