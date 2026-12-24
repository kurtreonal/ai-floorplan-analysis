import { useEffect, useId, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { messageTime } from '../messages/messageDate.js'
import { quoted } from './projectSteps.js'

const TITLE = 'm-0 font-semibold tracking-[-.01em] wrap-anywhere outline-none'

/** Approve or reject, in place: one more question, then the answer. The server checks that this version
 *  can still be decided. `onDecided` reloads the page, with a message when VED changed something.
 *  `anchor` is the id that the next-step card jumps to. */
export function ClientDecision({ projectId, subject, item, words, anchor, onDecided }) {
  const [mode, setMode] = useState('idle'), [reason, setReason] = useState(''), [empty, setEmpty] = useState(false)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const id = useId(), title = useRef(null), box = useRef(null), moved = useRef(false)
  const { decision } = item, shown = decision ? decision.decision : mode
  useEffect(() => { if (moved.current) (shown === 'no' ? box : title).current?.focus() }, [shown])
  const go = next => () => { moved.current = true; setError(''); setEmpty(false); setMode(next) }

  async function answer(event, verdict) {
    event.preventDefault()
    if (busy) return
    if (verdict === 'rejected' && !reason.trim()) { setEmpty(true); box.current.focus(); return }
    setBusy(true); setError('')
    try {
      await workflowRequest(`/projects/${projectId}/client-decisions`, { method: 'POST', body: { ...subject, decision: verdict, reason: verdict === 'rejected' ? reason.trim() : null } })
      await onDecided()
    } catch (failure) {
      // 409: this version changed or was already decided, so the page shows the current one.
      if (failure.status === 409) { await onDecided(failure.message); setMode('idle') }
      else setError(failure.message)
    }
    setBusy(false)
  }

  if (!decision && !item.can_decide) return item.closed_reason ? <section id={anchor} aria-label="Your decision" className="rounded-xl border border-border bg-muted p-6.5 phone:p-5"><p className="m-0">{item.closed_reason}</p></section> : null
  const failed = error && <FieldError className="mt-3">{error}</FieldError>
  const back = <Button variant="outline" className="min-h-12.5 phone:w-full" disabled={busy} onClick={go('idle')}>Go back</Button>
  return <section id={anchor} aria-labelledby={id} aria-busy={busy} className="scroll-mt-6 rounded-xl border border-input p-6.5 phone:p-5">
    <div key={shown} className="animate-in duration-200 fade-in-0">
      {shown === 'idle' && <><h2 id={id} ref={title} tabIndex={-1} className={`${TITLE} text-[25px] leading-[1.2]`}>Your decision</h2><p className="mt-1.5 mb-0 leading-normal">{words.ask}</p>
        <div className="mt-4.5 flex flex-wrap gap-3"><Button className="min-h-12.5 min-w-32 phone:flex-1" onClick={go('yes')}>Approve</Button><Button variant="outline" className="min-h-12.5 min-w-27 phone:flex-1" onClick={go('no')}>Reject</Button></div></>}
      {shown === 'yes' && <form onSubmit={event => answer(event, 'approved')}><h2 id={id} ref={title} tabIndex={-1} className={`${TITLE} text-[25px] leading-[1.2]`}>{words.sure}</h2><p className="mt-1.5 mb-0 leading-normal">{words.then}</p>{failed}
        <div className="mt-4.5 flex flex-wrap gap-3"><Button type="submit" className="min-h-12.5 phone:w-full" aria-disabled={busy || undefined}>{busy ? 'Saving…' : 'Yes, approve'}</Button>{back}</div></form>}
      {shown === 'no' && <form noValidate onSubmit={event => answer(event, 'rejected')}><h2 id={id} className={`${TITLE} text-[25px] leading-[1.2]`}>{words.why}</h2>
        <FormField label="Your reason" className="mt-3.5 max-w-160" hint={words.hint} error={empty && words.empty}>{props => <Textarea ref={box} rows={4} maxLength={1000} value={reason} readOnly={busy} onChange={event => { setReason(event.target.value); setEmpty(false) }} {...props}/>}</FormField>{failed}
        <div className="mt-4 flex flex-wrap gap-3"><Button type="submit" variant="secondary" className="min-h-12.5 phone:w-full" aria-disabled={busy || undefined}>{busy ? 'Saving…' : words.reject}</Button>{back}</div></form>}
      {shown === 'approved' && <><h2 id={id} ref={title} tabIndex={-1} className={`${TITLE} flex items-center gap-2.5 text-[22px] leading-tight text-success`}><Icon name="check" className="size-6"/>{words.done}</h2><p className="mt-1.5 mb-0 leading-normal">{messageTime(decision.decided_at)}. {words.kept}</p></>}
      {shown === 'rejected' && <><h2 id={id} ref={title} tabIndex={-1} className={`${TITLE} text-[22px] leading-tight`}>{words.said}</h2>{decision.reason && <p className="mt-1.5 mb-0 leading-normal wrap-anywhere">Your reason: {quoted(decision.reason)}</p>}<p className="mt-1.5 mb-0 text-muted-foreground">{messageTime(decision.decided_at)}</p></>}
    </div>
  </section>
}
