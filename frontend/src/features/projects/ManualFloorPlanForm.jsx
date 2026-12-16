import { useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { getDemoInterpretationHref } from '../../routes/projectRoutes.js'
import { LayoutTypeChoices } from './LayoutTypeChoices.jsx'

export function ManualFloorPlanForm({ projectId, projectFloorId, disabled, onCreated, onBusyChange, allowedLayouts }) {
  const [open, setOpen] = useState(false)
  const [layouts, setLayouts] = useState([])
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(null)
  async function create(event) {
    event.preventDefault()
    if (busy) return
    if (!layouts.length) { setError('Select at least one layout type.'); return }
    const values = new FormData(event.currentTarget)
    const body = pending.current || { request_id: crypto.randomUUID(), project_floor_id: Number(projectFloorId),
      width_meters: Number(values.get('width')), length_meters: Number(values.get('length')), layout_types: layouts }
    pending.current = body
    setBusy(true); setError(''); onBusyChange?.(true)
    try {
      const result = await workflowRequest(`/projects/${projectId}/manual-floor-plans`, { method: 'POST', body })
      pending.current = null; setUncertain(false); onCreated?.()
      window.location.assign(getDemoInterpretationHref(projectId, result.project_floor_id, result.id, result.processing_job_id))
    } catch (failure) {
      const unknown = !failure.status || failure.status >= 500
      setUncertain(unknown)
      if (!unknown) pending.current = null
      setError(`${failure.message}${unknown ? ' Retry to create or reopen the same workspace.' : ''}`)
    }
    finally { setBusy(false); onBusyChange?.(false) }
  }
  return <section className="manual-plan-create">
    <div className="manual-plan-heading"><h3>Create a drawing</h3><p>No original plan is available. Use the client’s required floor size.</p></div>
    {!open ? <Button type="button" disabled={disabled} onClick={() => setOpen(true)}>Create from scratch</Button> : <form className="project-form" onSubmit={create}>
      <label>Drawing width (mtrs)<input name="width" type="number" min="1" max="200" step="0.1" required defaultValue="20" disabled={busy || uncertain}/></label>
      <label>Drawing length (mtrs)<input name="length" type="number" min="1" max="200" step="0.1" required defaultValue="15" disabled={busy || uncertain}/></label>
      <div className="project-form-wide"><LayoutTypeChoices value={layouts} onChange={setLayouts} disabled={busy || uncertain} allowed={allowedLayouts}/><small>Planning dimensions, in steps of 0.1 mtrs. Confirm them with the client. The workspace uses your saved Admin height and material defaults.</small></div>
      <div className="account-actions project-form-wide"><Button type="submit" disabled={busy || disabled}>{busy ? 'Creating workspace…' : uncertain ? 'Retry same workspace' : 'Create & open drawing'}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => { setOpen(false); setError(''); setUncertain(false); pending.current = null }}>Cancel</Button></div>
      {error && <p role="alert" className="project-form-wide">{error}</p>}
    </form>}
  </section>
}
