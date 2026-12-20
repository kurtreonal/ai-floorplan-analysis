import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { ProjectIntakeFields } from './ProjectIntakeFields.jsx'
import { intakePayload, intakeValues } from './projectIntake.js'

// T3.1b (panel item S19): a request the Admin returned is editable by its Client, who then
// sends it again. The backend refuses the edit at any other time.
export function ClientRequestEdit({ project, onSaved, onClose, onBusyChange }) {
  const [request, setRequest] = useState(null), [values, setValues] = useState(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => {
    const c = new AbortController()
    workflowRequest(`/client/projects/${project.id}/request`, { signal: c.signal })
      .then(data => { setRequest(data); setValues(intakeValues(data)) })
      .catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => c.abort()
  }, [project.id])

  async function submit(event) {
    event.preventDefault(); if (busy) return
    setBusy(true); setError(''); onBusyChange?.(true)
    try {
      await workflowRequest(`/client/projects/${project.id}/request`, { method: 'PUT', body: intakePayload(values) })
      onSaved?.('Your updated request was sent. Admin will review it again.')
    } catch (e) { setError(e.message) } finally { setBusy(false); onBusyChange?.(false) }
  }

  if (!request) return error ? <p role="alert">{error}</p> : <p role="status">Loading your request…</p>
  if (!request.editable) return <p className="client-muted">This request is not open for editing. Admin reopens it when something needs to change.</p>
  return <form className="client-plan-submission" onSubmit={submit}>
    {request.return_note && <p className="client-return-note"><strong>Returned by Admin:</strong> {request.return_note}</p>}
    <div className="project-form"><ProjectIntakeFields values={values} hideClient disabled={busy} onChange={event => setValues(current => ({ ...current, [event.target.name]: event.target.value }))}/></div>
    {error && <p role="alert">{error}</p>}
    <div className="account-actions"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send updated request'}</Button></div>
  </form>
}
