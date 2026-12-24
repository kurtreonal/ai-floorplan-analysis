import { useCallback, useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { Skeleton } from '../../components/ui/skeleton.jsx'
import { getProjectHref } from '../../routes/projectRoutes.js'
import { PartHeading } from '../projects/PartHeading.jsx'
import { ConversationHeading, MessageLog, ReplyForm } from './Conversation.jsx'

const ROLES = { ADMIN: 'VED admin', DESIGNER: 'Designer', CLIENT: 'Client' }

// The newest page joins what is already loaded, unless so many messages arrived that they no
// longer connect; then the conversation starts again from the newest page.
function withNewest(current, page) {
  const newest = current?.items.at(-1)?.id
  if (!current || !page.items.length || (page.next_before && newest < page.items[0].id)) return page
  return { ...page, items: [...current.items.filter(item => item.id < page.items[0].id), ...page.items], next_before: current.next_before }
}

/** One project's messages. On the Messages page it also has a heading; in the plan editor a dialog names it.
 *  `beside`: on a Client's project page, the box to write in stands beside the conversation. */
export function ProjectMessagesPanel({ projectId, onRead, onSent, onBusyChange, heading = false, linkToProject = false, onBack, beside = false, focus }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [older, setOlder] = useState(false)
  const marked = useRef(0), attempt = useRef(null)
  const url = `/projects/${projectId}/messages`
  const load = useCallback(async signal => {
    try {
      const page = await workflowRequest(url, { signal })
      if (signal?.aborted) return
      setData(current => withNewest(current, page)); setError('')
      const last = page.items.at(-1)?.id || 0
      if (last > marked.current && page.items.some(item => !item.mine)) {
        const result = await workflowRequest('/notifications/messages/read', { method: 'POST', body: { project_id: projectId, through_id: last }, signal })
        if (signal?.aborted) return
        marked.current = last; onRead?.(result)
      }
    } catch (failure) { if (!signal?.aborted) setError(failure.message) }
  }, [url, projectId, onRead])
  useEffect(() => {
    const controller = new AbortController()
    const update = () => { if (!document.hidden) load(controller.signal) }
    queueMicrotask(() => { if (!controller.signal.aborted) load(controller.signal) })
    const timer = window.setInterval(update, 60000)
    window.addEventListener('focus', update)
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener('focus', update) }
  }, [load])

  async function loadOlder() {
    if (older) return
    setOlder(true); setError('')
    try {
      const page = await workflowRequest(`${url}?before=${data.next_before}`)
      setData(current => ({ ...current, items: [...page.items, ...current.items], next_before: page.next_before }))
    } catch (failure) { setError(failure.message) } finally { setOlder(false) }
  }
  async function send(body) {
    // A retry of the same text keeps its id, so a lost answer can't post it twice.
    if (attempt.current?.body !== body) attempt.current = { body, request_id: crypto.randomUUID() }
    const sent = await workflowRequest(url, { method: 'POST', body: attempt.current })
    attempt.current = null
    setData(current => current.items.some(item => item.id === sent.id) ? current : { ...current, items: [...current.items, sent] })
    load(); onSent?.()
  }

  if (!data) return error ? <div><p role="alert">{error}</p><Button variant="outline" onClick={() => { setError(''); load() }}>Try again</Button></div>
    : <Loading label="Loading messages…" className="flex-1"><Skeleton className="h-16 w-3/5"/><Skeleton className="h-16 w-1/2 self-end"/><Skeleton className="h-16 w-2/3"/></Loading>
  const { client, designer } = data.participants
  const people = `${client ? `${client} (client)` : 'no client yet'} and ${designer ? `${designer} (designer)` : 'no designer yet'}`
  const log = <MessageLog className={beside ? 'mt-1.5 max-h-[60dvh] border-t-0' : undefined} items={data.items.map(item => ({ id: item.id, who: item.mine ? 'You' : item.sender_name, role: !item.mine && ROLES[item.sender_role] !== item.sender_name && ROLES[item.sender_role], at: item.created_at, text: item.body }))}>
    {data.next_before && <Button variant="outline" size="sm" className="mt-4" disabled={older} onClick={loadOlder}>{older ? 'Loading…' : 'Show older messages'}</Button>}
  </MessageLog>
  const problem = error && <p role="alert" className="m-0 text-destructive">{error}</p>
  const closed = <p role="note" className="m-0">Project messages need Admin setup before they can be used.</p>
  if (beside) return <div className="grid grid-cols-2 items-start gap-x-14 gap-y-7 max-[1080px]:grid-cols-1">
    <section aria-labelledby="messages-title" className="min-w-0"><PartHeading id="messages-title" title="Messages"/>{log}</section>
    <div className="flex min-w-0 flex-col gap-3">{problem}{data.writable ? <ReplyForm send={send} onBusyChange={onBusyChange} focus={focus} label="Write to VED" hint={designer ? `VED and ${designer} can read this.` : 'VED reads this.'}/> : closed}</div>
  </div>
  return <>
    {heading ? <ConversationHeading title={data.project_name} intro={`Project with ${people}`} onBack={onBack}>{linkToProject && <Button asChild variant="outline"><a href={getProjectHref(projectId)}>Open the project</a></Button>}</ConversationHeading>
      : <p className="m-0 text-muted-foreground">With {people}</p>}
    {log}
    {problem}
    {data.writable ? <ReplyForm send={send} onBusyChange={onBusyChange}/> : closed}
  </>
}
