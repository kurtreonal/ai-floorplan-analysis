import { useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { lastDay, timeRange } from './availabilityTimes.js'
import { PartHeading } from './PartHeading.jsx'
import { localMinute, localToday } from './projectIntake.js'

const EMPTY = { date: '', from: '', to: '' }

/** T5.2 (panel items S5, S6): when the Client is free for a site visit. The server checks every rule again. */
function useFreeTimes(projectId) {
  const [data, setData] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const url = `/projects/${projectId}/availability`
  useEffect(() => {
    const controller = new AbortController()
    workflowRequest(url, { signal: controller.signal }).then(setData).catch(failure => { if (failure.name !== 'AbortError') setError(failure.message) })
    return () => controller.abort()
  }, [url])
  async function send(path, options) {
    setBusy(true); setError('')
    try { setData(await workflowRequest(`${url}${path}`, options)); return true }
    catch (failure) {
      setError(failure.message)
      // Something changed meanwhile (a visit was booked, or the time is gone): show the current times.
      if ([404, 409].includes(failure.status)) await workflowRequest(url).then(setData).catch(() => {})
      return false
    } finally { setBusy(false) }
  }
  return { data, busy, error, setError, send }
}

function TimesList({ slots, children }) {
  return <ul className="m-0 mt-1.5 list-none p-0">{slots.map(slot => { const label = timeRange(slot.starts_at, slot.ends_at)
    return <li key={slot.id} className="flex min-h-13 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border py-1.5"><span className="min-w-0">{label}</span>{slot.has_visit ? <span className="text-[15px] text-muted-foreground">Site visit booked</span> : children?.(slot, label)}</li> })}</ul>
}

/** The Client adds and removes their free times on the Visits tab of a project. */
export function FreeTimes({ projectId }) {
  const { data, busy, error, setError, send } = useFreeTimes(projectId)
  const [form, setForm] = useState(EMPTY), [done, setDone] = useState(''), heading = useRef(null)
  function add(event) {
    event.preventDefault()
    if (busy) return
    setDone('')
    const { date, from, to } = form, body = { starts_at: `${date}T${from}`, ends_at: `${date}T${to}` }
    const least = data.limits.min_minutes, wrong = !date || !from || !to ? 'Choose the date and both times.'
      : body.starts_at <= localMinute() ? 'Choose a time that is still to come.'
        : body.ends_at <= body.starts_at ? 'The end must be later than the start.'
          : new Date(body.ends_at) - new Date(body.starts_at) < least * 60000 ? `Give at least ${least} minutes.` : ''
    if (wrong) { setError(wrong); return }
    send('', { method: 'POST', body }).then(added => { if (added) { setForm(EMPTY); setDone('Time added.') } })
  }
  async function remove(slot) { setDone(''); if (await send(`/${slot.id}`, { method: 'DELETE' })) setDone('Time removed.'); heading.current?.focus() }
  const field = (key, label, props) => <FormField label={label} className={key === 'date' ? 'flex-[1_1_170px]' : 'flex-[1_1_120px]'}>{given => <Input value={form[key]} readOnly={busy} onChange={event => { setForm(current => ({ ...current, [key]: event.target.value })); setError('') }} {...props} {...given}/>}</FormField>

  return <section aria-labelledby="free-title"><PartHeading id="free-title" title="Your free times" ref={heading} tabIndex={-1}/>
    {!data ? !error && <Loading label="Loading your free times…" rows={2} className="mt-4"/> : <>
      <p className="mt-1.5 mb-0 leading-normal">{data.slots.length ? 'VED books a visit only inside these times.' : 'VED can book a visit at any time. If you add free times, VED books only inside them.'}</p>
      {data.slots.length > 0 && <TimesList slots={data.slots}>{(slot, label) => data.writable && <Button variant="ghost" className="px-1 underline underline-offset-3" disabled={busy} aria-label={`Remove ${label}`} onClick={() => remove(slot)}>Remove</Button>}</TimesList>}
      {data.writable ? <form noValidate onSubmit={add} className="mt-4">
        <div className="flex max-w-135 flex-wrap items-end gap-3">
          {field('date', 'Date', { type: 'date', min: localToday(), max: lastDay(data.limits.max_days_ahead) })}
          {field('from', 'From', { type: 'time' })}
          {field('to', 'To', { type: 'time' })}
        </div>
        <FieldError className="mt-2">{error}</FieldError>
        <div className="mt-3.5 flex flex-wrap items-center gap-x-3.5 gap-y-2"><Button type="submit" variant="outline" aria-disabled={busy || undefined}>{busy ? 'Saving…' : 'Add this time'}</Button><span role="status" className="font-semibold text-success">{done}</span></div>
      </form> : <p className="mt-3 mb-0">Free times can’t be added yet. VED must finish the setup first.</p>}
    </>}
    {error && !data?.writable && <FieldError className="mt-3">{error}</FieldError>}
  </section>
}

function FreeTimesDialog({ projectId, onClose }) {
  const { data, error } = useFreeTimes(projectId)
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}><DialogContent>
    <DialogTitle>Client’s free times</DialogTitle>
    <DialogDescription>When the client is free for a site visit. Only the client can change these.</DialogDescription>
    {data && (data.slots.length ? <TimesList slots={data.slots}/> : <p className="mt-4 mb-0">The client has not given any upcoming times.</p>)}
    {!data && !error && <Loading label="Loading free times…" rows={2} className="mt-4"/>}
    <FieldError className="mt-4">{error}</FieldError>
  </DialogContent></Dialog>
}

/** The Admin and the assigned Designer read them beside the form that books a visit. */
export function ClientAvailabilityButton({ project }) {
  const [open, setOpen] = useState(false)
  return <><Button variant="outline" onClick={() => setOpen(true)}><Icon name="calendar"/>Client’s free times</Button>{open && <FreeTimesDialog projectId={project.id} onClose={() => setOpen(false)}/>}</>
}
