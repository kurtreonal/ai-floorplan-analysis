import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { localMinute } from './projectIntake.js'
const shown = value => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
const STATUS = { scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled' }

// T3.2 (panel items S21, S6): the Admin or the assigned Designer schedules site visits for a
// future time and marks them completed or cancelled. The backend checks every rule again.
// Limiting visits to the Client's available times waits for T5.2.
export function SiteVisitsPanel({ projectId, onChanged }) {
  const [visits, setVisits] = useState(null)
  const [form, setForm] = useState({ start: '', end: '', notes: '' })
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const url = `/projects/${projectId}/site-visits`
  useEffect(() => {
    const c = new AbortController()
    workflowRequest(url, { signal: c.signal }).then(setVisits).catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => c.abort()
  }, [url])

  async function send(request) {
    setBusy(true); setError('')
    try { await request(); setVisits(await workflowRequest(url)); onChanged?.(); return true }
    catch (e) { setError(e.message); return false } finally { setBusy(false) }
  }
  async function schedule(event) {
    event.preventDefault()
    if (form.end <= form.start) { setError('The visit must end after it starts.'); return }
    const body = { scheduled_start: form.start, scheduled_end: form.end, notes: form.notes.trim() || null }
    if (await send(() => workflowRequest(url, { method: 'POST', body }))) setForm({ start: '', end: '', notes: '' })
  }
  const mark = (visit, status) => send(() => workflowRequest(`${url}/${visit.id}`, { method: 'PATCH', body: { status } }))

  const now = localMinute()
  return <section className="workflow-panel site-visits" aria-labelledby="site-visits-title">
    <h2 id="site-visits-title">Site visits</h2>
    {visits === null ? (!error && <p role="status">Loading site visits…</p>)
      : visits.length === 0 ? <p className="client-muted">No site visits yet.</p>
      : <ul className="site-visit-list">{visits.map(visit => <li key={visit.id}>
        <strong>{shown(visit.scheduled_start)} – {new Date(visit.scheduled_end).toLocaleTimeString([], { timeStyle: 'short' })}</strong>
        <span className={`site-visit-status site-visit-${visit.status}`}>{STATUS[visit.status] || visit.status}</span>
        {visit.scheduled_by_name && <small>Scheduled by {visit.scheduled_by_name}</small>}
        {visit.notes && <p>{visit.notes}</p>}
        {visit.status === 'scheduled' && <span className="site-visit-actions">
          {visit.scheduled_start.slice(0, 16) <= now && <Button type="button" variant="outline" disabled={busy} onClick={() => mark(visit, 'completed')}>Mark completed</Button>}
          <Button type="button" variant="ghost" disabled={busy} onClick={() => mark(visit, 'cancelled')}>Cancel visit</Button>
        </span>}
      </li>)}</ul>}
    <form className="site-visit-form" onSubmit={schedule}>
      <label>Starts<input type="datetime-local" required min={now} value={form.start} disabled={busy} onChange={e => setForm(f => ({ ...f, start: e.target.value }))}/></label>
      <label>Ends<input type="datetime-local" required min={form.start || now} value={form.end} disabled={busy} onChange={e => setForm(f => ({ ...f, end: e.target.value }))}/></label>
      <label className="site-visit-notes">Notes <small>optional</small><input maxLength={1000} value={form.notes} disabled={busy} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}/></label>
      <Button type="submit" disabled={busy}>Schedule visit</Button>
    </form>
    {error && <p role="alert">{error}</p>}
  </section>
}
