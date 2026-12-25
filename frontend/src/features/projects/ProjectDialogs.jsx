import { useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { deleteProject, updateProject } from '../../api/projects.js'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { FormDialog } from '../../components/ui/form-dialog.jsx'
import { ChoiceGroup, FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { leaveNote } from '../../lib/leftNote.js'
import { useSend } from '../../lib/useSend.js'
import { BLUEPRINT_AVAILABILITY, intakePayload, intakeValues, localToday, SERVICE_CATEGORIES, SERVICE_SCOPES } from './projectIntake.js'
import { useAccounts } from './useAccounts.js'

/** Name, contact, place, work and budget. An unclear answer is sent again unchanged, so nothing is saved twice. */
export function EditProjectDialog({ project: opened, returnTo, onSaved, onReload, onClose }) {
  const [project] = useState(opened) // The version these fields started from; a newer one is never overwritten.
  const [values, setValues] = useState(() => intakeValues(project))
  const [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false), [error, setError] = useState('')
  const request = useRef(null), retry = useRef(null), stale = useRef(false)
  useEffect(() => () => request.current?.abort(), [])
  const put = (key, value) => setValues(current => ({ ...current, [key]: value }))
  const field = (key, props) => ({ value: values[key], disabled: busy || uncertain, onChange: event => put(key, event.target.value), ...props })
  function close() { if (stale.current || uncertain) onReload(); onClose() }
  async function save() {
    const payload = retry.current || { ...intakePayload(values, true), expected_details_revision: project.details_revision }
    const controller = request.current = new AbortController()
    retry.current = payload; setBusy(true); setError('')
    try {
      const saved = await updateProject(project.id, payload, { signal: controller.signal })
      if (!controller.signal.aborted) { onSaved(saved); onClose() }
    } catch (failure) {
      if (controller.signal.aborted) return
      if (failure.status === 401) window.location.replace('#/signin?reason=session-expired')
      const unknown = !failure.status || failure.status >= 500
      setUncertain(unknown); stale.current = failure.status === 409
      if (!unknown) retry.current = null
      setError(unknown ? 'The answer did not arrive, so the details may be saved already. Try the same again.'
        : failure.status === 409 ? 'Someone else changed these details. Close this and open it again to start from the current ones.'
          : failure.status === 422 ? 'Check the details, for example the phone number and the date.' : 'The details could not be saved.')
      setBusy(false)
    }
  }
  const earliest = project.preferred_start_date && project.preferred_start_date < localToday() ? project.preferred_start_date : localToday()
  return <FormDialog title="Edit project details" submit={uncertain ? 'Try the same again' : 'Save details'} busy={busy} error={error} returnTo={returnTo} className="max-w-165" onSubmit={save} onClose={close}>
    <FormField label="Project name">{props => <Input required maxLength={255} autoComplete="off" {...field('name', props)}/>}</FormField>
    <div className="grid grid-cols-2 gap-4 phone:grid-cols-1">
      <FormField label="Phone number">{props => <Input type="tel" required minLength={7} maxLength={64} pattern="[+0-9() .\-]+" autoComplete="off" {...field('contactNumber', props)}/>}</FormField>
      <FormField label="Budget in pesos">{props => <Input type="number" required min="0" max="999999999999.99" step="0.01" {...field('allocatedBudget', props)}/>}</FormField>
    </div>
    <FormField label="Location">{props => <Input required maxLength={500} autoComplete="off" {...field('location', props)}/>}</FormField>
    <div className="grid grid-cols-2 gap-4 phone:grid-cols-1">
      <ChoiceGroup legend="Work" options={SERVICE_CATEGORIES} value={values.serviceCategory} onChange={value => put('serviceCategory', value)} required disabled={busy || uncertain}/>
      <ChoiceGroup legend="Includes" options={SERVICE_SCOPES} value={values.serviceScopes} onChange={value => put('serviceScopes', value)} multiple required disabled={busy || uncertain}/>
    </div>
    <div className="grid grid-cols-2 gap-4 phone:grid-cols-1">
      <FormField label="Start" optional>{props => <Input type="date" min={earliest} max="9999-12-31" {...field('preferredStartDate', props)}/>}</FormField>
      <FormField label="Floor plan">{props => <NativeSelect required {...field('blueprintAvailability', props)}><option value="">Choose one</option>{BLUEPRINT_AVAILABILITY.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</NativeSelect>}</FormField>
    </div>
  </FormDialog>
}

/** Moves a project by hand. The server says which stages are possible. */
export function MoveStageDialog({ projectId, workflow, returnTo, onChanged, onClose }) {
  const [stage, setStage] = useState(''), [note, setNote] = useState(''), [wrong, setWrong] = useState({})
  const { busy, error, run } = useSend()
  const stages = workflow?.allowed_next || []
  async function move() {
    const found = { ...(stage ? {} : { stage: 'Choose a stage.' }), ...(note.trim() ? {} : { note: 'Write why you move it.' }) }
    setWrong(found)
    if (!Object.keys(found).length && await run(async () => { await workflowRequest(`/projects/${projectId}/workflow`, { method: 'POST', body: { stage, note: note.trim() } }); await onChanged() })) onClose()
  }
  return <FormDialog title="Move to another stage" description={stages.length ? `It is in “${workflow.label}” now. The project moves by itself when you and the client answer. Move it by hand only to fix a mistake.` : 'This project can’t be moved by hand from the stage it is in.'}
    submit="Move the project" busy={busy} blocked={!stages.length} error={error} returnTo={returnTo} onSubmit={move} onClose={onClose}>
    {stages.length > 0 && <><FormField label="Stage" error={wrong.stage}>{props => <NativeSelect value={stage} disabled={busy} onChange={event => { setStage(event.target.value); setWrong(current => ({ ...current, stage: undefined })) }} {...props}><option value="">Choose a stage</option>{stages.map(item => <option key={item.stage} value={item.stage}>{item.label}</option>)}</NativeSelect>}</FormField>
      <FormField label="Why" hint="This goes into the history." error={wrong.note}>{props => <Textarea rows={3} maxLength={500} value={note} disabled={busy} onChange={event => { setNote(event.target.value); setWrong(current => ({ ...current, note: undefined })) }} {...props}/>}</FormField></>}
  </FormDialog>
}

/** Puts another designer or client on the project. */
export function AssignmentDialog({ project, what, returnTo, onChanged, onClose }) {
  const designers = useAccounts('DESIGNER'), clients = useAccounts('CLIENT')
  const [designer, setDesigner] = useState(String((project.designer_name && project.owner_id) || '')), [client, setClient] = useState(String(project.client_id || ''))
  const { busy, error, setError, run } = useSend()
  const changing = what === 'designer'
  async function save() {
    if (!designer || !client) { setError(designer ? 'Choose a client.' : 'Choose a designer.'); return }
    if (await run(async () => { await workflowRequest(`/projects/${project.id}/assignment`, { method: 'PUT', body: { client_id: Number(client), designer_id: Number(designer), expected_details_revision: project.details_revision } }); await onChanged() })) onClose()
  }
  const same = designer === String(project.owner_id) && client === String(project.client_id || '')
  const loadError = designers.error || clients.error
  return <FormDialog title={changing ? project.designer_name ? 'Change the designer' : 'Choose a designer' : 'Change the client'} submit={changing ? 'Save the designer' : 'Save the client'} busy={busy} blocked={same || !designers.people || !clients.people} error={error || loadError} returnTo={returnTo} onSubmit={save} onClose={onClose}
    description={changing ? 'The new designer sees the project at once. The one you replace can no longer open it.' : 'The new client sees the project at once. The one you replace can no longer open it.'}>
    {(!designers.people || !clients.people) && !loadError && <Loading label="Loading the people…" plain rows={2}/>}
    {(changing || !designer) && designers.people && <ChoiceGroup legend="Designer" options={designers.people.map(person => [String(person.id), person.id === project.preferred_designer_id ? `${person.label} (asked for)` : person.label])} value={designer} onChange={setDesigner} disabled={busy}/>}
    {(!changing || !project.client_id) && clients.people && <FormField label="Client">{props => <NativeSelect value={client} disabled={busy} onChange={event => setClient(event.target.value)} {...props}><option value="">Choose a client</option>{clients.people.map(person => <option key={person.id} value={person.id}>{person.label}</option>)}</NativeSelect>}</FormField>}
  </FormDialog>
}

export function DeleteProjectDialog({ project, returnTo, onClose }) {
  const { busy, error, run } = useSend()
  const remove = () => run(async () => {
    try { await deleteProject(project.id) } catch { throw new Error('The project could not be deleted. Try again.') }
    leaveNote(`${project.name} was deleted. Its original files and history are kept.`)
    window.location.assign('#/app/projects')
  })
  return <ConfirmDialog title={`Delete ${project.name}?`} description={`It leaves your project list and ${project.client_name || 'the client'} can no longer open it. The original files and the history are kept, but you cannot bring it back in the app.`}
    confirm="Delete project" keep="Keep the project" variant="destructive" busy={busy} error={error} returnTo={returnTo} onConfirm={remove} onClose={onClose}/>
}
