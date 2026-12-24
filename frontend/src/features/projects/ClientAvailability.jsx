import { useEffect, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { AccountDialog } from '../settings/AccountDialog.jsx'
import { lastDay, timeRange } from './availabilityTimes.js'
import { localMinute, localToday } from './projectIntake.js'
import './clientAvailability.css'

const EMPTY = { date: '', from: '', to: '' }

// T5.2 (panel items S5, S6): the Client's free times. The Client adds and removes them; the
// Admin and the assigned Designer only read them. The backend checks every rule again.
function AvailabilityPanel({ projectId, canEdit, onBusyChange }) {
  const [data, setData] = useState(null), [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const url = `/projects/${projectId}/availability`
  useEffect(() => {
    const c = new AbortController()
    workflowRequest(url, { signal: c.signal }).then(setData).catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => c.abort()
  }, [url])

  async function send(path, options) {
    setBusy(true); onBusyChange(true); setError('')
    try { setData(await workflowRequest(path, options)); return true }
    catch (e) {
      setError(e.message)
      // Something changed meanwhile (a visit was booked, or the time is gone): show the current times.
      if ([404, 409].includes(e.status)) await workflowRequest(url).then(setData).catch(() => {})
      return false
    } finally { setBusy(false); onBusyChange(false) }
  }
  async function add(event) {
    event.preventDefault()
    const body = { starts_at: `${form.date}T${form.from}`, ends_at: `${form.date}T${form.to}` }
    if (body.starts_at <= localMinute()) { setError('Choose a time in the future.'); return }
    if (body.ends_at <= body.starts_at) { setError('The time must end after it starts.'); return }
    if (await send(url, { method: 'POST', body })) setForm(EMPTY)
  }
  const field = (key, label, props) => <label>{label}<input required value={form[key]} disabled={busy} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} {...props}/></label>

  return <div className="availability">
    {data === null ? (!error && <Loading label="Loading free times…" plain/>)
      : data.slots.length === 0 ? <p className="availability-empty">{canEdit ? 'You have not added any times yet. VED can book a visit at any time until you do.' : 'The Client has not given any upcoming times.'}</p>
      : <ul className="availability-list">{data.slots.map(slot => { const label = timeRange(slot.starts_at, slot.ends_at)
        return <li key={slot.id}><span>{label}</span>{slot.has_visit ? <small>Site visit booked</small>
          : canEdit && <Button type="button" variant="ghost" disabled={busy} aria-label={`Remove ${label}`} onClick={() => send(`${url}/${slot.id}`, { method: 'DELETE' })}>Remove</Button>}</li> })}</ul>}
    {canEdit && data?.writable && <form onSubmit={add}>
      {field('date', 'Date', { type: 'date', min: localToday(), max: lastDay(data.limits.max_days_ahead) })}
      {field('from', 'From', { type: 'time' })}
      {field('to', 'To', { type: 'time' })}
      <Button type="submit" disabled={busy}>Add time</Button>
      <small>At least {data.limits.min_minutes} minutes. Up to {data.limits.max_upcoming} upcoming times.</small>
    </form>}
    {canEdit && data && !data.writable && <p role="status">Free times can’t be added yet. VED Admin must finish the setup.</p>}
    {error && <p role="alert">{error}</p>}
  </div>
}

export function ClientAvailabilityButton({ project, canEdit = false, compact = false }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false)
  return <>
    <Button type="button" variant="outline" className="availability-trigger" onClick={() => setOpen(true)}>{!compact && <CalendarClock size={16} aria-hidden="true"/>}{canEdit ? (compact ? 'Free times' : 'Your free times') : 'Client’s free times'}</Button>
    {open && <AccountDialog title={project.name ? `Free times · ${project.name}` : 'Client’s free times'} className="availability-dialog" busy={busy} onClose={() => setOpen(false)}
      description={canEdit ? 'Add the times you are free for a site visit. VED can then book visits only inside them.' : 'When the Client is free for a site visit. Only the Client can change these.'}>
      <AvailabilityPanel projectId={project.id} canEdit={canEdit} onBusyChange={setBusy}/>
    </AccountDialog>}
  </>
}
