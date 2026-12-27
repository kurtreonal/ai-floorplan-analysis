import { useEffect, useState } from 'react'
import { API_BASE_URL } from '../api/auth.js'
import { notify } from './notifications.js'
import { Button } from './ui/button.jsx'
import { Icon } from './ui/icon.jsx'

function actionMessage(path, method) {
  if (/\/auth\/|\/notifications/.test(path)) return null
  // The Admin's own pages say it themselves.
  if (/^#\/app\/(admin\/|settings)/.test(window.location.hash)) return null
  if (/\/projects\/\d+\/(?:messages|availability(?:\/\d+)?)$/.test(path)) return null
  // The Messages page shows its own notices.
  if (/\/contact(?:\/\d+\/(?:read|reply))?$/.test(path)) return null
  // The Client's pages show the result of a request, a file or a decision themselves.
  if (/\/client\/projects(?:\/|$)|\/client-decisions$/.test(path)) return null
  // The plan editor shows its auto save beside the Save button.
  if (/\/interpretation\/working-copy$/.test(path)) return null
  // A question about the plan on screen: nothing is saved.
  if (/\/interpretation\/placement-/.test(path)) return null
  // The plan's own row says that the reading stops.
  if (/\/cancel$/.test(path)) return null
  if (/\/floor-plans\/\d+\/name$/.test(path)) return 'Plan name saved.'
  if (/\/floors\/\d+$/.test(path) && method==='PATCH') return 'Floor name saved.'
  if (/\/floors$/.test(path) && method==='POST') return 'Floor added.'
  if (/\/item-assignments\/materials$/.test(path)) return 'Material choices saved.'
  if (/\/preview|\/bom\/|\/draft-preview|\/heartbeat|\/poll/.test(path)) return null
  if (/\/assignment$/.test(path)) return 'Client and designer saved.'
  if (/\/submission$/.test(path)) return 'Plan sent for review.'
  if (/\/client-pricing$/.test(path) && method === 'DELETE') return 'The client’s prices were removed.'
  // The material list says how many items got a price.
  if (/\/client-pricing\/automatic$/.test(path)) return null
  if (/\/process|\/interpretation.*jobs|\/drawing-selection/.test(path)) return 'The software is reading the plan.'
  if (/\/symbol-legends/.test(path)) return 'Symbol legend saved.'
  if (/\/prices|\/pricing|\/materials|\/assemblies/.test(path)) return 'Prices saved.'
  if (/\/measurement|\/scale|\/elevation/.test(path)) return 'Plan settings saved.'
  if (/\/reviews|\/review$/.test(path)) return 'Plan saved.'
  // The project list itself says that a project was deleted.
  if (/\/projects\/\d+$/.test(path) && method === 'DELETE') return null
  if (/\/projects(?:\/\d+)?$/.test(path)) return method === 'POST' ? 'Project created.' : 'Project details saved.'
  return 'Changes saved.'
}

export function MutationNotifications() {
  const [items, setItems] = useState([])
  useEffect(() => {
    const timers = new Set()
    const receive = event => {
      if (!event.detail?.message) return
      const id = crypto.randomUUID()
      setItems(current => [...current.slice(-2), { ...event.detail, id }])
      const timer = setTimeout(() => { setItems(current => current.filter(x => x.id !== id)); timers.delete(timer) }, 5500)
      timers.add(timer)
    }
    window.addEventListener('ved:notification', receive)
    // Observe existing API writes without altering their bodies, responses,
    // retries or per-form errors. No provider/third-party request is observed.
    const original = window.fetch
    const origin = new URL(API_BASE_URL || '/', window.location.origin).origin
    const observed = async (input, options) => {
      const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, window.location.origin)
      const method = (options?.method || input?.method || 'GET').toUpperCase()
      const message = url.origin === origin && url.pathname.startsWith('/api/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) ? actionMessage(url.pathname, method) : null
      try {
        const response = await original(input, options)
        if (message) notify(response.ok ? message : 'Changes were not saved. See the page for details.', response.ok ? 'success' : 'error')
        return response
      } catch (error) {
        if (message && error.name !== 'AbortError') notify('The connection was lost. Check your change and try again.', 'error')
        throw error
      }
    }
    window.fetch = observed
    return () => { window.removeEventListener('ved:notification', receive); timers.forEach(clearTimeout); if (window.fetch === observed) window.fetch = original }
  }, [])
  return <div aria-live="polite" aria-atomic="false" className="pointer-events-none fixed right-6 bottom-6 z-300 grid w-[min(400px,100vw-32px)] gap-2.5 phone:right-4 phone:bottom-20">
    {items.map(item => { const failed = item.kind === 'error'
      return <div key={item.id} role={failed ? 'alert' : 'status'} className="pointer-events-auto flex items-center gap-3 rounded-xl border border-border bg-popover py-1.5 pr-1.5 pl-4 text-base text-popover-foreground shadow-lg animate-in fade-in-0 slide-in-from-bottom-2 duration-200 ease-settle motion-reduce:animate-none">
        <Icon name={failed ? 'alert' : 'check'} className={failed ? 'text-destructive' : 'text-success'}/>
        <span className="min-w-0 flex-1 py-1.5">{item.message}</span>
        <Button variant="ghost" size="icon" aria-label="Close this message" onClick={() => setItems(current => current.filter(x => x.id !== item.id))}><Icon name="close"/></Button>
      </div>})}
  </div>
}
