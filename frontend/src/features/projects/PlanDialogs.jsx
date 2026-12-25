import { useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { floorPlanLifecycle } from '../../api/floorPlanLifecycle.js'
import { Button } from '../../components/ui/button.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '../../components/ui/dialog.jsx'
import { FormDialog } from '../../components/ui/form-dialog.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { focusBack } from '../../lib/focusBack.js'
import { useSend } from '../../lib/useSend.js'
import { messageDay } from '../messages/messageDate.js'
import { DetailsList } from './DetailsList.jsx'
import { LayoutTypeChoices } from './LayoutTypeChoices.jsx'
import { fileSize, fileType, planName } from './planDetails.js'
import { LAYOUT_NAMES, layoutValues } from './projectIntake.js'

/** Gives a floor or a plan another name. A plan without a name of its own shows one made from its
 *  floor and layout type. The server wants the stored name, to see that nobody changed it meanwhile. */
export function RenameDialog({ projectId, floor, plan, returnTo, onSaved, onClose }) {
  const current = floor ? floor.name : plan.name || plan.display_name || ''
  const stored = floor ? floor.name : plan.display_name || null
  const [name, setName] = useState(current)
  const { busy, error, setError, run } = useSend()
  async function save() {
    if (!name.trim()) { setError('Enter a name.'); return }
    if (name.trim() === current) { onClose(); return }
    const path = floor ? `floors/${floor.id}` : `floor-plans/${plan.id}/name`
    if (await run(() => workflowRequest(`/projects/${projectId}/${path}`, { method: 'PATCH', body: { name: name.trim(), expected_name: stored } }))) { onSaved(); onClose() }
  }
  return <FormDialog title={floor ? 'Rename this floor' : current ? 'Rename this plan' : 'Name this plan'} submit="Save the name" busy={busy} error={error} returnTo={returnTo} onSubmit={save} onClose={onClose}>
    <FormField label={floor ? 'Floor name' : 'Plan name'}>{props => <Input maxLength={100} value={name} disabled={busy} onChange={event => setName(event.target.value)} {...props}/>}</FormField>
  </FormDialog>
}

/** Lighting, power or data: it decides which materials VED suggests for this plan. */
export function PlanLayoutDialog({ project, plan, canEdit, returnTo, onSaved, onClose }) {
  const [record, setRecord] = useState(null), [layout, setLayout] = useState([]), [problem, setProblem] = useState('')
  const { busy, error, run } = useSend()
  const path = `/projects/${project.id}/floor-plans/${plan.id}/layout-type`
  useEffect(() => {
    const controller = new AbortController()
    workflowRequest(path, { signal: controller.signal }).then(value => { setRecord(value); setLayout(layoutValues(value.layout_type)) }).catch(failure => { if (!controller.signal.aborted) setProblem(failure.message) })
    return () => controller.abort()
  }, [path])
  async function save() {
    if (await run(() => workflowRequest(path, { method: 'PUT', body: { request_id: crypto.randomUUID(), expected_version: record.revision, layout_type: layout } }))) { onSaved(); onClose() }
  }
  const choices = <LayoutTypeChoices legend={planName(plan)} value={layout} onChange={setLayout} disabled={!canEdit || !record || busy} allowed={project.allowed_layout_types}/>
  if (!canEdit) return <Dialog open onOpenChange={open => { if (!open) onClose() }}><DialogContent aria-describedby={undefined} onCloseAutoFocus={focusBack(returnTo)}><DialogTitle>What the plan shows</DialogTitle><div className="mt-4">{choices}</div>{problem && <p role="alert" className="text-destructive">{problem}</p>}<DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter></DialogContent></Dialog>
  const unchanged = record && JSON.stringify(layout) === JSON.stringify(layoutValues(record.layout_type))
  return <FormDialog title="What the plan shows" description="VED suggests materials that fit. Your drawing and saved estimates stay as they are." submit="Save" busy={busy} blocked={!record || !layout.length || unchanged} error={error || problem} returnTo={returnTo} onSubmit={save} onClose={onClose}>{choices}</FormDialog>
}

const HOLDS = { lighting: 'lights and switches', power: 'outlets and panels', data: 'data, telephone, camera and fire alarm devices, such as smoke detectors' }

/** Someone picked a device this plan leaves out. Adds its layout type to the plan, and keeps the ones it has. */
export function AddLayoutDialog({ project, plan, layout, device, returnTo, onSaved, onClose }) {
  const [record, setRecord] = useState(null), [problem, setProblem] = useState('')
  const { busy, error, run } = useSend()
  const path = `/projects/${project.id}/floor-plans/${plan.id}/layout-type`, name = LAYOUT_NAMES[layout], offered = !project.allowed_layout_types?.length || project.allowed_layout_types.includes(layout)
  useEffect(() => {
    const controller = new AbortController()
    workflowRequest(path, { signal: controller.signal }).then(setRecord).catch(failure => { if (!controller.signal.aborted) setProblem(failure.message) })
    return () => controller.abort()
  }, [path])
  const shows = layoutValues(record?.layout_type)
  async function save() {
    if (shows.includes(layout) || await run(() => workflowRequest(path, { method: 'PUT', body: { request_id: crypto.randomUUID(), expected_version: record.revision, layout_type: [...shows, layout] } }))) { onClose(); onSaved() }
  }
  if (!offered) return <Dialog open onOpenChange={open => { if (!open) onClose() }}><DialogContent onCloseAutoFocus={focusBack(returnTo)}>
    <DialogTitle>This project does not include {name}</DialogTitle><DialogDescription>{device} needs it. Ask the Admin to add that service to the project first.</DialogDescription>
    <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter></DialogContent></Dialog>
  return <FormDialog title={`Add ${name} to this plan?`} description={`${shows.length ? `This plan shows ${listed(shows.map(id => LAYOUT_NAMES[id]))} only. ` : ''}With ${name} you can place ${HOLDS[layout]}, and the material list counts them.`}
    submit={`Add ${name}`} busy={busy} blocked={!record} error={error || problem} returnTo={returnTo} onSubmit={save} onClose={onClose}><p className="m-0">Then click the plan to place: {device}.</p></FormDialog>
}

/** What VED knows about the uploaded file. */
export function PlanDetailsDialog({ plan, floorName, returnTo, onClose }) {
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent aria-describedby={undefined} onCloseAutoFocus={focusBack(returnTo)}>
      <DialogTitle>File details</DialogTitle>
      <DetailsList className="mt-3" items={[['Plan', planName(plan)], ['File', plan.original_filename], ['Floor', floorName], ['Type', fileType(plan)], ['Size', fileSize(plan.file_size)],
        ['Times read', String(plan.history.length)], ['Last read', plan.latest_job?.updated_at ? messageDay(plan.latest_job.updated_at) : 'Not yet'], ['Plan number', String(plan.id)]]}/>
      <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
    </DialogContent>
  </Dialog>
}

const counted = (count, one) => count ? [`${count} ${one}${count === 1 ? '' : 's'}`] : []
const listed = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

/** Moves a plan to the trash, or takes it back out. It shows what happens to the saved work first, and an
 *  interrupted request can be sent again without doing it twice. */
export function PlanTrashDialog({ projectId, plan, restore = false, returnTo, onDone, onClose }) {
  const [preview, setPreview] = useState(null), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false)
  const request = useRef(null)
  useEffect(() => {
    const controller = new AbortController()
    floorPlanLifecycle(projectId, `floor-plans/${plan.id}/lifecycle`, { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) { request.current = { expected_revision: value.revision, request_id: crypto.randomUUID() }; setPreview(value) } })
      .catch(failure => { if (!controller.signal.aborted) setProblem(failure.message) })
    return () => controller.abort()
  }, [projectId, plan.id])
  async function apply() {
    setBusy(true); setProblem('')
    try { await floorPlanLifecycle(projectId, `floor-plans/${plan.id}${restore ? '/restore' : ''}`, { method: restore ? 'POST' : 'DELETE', body: request.current }); onDone(plan.id); onClose() }
    catch (failure) { setProblem(failure.message); setUncertain(failure.status === 0 || failure.status >= 500); setBusy(false) }
  }
  const name = planName(plan)
  const about = !preview ? 'Looking at its saved work…' : restore ? 'The plan comes back to its floor. If the software was still reading it, start that again.'
    : `It leaves this project’s plans, wiring and costs until you put it back. VED keeps ${listed(['the original file', ...counted(preview.saved_layouts, 'saved drawing'), ...counted(preview.saved_reviews, 'review')])}.${preview.active_jobs ? ' The software stops reading it.' : ''}`
  return <ConfirmDialog title={restore ? `Put ${name} back?` : `Move ${name} to the trash?`} description={about} confirm={uncertain ? 'Try the same again' : restore ? 'Put it back' : 'Move to the trash'} variant={restore ? 'default' : 'destructive'}
    busy={busy} blocked={!preview || restore !== preview.removed} error={problem} returnTo={returnTo} onConfirm={apply} onClose={onClose}>
    {uncertain && <p role="status" className="m-0">The answer did not arrive. Try the same again, or close this and look in the trash.</p>}
  </ConfirmDialog>
}
