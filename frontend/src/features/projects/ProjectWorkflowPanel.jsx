import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { IntakeChecklist } from './IntakeChecklist.jsx'

const when = value => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString()
}

// Project workflow stage (T1.1): current stage, its history in time order, and for
// Admin the moves the backend allows. The backend checks every move again.
export function ProjectWorkflowPanel({ projectId, canMove = false, onChanged }) {
  const [workflow, setWorkflow] = useState(null)
  const [target, setTarget] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    workflowRequest(`/projects/${projectId}/workflow`, { signal: controller.signal })
      .then(data => setWorkflow(Array.isArray(data?.history) ? data : null))
      .catch(e => { if (e?.name !== 'AbortError') setError(e?.message || 'Workflow history is unavailable.') })
    return () => controller.abort()
  }, [projectId])

  async function moveTo(stage, stageNote) {
    setBusy(true); setError('')
    try {
      setWorkflow(await workflowRequest(`/projects/${projectId}/workflow`, { method: 'POST', body: { stage, note: stageNote || null } }))
      onChanged?.(); return true
    } catch (e) { setError(e.message); return false } finally { setBusy(false) }
  }
  async function move(event) {
    event.preventDefault()
    if (await moveTo(target, note.trim())) { setTarget(''); setNote('') }
  }

  if (!workflow) return error ? <p role="alert">{error}</p> : null
  return <section className="project-workflow" aria-labelledby="project-workflow-title">
    <h2 id="project-workflow-title">Workflow stage: {workflow.label}</h2>
    {workflow.history.length > 0
      ? <ol className="project-workflow-history">{workflow.history.map((event, index) =>
          <li key={index}><strong>{event.label}</strong> <small>{when(event.created_at)}{event.actor_name ? ` · ${event.actor_name}` : ''}</small>{event.note && <p>{event.note}</p>}</li>)}</ol>
      : <p className="client-muted">No stage changes recorded yet; the stage is worked out from the project’s current state.</p>}
    {Array.isArray(workflow.checklist) && <IntakeChecklist workflow={workflow} canMove={canMove} busy={busy} onMove={moveTo}/>}
    {canMove && workflow.allowed_next.length > 0 && <form className="project-workflow-move" onSubmit={move}>
      <label>Move to<select value={target} onChange={event => setTarget(event.target.value)} required disabled={busy}>
        <option value="">Choose a stage</option>{workflow.allowed_next.map(next => <option key={next.stage} value={next.stage}>{next.label}</option>)}
      </select></label>
      <label>Note <small>optional</small><input value={note} onChange={event => setNote(event.target.value)} maxLength={500} disabled={busy}/></label>
      <Button type="submit" disabled={busy || !target}>{busy ? 'Saving…' : 'Move stage'}</Button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </section>
}
