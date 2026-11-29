import { useCallback, useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { adminMaterialCatalog } from '../../api/materialPrices.js'
import { fetchSymbolLegends } from '../../api/symbolLegends.js'
import { applicationDefaults } from '../../api/applicationDefaults.js'

const sources = [
  ['accounts', 'People', signal => workflowRequest('/admin/accounts', { signal })],
  ['proposals', 'Proposal reviews', signal => workflowRequest('/admin/draft-submissions', { signal })],
  ['activity', 'Activity', signal => workflowRequest('/admin/activity', { signal })],
  ['inbox', 'Contact inbox', signal => workflowRequest('/contact', { signal })],
  ['materials', 'Material catalog', signal => adminMaterialCatalog({ signal })],
  ['legends', 'Device legends', signal => fetchSymbolLegends({ signal })],
  ['defaults', 'Shared defaults', signal => applicationDefaults(null, signal)],
]

export function useAdminOverview() {
  const [resources, setResources] = useState({})
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [updatedAt, setUpdatedAt] = useState(null)
  const refresh = useCallback(() => setRevision(current => current + 1), [])
  useEffect(() => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    let mounted = true
    queueMicrotask(async () => {
      if (!mounted) return
      setLoading(true)
      const results = await Promise.allSettled(sources.map(async ([key, label, read]) => {
        const data = await read(controller.signal)
        if (key === 'inbox' ? !Array.isArray(data?.items) : key === 'defaults' ? !data?.settings : !Array.isArray(data)) throw new Error(`${label} is unavailable.`)
        return data
      }))
      if (!mounted) return
      setResources(Object.fromEntries(results.map((result, index) => [sources[index][0], {
        label: sources[index][1], status: result.status === 'fulfilled' ? 'ready' : 'error',
        data: result.status === 'fulfilled' ? result.value : null,
      }])))
      setUpdatedAt(new Date()); setLoading(false); clearTimeout(timeout)
    })
    return () => { mounted = false; controller.abort(); clearTimeout(timeout) }
  }, [revision])
  useEffect(() => {
    window.addEventListener('ved:accounts-changed', refresh)
    window.addEventListener('ved:contact-changed', refresh)
    return () => {
      window.removeEventListener('ved:accounts-changed', refresh)
      window.removeEventListener('ved:contact-changed', refresh)
    }
  }, [refresh])
  return { resources, loading, updatedAt, refresh }
}
