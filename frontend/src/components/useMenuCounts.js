import { useCallback, useEffect, useState } from 'react'
import { workflowRequest } from '../api/clientWorkflow.js'

// What waits for each role: [name in the menu, address, how to count the answer].
const MESSAGES = ['messages', '/conversations', data => data.unread]
const SOURCES = {
  ADMIN: [MESSAGES,
    ['reviews', '/admin/draft-submissions', rows => rows.filter(row => row.status === 'submitted').length],
    ['people', '/admin/signup-requests', rows => rows.filter(row => row.status === 'pending').length]],
}

/** Ask for new counts after something was read, reviewed or opened. */
export function refreshMenuCounts() { window.dispatchEvent(new Event('ved:counts-changed')) }

/** The numbers beside the menu items, checked each minute while the page is visible. */
export function useMenuCounts(role) {
  const [counts, setCounts] = useState({})
  const load = useCallback(signal => (SOURCES[role] || [MESSAGES]).forEach(([name, path, count]) => {
    // A number that can't be read stays as it was; its own page shows the problem.
    workflowRequest(path, { signal }).then(data => { if (!signal.aborted) setCounts(current => ({ ...current, [name]: count(data) || 0 })) }).catch(() => {})
  }), [role])
  useEffect(() => {
    const controller = new AbortController()
    const update = () => { if (!document.hidden) load(controller.signal) }
    queueMicrotask(() => { if (!controller.signal.aborted) load(controller.signal) })
    const timer = window.setInterval(update, 60000)
    for (const event of ['focus', 'ved:counts-changed', 'ved:accounts-changed']) window.addEventListener(event, update)
    return () => {
      controller.abort(); window.clearInterval(timer)
      for (const event of ['focus', 'ved:counts-changed', 'ved:accounts-changed']) window.removeEventListener(event, update)
    }
  }, [load])
  return counts
}
