import { useEffect, useState, useSyncExternalStore } from 'react'
import { API_BASE_URL } from '../../api/auth.js'

const images = new Map(), subscribers = new Set()
let revision = 0
function invalidate() {
  images.clear()
  revision++
  subscribers.forEach(notify => notify())
}
function subscribe(notify) {
  if (!subscribers.size) window.addEventListener('ved:legend-artwork-changed', invalidate)
  subscribers.add(notify)
  return () => {
    subscribers.delete(notify)
    if (!subscribers.size) window.removeEventListener('ved:legend-artwork-changed', invalidate)
  }
}
function sourceImage(id) {
  if (!images.has(id)) {
    const request = typeof id === 'string' && id.startsWith('data:image/png;base64,')
      ? new Promise(resolve => { const image = new window.Image(); image.onload = () => resolve(image); image.onerror = () => resolve(null); image.src = id })
      : fetch(`${API_BASE_URL}/api/symbol-legends/${id}/glyph.png?display=transparent-v2`, { credentials: 'include', cache: 'no-cache' })
      .then(response => response.ok ? response.blob() : null)
      .then(blob => blob && new Promise(resolve => {
        const reader = new FileReader()
        reader.onerror = () => resolve(null)
        reader.onload = () => {
          const image = new window.Image()
          image.onload = () => resolve(image)
          image.onerror = () => resolve(null)
          image.src = reader.result
        }
        reader.readAsDataURL(blob)
      })).catch(() => null)
    images.set(id, request)
    request.then(image => { if (!image && images.get(id) === request) images.delete(id) })
  }
  return images.get(id)
}

export function useLegendArtwork(legendId, artworkSrc = null) {
  const key = typeof artworkSrc === 'string' && artworkSrc.startsWith('data:image/png;base64,') ? artworkSrc : legendId
  const version = useSyncExternalStore(subscribe, () => revision, () => 0)
  const [loaded, setLoaded] = useState(null)
  useEffect(() => {
    let active = true
    if (key) sourceImage(key).then(image => {
      if (active) setLoaded({ id: key, version, image })
    })
    return () => { active = false }
  }, [key, version])
  // No legend chosen means nothing is loaded; never read a version from null.
  const current = loaded && loaded.id === key && loaded.version === version ? loaded : null
  return { image: current?.image || null, status: !key || current && !current.image ? 'unavailable' : current ? 'ready' : 'loading' }
}
