import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../../components/ui/button.jsx'
import { Field, FieldDescription, FieldError, FieldLabel } from '../../components/ui/field.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { cn } from '../../lib/utils.js'
import { messageTime } from './messageDate.js'

// The parts a project conversation and a conversation with VED's office share.

/** The name of the open conversation, who is in it, and a way back to the list on a phone. */
export function ConversationHeading({ title, intro, onBack, children }) {
  const heading = useRef(null)
  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [])
  return <header>
    {onBack && <Button variant="ghost" className="mb-1 px-0 underline underline-offset-3 min-[861px]:hidden" onClick={onBack}>All messages</Button>}
    <div className="flex flex-wrap items-start justify-between gap-2.5">
      <div className="min-w-0 flex-[1_1_260px]">
        <h2 ref={heading} id="conversation-title" tabIndex={-1} className="text-[22px] leading-tight font-semibold wrap-anywhere outline-none">{title}</h2>
        <p className="mt-1 mb-0 leading-normal text-muted-foreground">{intro}</p>
      </div>
      {children}
    </div>
  </header>
}

/** Every message, oldest first, kept at the newest one. `items`: {id, who, role, at, text} */
export function MessageLog({ items, className, children }) {
  const log = useRef(null)
  const newest = items.at(-1)?.id
  useEffect(() => { if (newest && log.current) log.current.scrollTop = log.current.scrollHeight }, [newest])
  return <div ref={log} role="log" aria-label="Conversation" tabIndex={0} className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-border focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring phone:max-h-[60dvh]', className)}>
    {children}
    {!items.length && <p className="my-4 text-muted-foreground">No messages yet.</p>}
    {items.map(item => <article key={item.id} className="border-b border-border py-4 last:border-b-0">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5"><strong className="font-semibold">{item.who}</strong>{item.role && <span className="text-[15px] text-muted-foreground">{item.role}</span>}<time dateTime={item.at || undefined} className="text-[15px] text-muted-foreground">{messageTime(item.at)}</time></header>
      <p className="mt-1 mb-0 max-w-[44em] leading-normal whitespace-pre-line wrap-anywhere">{item.text}</p>
    </article>)}
  </div>
}

/** Sends one message. `send` gets the text; when it fails, the text stays in the box. A page whose one
 *  orange button is something else gives its own `label` and `hint`, and gets a quieter button. `focus`
 *  puts the keyboard in the box, again each time it changes. */
export function ReplyForm({ send, shortest = 1, onBusyChange, label, hint, focus = 0 }) {
  const id = useId(), box = useRef(null), sending = useRef(false)
  const [text, setText] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [sent, setSent] = useState(false)
  useEffect(() => { if (focus) box.current?.focus() }, [focus])
  async function submit(event) {
    event.preventDefault()
    const body = text.trim()
    if (sending.current) return
    if (body.length < shortest) { setError(body ? `Write at least ${shortest} characters.` : 'Write a message first.'); box.current.focus(); return }
    sending.current = true; setBusy(true); setSent(false); setError(''); onBusyChange?.(true)
    try { await send(body); setText(''); setSent(true) }
    catch (failure) { setError(failure.message) }
    finally { sending.current = false; setBusy(false); onBusyChange?.(false) }
  }
  return <form onSubmit={submit} noValidate>
    <Field>
      <FieldLabel htmlFor={id}>{label || 'Your reply'}</FieldLabel>
      <Textarea ref={box} id={id} rows={3} maxLength={2000} value={text} readOnly={busy} aria-invalid={Boolean(error) || undefined} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`} onChange={event => { setText(event.target.value); setError(''); setSent(false) }}/>
      <FieldDescription id={`${id}-hint`}>{hint && `${hint} `}You cannot edit or delete a message after you send it.</FieldDescription>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
    {label ? <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-2"><Button type="submit" variant="outline" aria-disabled={busy || undefined}>{busy ? 'Sending…' : 'Send message'}</Button><span role="status" className="font-semibold text-success">{sent && 'Message sent.'}</span></div>
      : <Button type="submit" className="mt-3" aria-disabled={busy || undefined}>{busy ? 'Sending…' : 'Send'}</Button>}
  </form>
}
