import { useCallback, useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Badge } from '../../components/ui/badge.jsx'
import { Button } from '../../components/ui/button.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { useSend } from '../../lib/useSend.js'
import { timeRange } from './availabilityTimes.js'
import { ClientAvailabilityButton } from './ClientAvailability.jsx'
import { PartHeading } from './PartHeading.jsx'
import { localMinute } from './projectIntake.js'

const STATUS = { scheduled: ['Booked', 'default'], completed: ['Done', 'success'], cancelled: ['Cancelled', 'destructive'] }
const EMPTY = { start: '', end: '', notes: '' }

/** The site visits of a project, and booking one. While the Client has upcoming free times, only those can be
 *  booked (T5.2). The server checks every rule again. */
export function VisitsTab({ project, onChanged }) {
  const client = project.client_name || 'the client', url = `/projects/${project.id}/site-visits`, timesUrl = `/projects/${project.id}/availability`
  const [visits, setVisits] = useState(null), [windows, setWindows] = useState(null), [loadError, setLoadError] = useState('')
  const [form, setForm] = useState(EMPTY), [picked, setPicked] = useState(''), [cancelling, setCancelling] = useState(null)
  const { busy, error, setError, run } = useSend()
  const loadTimes = useCallback(signal => workflowRequest(timesUrl, { signal }).then(times => setWindows(times?.windows || [])), [timesUrl])
  useEffect(() => {
    const controller = new AbortController(), failed = failure => { if (failure.name !== 'AbortError') setLoadError(failure.message) }
    workflowRequest(url, { signal: controller.signal }).then(setVisits).catch(failed)
    loadTimes(controller.signal).catch(failed)
    return () => controller.abort()
  }, [url, loadTimes])
  const send = request => run(async () => {
    try { await request() } catch (failure) {
      // The client may have changed their times since the page loaded.
      if (failure.status === 422) await loadTimes().catch(() => {})
      throw failure
    }
    setVisits(await workflowRequest(url)); await onChanged()
  })
  const now = localMinute(), free = windows?.find(item => item.starts_at === picked) || windows?.[0]
  const opens = free && free.starts_at.slice(0, 16) > now ? free.starts_at.slice(0, 16) : now, closes = free?.ends_at.slice(0, 16)
  async function book(event) {
    event.preventDefault()
    if (form.end <= form.start) { setError('The visit must end after it starts.'); return }
    if (await send(() => workflowRequest(url, { method: 'POST', body: { scheduled_start: form.start, scheduled_end: form.end, notes: form.notes.trim() || null } }))) setForm(EMPTY)
  }
  const mark = (visit, status) => send(() => workflowRequest(`${url}/${visit.id}`, { method: 'PATCH', body: { status } }))
  const set = key => event => setForm(current => ({ ...current, [key]: event.target.value }))
  return <div className="grid grid-cols-2 items-start gap-x-14 gap-y-9 max-[1080px]:grid-cols-1">
    <section aria-labelledby="visits-title"><PartHeading id="visits-title" title="Site visits"/>
      {visits === null ? !loadError && <Loading label="Loading the visits…" rows={2} className="mt-5"/>
        : !visits.length ? <Empty className="mt-4"><EmptyTitle>No site visits yet</EmptyTitle><EmptyDescription className="mb-0">Book one to measure the place or talk with {client}.</EmptyDescription></Empty>
          : <ul className="mt-1 mb-0 list-none p-0">{visits.map(visit => {
            const label = timeRange(visit.scheduled_start, visit.scheduled_end), [status, variant] = STATUS[visit.status] || [visit.status]
            return <li key={visit.id} className="border-b border-border py-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5"><span className="font-semibold">{label}</span><Badge variant={variant}>{status}</Badge></div>
              {(visit.notes || visit.scheduled_by_name) && <p className="mt-1 mb-0 leading-normal wrap-anywhere text-muted-foreground">{visit.notes}{visit.notes && visit.scheduled_by_name && <br/>}{visit.scheduled_by_name && `Booked by ${visit.scheduled_by_name}`}</p>}
              {visit.status === 'scheduled' && <div className="mt-2 flex flex-wrap gap-2.5">{visit.scheduled_start.slice(0, 16) <= now && <Button variant="outline" disabled={busy} onClick={() => mark(visit, 'completed')}>Mark as done</Button>}
                <Button id={`visit-${visit.id}`} variant="outline" disabled={busy} onClick={() => setCancelling(visit)}>Cancel visit</Button></div>}
            </li>
          })}</ul>}
      {loadError && <p role="alert" className="mt-3 mb-0 text-destructive">{loadError}</p>}
    </section>
    <section aria-labelledby="book-title"><PartHeading id="book-title" title="Schedule a visit"/>
      <form className="mt-3 flex flex-col gap-4.5" onSubmit={book}>
        {free ? <FormField label={`When ${client} is free`}>{props => <NativeSelect value={free.starts_at} disabled={busy} onChange={event => { setPicked(event.target.value); setForm(current => ({ ...current, start: '', end: '' })) }} {...props}>{windows.map(item => <option key={item.starts_at} value={item.starts_at}>{timeRange(item.starts_at, item.ends_at)}</option>)}</NativeSelect>}</FormField>
          : windows && <p className="m-0">{client} has not given any free times, so you can book any future time.</p>}
        <div className="grid grid-cols-2 gap-4 phone:grid-cols-1">
          <FormField label="From">{props => <Input type="datetime-local" required min={opens} max={closes} value={form.start} disabled={busy} onChange={set('start')} {...props}/>}</FormField>
          <FormField label="To">{props => <Input type="datetime-local" required min={form.start || opens} max={closes} value={form.end} disabled={busy} onChange={set('end')} {...props}/>}</FormField>
        </div>
        <FormField label="Notes" optional>{props => <Input maxLength={1000} value={form.notes} disabled={busy} onChange={set('notes')} {...props}/>}</FormField>
        <FieldError>{!cancelling && error}</FieldError>
        <div className="flex flex-wrap gap-2.5"><Button type="submit" variant="secondary" disabled={busy}>{busy ? 'Working…' : 'Book the visit'}</Button><ClientAvailabilityButton project={{ id: project.id }}/></div>
      </form>
    </section>
    {cancelling && <ConfirmDialog title="Cancel this visit?" description={`${timeRange(cancelling.scheduled_start, cancelling.scheduled_end)}. ${client} sees that it is cancelled. You can book another one.`} confirm="Cancel visit" keep="Keep it" variant="destructive" busy={busy} error={error} returnTo={`visit-${cancelling.id}`} onConfirm={async () => { if (await mark(cancelling, 'cancelled')) setCancelling(null) }} onClose={() => { setCancelling(null); setError('') }}/>}
  </div>
}
