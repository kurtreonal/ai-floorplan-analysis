import { useCallback, useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { fetchProject, ProjectApiError } from '../../api/projects.js'

function problem(error) {
  if (error instanceof ProjectApiError) {
    if (error.status === 401) { window.location.replace('#/signin?reason=session-expired'); return null }
    if (error.status === 403) return 'You do not have access to this project.'
    if (error.status === 404) return 'The requested project was not found.'
    if (error.status === 422) return 'The project address is invalid.'
    if (error.status === 503) return 'Project details are temporarily unavailable.'
  }
  return 'We could not load this project. Please try again.'
}

/** The money part of a project. A part that can't be read is null, and only its own tab says so. */
export async function loadCosts(projectId, admin, signal) {
  const read = path => workflowRequest(`/projects/${projectId}/${path}`, { signal }).catch(() => null)
  const [bids, quotations, decisions] = await Promise.all([admin ? read('bid-finalizations') : null, read('quotations'), read('client-decisions')])
  return { bids: Array.isArray(bids?.finalizations) ? bids : null, quotations: Array.isArray(quotations) ? quotations : null, decisions: Array.isArray(decisions) ? decisions : null }
}

/** Its stage and history, or null when they can't be read. */
export async function loadWorkflow(projectId, signal) {
  const workflow = await workflowRequest(`/projects/${projectId}/workflow`, { signal }).catch(() => null)
  return Array.isArray(workflow?.history) ? workflow : null
}

/** The project, its stage and history, and its costs. `reload` keeps the page as it is until the new answer is in. */
export function useProjectPage(projectId, role) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(projectId ? null : 'The project address is invalid.')
  const request = useRef(null)
  const reload = useCallback(async () => {
    request.current?.abort()
    const controller = request.current = new AbortController(), { signal } = controller
    try {
      const project = await fetchProject(projectId, { signal })
      const [workflow, costs] = await Promise.all([loadWorkflow(projectId, signal), loadCosts(projectId, role === 'ADMIN', signal)])
      if (!signal.aborted) { setData({ project, workflow, costs }); setError(null) }
    } catch (failure) {
      if (signal.aborted || failure.name === 'AbortError') return
      // Someone who may no longer open the project must not keep seeing it.
      if ([401, 403, 404].includes(failure.status)) setData(null)
      setError(problem(failure))
    }
  }, [projectId, role])
  useEffect(() => {
    if (projectId) reload()
    return () => request.current?.abort()
  }, [projectId, reload])
  const retry = useCallback(() => { setError(null); reload() }, [reload])
  const setProject = useCallback(project => setData(current => ({ ...current, project })), [])
  return { ...data, error, reload, retry, setProject }
}
