import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { localToday } from './projectIntake.js'

const money = (amount, currency) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(amount))
const day = value => new Date(`${value}T00:00:00`).toLocaleDateString([], { dateStyle: 'medium' })
const EMPTY = { scope_summary: '', amount: '', currency: 'PHP', valid_until: '' }

// T3.3 (panel item S13): the Admin writes a quotation when the Client first visits or talks
// with VED, before a Designer or an estimate exists. Every save is a new version; a version
// reaches the Client only once published. The assigned Designer reads them. The backend
// checks every rule again.
export function QuotationsPanel({ projectId, canEdit, onChanged }) {
  const [quotations, setQuotations] = useState(null)
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const url = `/projects/${projectId}/quotations`
  useEffect(() => {
    const c = new AbortController()
    workflowRequest(url, { signal: c.signal }).then(setQuotations).catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => c.abort()
  }, [url])

  async function send(request) {
    setBusy(true); setError('')
    try { await request(); setQuotations(await workflowRequest(url)); onChanged?.(); return true }
    catch (e) { setError(e.message); return false } finally { setBusy(false) }
  }
  function startFrom(quotation) {
    setForm({ scope_summary: quotation.scope_summary, amount: quotation.amount, currency: quotation.currency, valid_until: '' })
  }
  async function save(event) {
    event.preventDefault()
    const body = { scope_summary: form.scope_summary.trim(), amount: form.amount, currency: form.currency, valid_until: form.valid_until || null }
    if (!body.scope_summary) { setError('Describe the quoted scope.'); return }
    if (await send(() => workflowRequest(url, { method: 'POST', body }))) setForm(EMPTY)
  }
  const publish = quotation => send(() => workflowRequest(`${url}/${quotation.id}/publish`, { method: 'POST' }))
  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }))

  const today = localToday()
  return <section className="workflow-panel quotations" aria-labelledby="quotations-title">
    <h2 id="quotations-title">Quotations</h2>
    {quotations === null ? (!error && <p role="status">Loading quotations…</p>)
      : quotations.length === 0 ? <p className="client-muted">No quotations yet.</p>
      : <ul className="quotation-list">{quotations.map(q => <li key={q.id}>
        <strong>Version {q.version} · {money(q.amount, q.currency)}</strong>
        <span className={`quotation-status${q.published_at ? ' quotation-published' : ''}`}>{q.published_at ? 'Published to the Client' : 'Not published'}</span>
        {q.valid_until && <small>Valid until {day(q.valid_until)}</small>}
        <p>{q.scope_summary}</p>
        {canEdit && <span className="quotation-actions">
          {!q.published_at && (!q.valid_until || q.valid_until >= today) && <Button type="button" disabled={busy} onClick={() => publish(q)}>Publish</Button>}
          <Button type="button" variant="ghost" disabled={busy} onClick={() => startFrom(q)}>Start new version from this</Button>
        </span>}
      </li>)}</ul>}
    {canEdit && <form className="quotation-form" onSubmit={save}>
      <label className="quotation-scope">Quoted scope<textarea required maxLength={2000} rows={3} value={form.scope_summary} disabled={busy} onChange={set('scope_summary')}/></label>
      <label>Amount<input type="number" required min="0.01" step="0.01" value={form.amount} disabled={busy} onChange={set('amount')}/></label>
      <label>Currency<select value={form.currency} disabled={busy} onChange={set('currency')}><option>PHP</option><option>USD</option></select></label>
      <label>Valid until <small>optional</small><input type="date" min={today} value={form.valid_until} disabled={busy} onChange={set('valid_until')}/></label>
      <Button type="submit" disabled={busy}>Save as new version</Button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </section>
}
