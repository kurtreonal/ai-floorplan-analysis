import { useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { Skeleton } from '../../components/ui/skeleton.jsx'
import { ConversationHeading, MessageLog, ReplyForm } from './Conversation.jsx'

const ROLES = { admin: 'VED admin', designer: 'designer', client: 'client', landing: 'website visitor' }

/** A conversation with VED's office: from an account, or from a visitor through the home page. */
export function OfficeConversation({ id, user, onRead, onBack }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [attempt, setAttempt] = useState(0)
  const read = useRef(onRead)
  useEffect(() => { read.current = onRead })
  useEffect(() => {
    let active = true
    // Opening it marks it as read. The minute check brings replies that arrive while it is open.
    const load = () => workflowRequest(`/contact/${id}/read`, { method: 'POST' })
      .then(result => { if (active) { setData(result); setError(''); read.current?.() } }, failure => { if (active) setError(failure.message) })
    const update = () => { if (!document.hidden) load() }
    load()
    const timer = window.setInterval(update, 60000)
    window.addEventListener('focus', update)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', update) }
  }, [id, attempt])
  async function send(message) {
    setData(await workflowRequest(`/contact/${id}/reply`, { method: 'POST', body: { message } }))
    onRead?.()
  }

  if (!data) return error ? <div><p role="alert">{error}</p><Button variant="outline" onClick={() => { setError(''); setAttempt(count => count + 1) }}>Try again</Button></div>
    : <Loading label="Loading messages…" className="flex-1"><Skeleton className="h-16 w-3/5"/><Skeleton className="h-16 w-1/2 self-end"/><Skeleton className="h-16 w-2/3"/></Loading>
  const mine = data.sender_id === user.id
  const other = mine ? (data.recipient_id ? data.recipient_name : 'VED’s office') : `${data.sender_name} (${ROLES[data.source]})`
  return <>
    <ConversationHeading title={data.subject} intro={`With ${other}`} onBack={onBack}/>
    <MessageLog items={data.messages.map(item => ({ id: item.id, who: item.sender_id === user.id ? 'You' : item.sender_name, at: item.created_at, text: item.message }))}/>
    {error && <p role="alert" className="m-0 text-destructive">{error}</p>}
    {data.can_reply ? <ReplyForm send={send} shortest={10}/> : <div>
      <p className="mt-0 mb-3">{data.sender_name} has no account to read messages in. Answer by email.</p>
      <Button asChild><a href={`mailto:${encodeURIComponent(data.sender_email)}?subject=${encodeURIComponent(`Re: ${data.subject}`)}`}>Write an email</a></Button>
    </div>}
  </>
}
