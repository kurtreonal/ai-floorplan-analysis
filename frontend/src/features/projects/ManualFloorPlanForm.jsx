import { useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { getDemoInterpretationHref } from '../../routes/projectRoutes.js'
import { LayoutTypeChoices } from './LayoutTypeChoices.jsx'

const SIDES = [['width', 'Width in meters', '20'], ['length', 'Length in meters', '15']]

/** Starts an empty drawing for a client who has no floor plan, then opens it. */
export function ManualFloorPlanForm({ projectId, floors, floorId, onFloorChange, allowedLayouts, onClose }) {
  const [layouts, setLayouts] = useState([])
  const [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false), [error, setError] = useState('')
  const pending = useRef(null)
  async function create(event) {
    event.preventDefault()
    if (busy) return
    const values = new FormData(event.currentTarget)
    if (!pending.current) {
      const [width, length] = SIDES.map(([side]) => Number(values.get(side)))
      if (![width, length].every(side => side >= 1 && side <= 200)) { setError('Enter a width and a length from 1 to 200 meters.'); return }
      if (!layouts.length) { setError('Choose what the plan shows.'); return }
      pending.current = { request_id: crypto.randomUUID(), project_floor_id: Number(floorId), width_meters: width, length_meters: length, layout_types: layouts }
    }
    setBusy(true); setError('')
    try {
      const result = await workflowRequest(`/projects/${projectId}/manual-floor-plans`, { method: 'POST', body: pending.current })
      pending.current = null
      window.location.assign(getDemoInterpretationHref(projectId, result.project_floor_id, result.id, result.processing_job_id))
    } catch (failure) {
      // Without an answer, the same request is sent again, so it never makes two plans.
      const unknown = !failure.status || failure.status >= 500
      setUncertain(unknown)
      if (!unknown) pending.current = null
      setError(`${failure.message}${unknown ? ' Try again to create it, or to open it if it was already created.' : ''}`)
    } finally { setBusy(false) }
  }
  const locked = busy || uncertain
  return <form className="flex flex-col gap-4.5" onSubmit={create} noValidate>
    <p className="m-0">For a client who has no floor plan. Enter the outside size of the house, then draw the walls yourself.</p>
    <FormField label="Floor">{props => <NativeSelect value={floorId} disabled={locked} onChange={event => onFloorChange(event.target.value)} {...props}>{floors.map(floor => <option key={floor.id} value={floor.id}>{floor.name}</option>)}</NativeSelect>}</FormField>
    <div className="grid grid-cols-2 gap-4 phone:grid-cols-1">{SIDES.map(([side, label, start]) => <FormField key={side} label={label}>{props => <Input name={side} type="number" min="1" max="200" step="0.1" defaultValue={start} disabled={locked} {...props}/>}</FormField>)}</div>
    <LayoutTypeChoices value={layouts} onChange={setLayouts} disabled={locked} allowed={allowedLayouts}/>
    <FieldError>{error}</FieldError>
    <div className="flex flex-wrap gap-2.5"><Button type="submit" variant="secondary" disabled={busy}>{busy ? 'Starting…' : uncertain ? 'Try the same again' : 'Start this plan'}</Button><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button></div>
  </form>
}
