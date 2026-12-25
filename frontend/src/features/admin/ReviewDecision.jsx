import { useEffect, useId, useRef, useState } from 'react'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { FormDialog } from '../../components/ui/form-dialog.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { useSend } from '../../lib/useSend.js'
import { getProjectHref } from '../../routes/projectRoutes.js'
import { onDay, quoted } from '../projects/projectSteps.js'
import { clientOf, designerOf, sendDecision, sendingText } from './reviews.js'

const LIMIT = 500, EMPTY = 'Write a comment first.'
const LINK = 'font-semibold text-foreground underline underline-offset-3 focus-visible:outline-3 focus-visible:outline-ring'

/** The comment that goes to the designer with either answer. */
function useComment() {
  const [note, setNote] = useState(''), [empty, setEmpty] = useState(false), box = useRef(null)
  const written = () => { if (note.trim()) return true; setEmpty(true); box.current.focus(); return false }
  const field = { value: note, maxLength: LIMIT, onChange: event => { setNote(event.target.value); setEmpty(false) } }
  return { note, box, written, field, error: empty && EMPTY }
}

/** An approved plan goes back to the designer, so the client no longer sees it. */
export function TakeBackDialog({ row, returnTo, onTaken, onClose }) {
  const comment = useComment(), { busy, error, run } = useSend(), client = clientOf(row), designer = designerOf(row)
  const take = async () => { if (comment.written() && await run(async () => onTaken(await sendDecision(row, false, comment.note)))) onClose() }
  return <FormDialog title={`Take back the plan for ${row.project_name}?`} submit="Take the plan back" keep="Keep it approved" busy={busy} error={error} returnTo={returnTo} onSubmit={take} onClose={onClose}
    description={`${client[0].toUpperCase()}${client.slice(1)} can no longer see the plan and its cost. ${designer[0].toUpperCase()}${designer.slice(1)} gets your comment and can change the plan.`}>
    <FormField label={`Comment for ${designer}`} error={comment.error}>{props => <Textarea ref={comment.box} rows={3} readOnly={busy} {...comment.field} {...props}/>}</FormField>
  </FormDialog>
}

/** Whether the site visit lets the plan go to the client. Nothing shows while that is not known: the server checks it again. */
function VisitLine({ visit, projectId }) {
  if (visit === 'done') return <p className="mt-2 mb-0 flex gap-2.5 leading-normal"><Icon name="check" className="mt-0.5 text-success"/>The site visit is completed, so the plan can go to the client.</p>
  if (visit === 'missing') return <Alert id="review-blocked" variant="warning" className="mt-3">The plan cannot go to the client before a site visit is completed. You can still return it. <a href={getProjectHref(projectId, 'visits')} className={LINK}>Open the visits</a></Alert>
  return null
}

function Asking({ row, visit, sums, kept, onDecided }) {
  const comment = useComment(), [sure, setSure] = useState(false), { busy, error, setError, run } = useSend()
  const client = clientOf(row), designer = designerOf(row)
  const send = approve => run(async () => { await onDecided(await sendDecision(row, approve, comment.note)) })
  return <>
    <VisitLine visit={visit} projectId={row.project_id}/>
    <FormField label={`Comment for ${designer}`} className="mt-4" hint={`Needed for both answers. ${comment.note.length} of ${LIMIT} characters.`} error={comment.error}>{props => <Textarea ref={comment.box} rows={4} readOnly={busy} {...comment.field} {...props}/>}</FormField>
    {error && !sure && <FieldError className="mt-3">{error}</FieldError>}
    <div className="mt-4 flex flex-wrap gap-3">
      <Button id="review-approve" className="min-h-12.5 phone:w-full" disabled={visit === 'missing'} aria-describedby={visit === 'missing' ? 'review-blocked' : undefined} onClick={() => { if (!busy && comment.written()) { setError(''); setSure(true) } }}>Approve and send to the client</Button>
      <Button variant="outline" className="min-h-12.5 phone:w-full" aria-disabled={busy || undefined} onClick={() => { if (!busy && comment.written()) send(false) }}>{busy && !sure ? 'Returning…' : `Return to ${designer}`}</Button>
    </div>
    {sure && <ConfirmDialog title={`Send the plan to ${client}?`} description={sendingText(row, sums, kept)} confirm={`Send it to ${client}`} keep="Not yet" busy={busy} error={error} returnTo="review-approve" onConfirm={() => send(true)} onClose={() => { setSure(false); setError('') }}/>}
  </>
}

/** Approve a plan or return it, always with a comment. Afterwards: what was decided, and the way to take it back. */
export function ReviewDecision({ row, visit, sums, kept, onDecided }) {
  const id = useId(), title = useRef(null), before = useRef(row.status), [taking, setTaking] = useState(false)
  const client = clientOf(row), designer = designerOf(row)
  useEffect(() => { if (before.current !== row.status) { before.current = row.status; title.current?.focus() } }, [row.status])
  return <section id="decide" aria-labelledby={id} className="min-w-0 scroll-mt-6">
    <h2 id={id} ref={title} tabIndex={-1} className="m-0 text-[22px] leading-tight font-semibold tracking-[-.01em] outline-none">Your decision</h2>
    <div key={row.status} className="animate-in duration-200 fade-in-0">
      {row.status === 'submitted' ? <Asking row={row} visit={visit} sums={sums} kept={kept} onDecided={onDecided}/> : <>
        <p role="status" className="mt-3 mb-0 flex gap-2.5 font-semibold">{row.status === 'approved' ? <><Icon name="check" className="mt-0.5 text-success"/><span className="text-success">Approved {onDay(row.decided_at)} and sent to {client}</span></> : `Returned to ${designer} ${onDay(row.decided_at)}`}</p>
        {row.message && <p className="mt-2 mb-0 leading-normal whitespace-pre-line wrap-anywhere">The comment for {designer}: {quoted(row.message)}</p>}
        {row.status === 'approved' && <Button id="review-take" variant="outline" className="mt-4" onClick={() => setTaking(true)}>Take the plan back</Button>}
      </>}
    </div>
    {taking && <TakeBackDialog row={row} returnTo="review-take" onTaken={onDecided} onClose={() => setTaking(false)}/>}
  </section>
}
