import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { AccountDialog } from '../settings/AccountDialog.jsx'
import { ProjectMessagesPanel } from './ProjectMessagesPanel.jsx'
import { ProjectMessagesContext } from './projectMessagesContext.js'

const NONE = { total: 0, projects: [] }

// T5.1 (panel item S5): one unread poll and one dialog for the whole workspace, so messages
// open from the bell or a project without leaving the page.
export function ProjectMessagesProvider({ children }) {
  const [unread, setUnread] = useState(NONE), [error, setError] = useState('')
  const [project, setProject] = useState(null), [busy, setBusy] = useState(false)
  const sequence = useRef(0)
  const apply = useCallback(result => { ++sequence.current; setUnread(result); setError('') }, [])
  const refresh = useCallback(async signal => {
    const request = ++sequence.current
    try {
      const result = await workflowRequest('/notifications/messages', { signal })
      if (!signal?.aborted && request === sequence.current) { setUnread(result?.projects ? result : NONE); setError('') }
    } catch (failure) { if (!signal?.aborted && request === sequence.current) setError(failure.message) }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    const update = () => { if (!document.hidden) refresh(controller.signal) }
    queueMicrotask(() => { if (!controller.signal.aborted) refresh(controller.signal) })
    const timer = window.setInterval(update, 60000)
    window.addEventListener('focus', update); document.addEventListener('visibilitychange', update)
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update) }
  }, [refresh])
  const value = useMemo(() => ({ ...unread, error, refresh: () => refresh(), open: setProject }), [unread, error, refresh])
  return <ProjectMessagesContext.Provider value={value}>
    {children}
    {project && <AccountDialog title={`Project messages · ${project.name}`} description="Only the Client, VED Admin and the assigned Designer can read these messages." className="project-messages-dialog" busy={busy} onClose={() => { setProject(null); refresh() }}>
      <ProjectMessagesPanel key={project.id} projectId={project.id} onRead={apply} onBusyChange={setBusy}/>
    </AccountDialog>}
  </ProjectMessagesContext.Provider>
}
