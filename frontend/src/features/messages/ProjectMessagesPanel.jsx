import { useCallback, useEffect, useRef, useState } from 'react'
import { Send } from 'lucide-react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import './projectMessages.css'

const ROLES = { ADMIN: 'VED Admin', DESIGNER: 'Designer', CLIENT: 'Client' }
const when = value => value ? new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''

// The newest page joins what is already loaded, unless so many messages arrived that they no
// longer connect; then the conversation starts again from the newest page.
function withNewest(current, page) {
  const newest = current?.items.at(-1)?.id
  if (!current || !page.items.length || (page.next_before && newest < page.items[0].id)) return page
  return { ...page, items: [...current.items.filter(item => item.id < page.items[0].id), ...page.items], next_before: current.next_before }
}

export function ProjectMessagesPanel({ projectId, onRead, onBusyChange }) {
  const [data, setData] = useState(null), [error, setError] = useState('')
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [older, setOlder] = useState(false)
  const list = useRef(null), marked = useRef(0), attempt = useRef(null), sending = useRef(false)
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
  const newest = data?.items.at(-1)?.id
  useEffect(() => { if (newest && list.current) list.current.scrollTop = list.current.scrollHeight }, [newest])

  async function loadOlder() {
    if (older) return
    setOlder(true); setError('')
    try {
      const page = await workflowRequest(`${url}?before=${data.next_before}`)
      setData(current => ({ ...current, items: [...page.items, ...current.items], next_before: page.next_before }))
    } catch (failure) { setError(failure.message) } finally { setOlder(false) }
  }
  async function send(event) {
    event.preventDefault()
    const body = text.trim()
    if (!body || sending.current) return
    // A retry of the same text keeps its id, so a lost answer can't post it twice.
    if (attempt.current?.body !== body) attempt.current = { body, request_id: crypto.randomUUID() }
    sending.current = true; setBusy(true); onBusyChange?.(true); setError('')
    try {
      const sent = await workflowRequest(url, { method: 'POST', body: attempt.current })
      attempt.current = null; setText('')
      setData(current => current.items.some(item => item.id === sent.id) ? current : { ...current, items: [...current.items, sent] })
      load()
    } catch (failure) { setError(failure.message) } finally { sending.current = false; setBusy(false); onBusyChange?.(false) }
  }

  if (!data) return error ? <div className="project-messages"><p role="alert">{error}</p><Button type="button" variant="outline" onClick={() => { setError(''); load() }}>Try again</Button></div>
    : <p role="status">Loading messages…</p>
  return <div className="project-messages">
    <p className="project-messages-people">Client: {data.participants.client || 'no account linked yet'} · Designer: {data.participants.designer || 'not assigned yet'}</p>
    <div className="project-messages-list" ref={list} role="log" aria-label="Messages" tabIndex={0}>
      {data.next_before && <Button type="button" variant="outline" size="sm" disabled={older} onClick={loadOlder}>{older ? 'Loading…' : 'Show older messages'}</Button>}
      {!data.items.length && <p className="project-messages-empty">No messages yet. Write the first one below.</p>}
      {data.items.map(item => <article key={item.id} className={`project-message${item.mine ? ' is-mine' : ''}`}>
        <header><strong>{item.mine ? 'You' : item.sender_name}</strong>{!item.mine && item.sender_role && ROLES[item.sender_role] !== item.sender_name && <span>{ROLES[item.sender_role]}</span>}<time dateTime={item.created_at || undefined}>{when(item.created_at)}</time></header>
        <p>{item.body}</p>
      </article>)}
    </div>
    {error && <p role="alert">{error}</p>}
    {data.writable ? <form onSubmit={send}><label>Message<textarea rows={3} maxLength={2000} value={text} disabled={busy} onChange={event => setText(event.target.value)}/></label>
      <footer><small>Messages can't be edited or deleted after sending.</small><Button type="submit" disabled={busy || !text.trim()}><Send size={16} aria-hidden="true"/>{busy ? 'Sending…' : 'Send'}</Button></footer></form>
      : <p role="note">Project messages need Admin setup before they can be used.</p>}
  </div>
}
