import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { refreshMenuCounts } from '../../components/useMenuCounts.js'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx'
import { ProjectMessagesPanel } from './ProjectMessagesPanel.jsx'
import { ProjectMessagesContext } from './projectMessagesContext.js'

const NONE = { total: 0, projects: [] }

// T5.1 (panel item S5): one unread check for the whole workspace. Messages have their own page;
// the dialog here is for the plan editor, where a designer reads them without leaving the plan.
export function ProjectMessagesProvider({ children }) {
  const [unread, setUnread] = useState(NONE), [error, setError] = useState('')
  const [project, setProject] = useState(null), [busy, setBusy] = useState(false)
  const sequence = useRef(0)
  const apply = useCallback(result => { ++sequence.current; setUnread(result); setError('') }, [])
  const read = useCallback(result => { apply(result); refreshMenuCounts() }, [apply])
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
  const value = useMemo(() => ({ ...unread, error, apply, refresh: () => refresh(), open: setProject }), [unread, error, apply, refresh])
  return <ProjectMessagesContext.Provider value={value}>
    {children}
    {project && <Dialog open onOpenChange={open => { if (!open && !busy) { setProject(null); refresh() } }}>
      <DialogContent className="flex max-w-180 flex-col gap-4 overflow-hidden">
        <DialogTitle>{project.name}</DialogTitle>
        <DialogDescription className="-mt-3 text-muted-foreground">The client, the assigned designer and VED can read this conversation.</DialogDescription>
        <ProjectMessagesPanel key={project.id} projectId={project.id} onRead={read} onBusyChange={setBusy}/>
      </DialogContent>
    </Dialog>}
  </ProjectMessagesContext.Provider>
}
