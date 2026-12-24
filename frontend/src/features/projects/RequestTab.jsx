import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { originalFloorPlanHref } from '../../api/floorPlans.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { ChoiceGroup, FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { useSend } from '../../lib/useSend.js'
import { getPeopleHref } from '../../routes/projectRoutes.js'
import { messageDay } from '../messages/messageDate.js'
import { DetailsList } from './DetailsList.jsx'
import { PartAction, PartHeading } from './PartHeading.jsx'
import { fileSize, fileType, planName } from './planDetails.js'
import { includesText, projectFacts, workText } from './projectWords.js'
import { useAccounts } from './useAccounts.js'

/** Accept a new request, or return it with a note that says what is missing. */
function Decision({ projectId, client, workflow, onChanged }) {
  const [note, setNote] = useState(''), [noteError, setNoteError] = useState('')
  const { busy, error, run } = useSend()
  const missing = (workflow?.checklist || []).filter(item => !item.complete)
  const move = (stage, text) => run(async () => { await workflowRequest(`/projects/${projectId}/workflow`, { method: 'POST', body: { stage, note: text } }); await onChanged() })
  function giveBack(event) {
    if (note.trim()) { move('returned_to_client', note.trim()); return }
    setNoteError('Write what is missing first.')
    event.currentTarget.form.elements.note.focus()
  }
  return <section aria-labelledby="decision-title">
    <PartHeading id="decision-title" tabIndex={-1} title="Your decision"/>
    <form className="mt-3 flex max-w-[640px] flex-col gap-4" onSubmit={event => { event.preventDefault(); move('for_validation', null) }}>
      {missing.length > 0 && <Alert variant="warning" id="decision-missing">Still missing: {missing.map(item => item.label.toLowerCase()).join(', ')}. You can accept the request once every detail is here.</Alert>}
      <FormField label={`Note for ${client}`} hint="Needed only if you return the request. Say what is missing." error={noteError}>{props => <Textarea name="note" rows={3} maxLength={500} value={note} disabled={busy} onChange={event => { setNote(event.target.value); setNoteError('') }} {...props}/>}</FormField>
      <FieldError>{error}</FieldError>
      <div className="flex flex-wrap gap-2.5"><Button type="submit" disabled={busy || missing.length > 0} aria-describedby={missing.length ? 'decision-missing' : undefined}>Accept the request</Button><Button variant="outline" disabled={busy} onClick={giveBack}>Return it with the note</Button></div>
    </form>
  </section>
}

/** Puts a designer on an accepted request, which starts the design. */
function Assign({ project, onChanged }) {
  const { people, error: loadError } = useAccounts('DESIGNER')
  const [picked, setPicked] = useState(null), [text, setText] = useState(project.designer_instructions || ''), [wrong, setWrong] = useState('')
  const { busy, error, run } = useSend()
  const designer = picked ?? (people?.some(person => person.id === project.preferred_designer_id) ? String(project.preferred_designer_id) : '')
  function assign(event) {
    event.preventDefault()
    if (!designer) { setWrong('Choose a designer.'); return }
    run(async () => {
      await workflowRequest(`/projects/${project.id}/assignment`, { method: 'PUT', body: { client_id: project.client_id, designer_id: Number(designer), designer_instructions: text.trim() || null, expected_details_revision: project.details_revision } })
      await onChanged()
    })
  }
  return <section aria-labelledby="decision-title">
    <PartHeading id="decision-title" tabIndex={-1} title="Who draws the plan?"/>
    <form className="mt-3 flex max-w-[640px] flex-col gap-4.5" onSubmit={assign}>
      {loadError ? <p role="alert" className="m-0 text-destructive">{loadError}</p> : !people ? <Loading label="Loading the designers…" plain rows={2}/>
        : !people.length ? <p className="m-0">No designer can sign in yet. Add one in <a href={getPeopleHref('designers')} className="font-semibold text-foreground underline underline-offset-3">People</a>.</p>
          : <ChoiceGroup legend="Designer" options={people.map(person => [String(person.id), person.id === project.preferred_designer_id ? `${person.label} (asked for)` : person.label])} value={designer} onChange={value => { setPicked(value); setWrong('') }} disabled={busy} error={wrong}/>}
      <FormField label="Instructions for the designer" optional>{props => <Textarea rows={3} maxLength={2000} value={text} disabled={busy} onChange={event => setText(event.target.value)} {...props}/>}</FormField>
      <FieldError>{error}</FieldError>
      <Button type="submit" className="self-start" disabled={busy || !people?.length}>{busy ? 'Assigning…' : 'Assign the designer'}</Button>
    </form>
  </section>
}

function RequestFiles({ project, planData }) {
  const { plans, state, error, retry } = planData
  if (state === 'loading') return <Loading label="Loading the files…" plain rows={2} className="mt-5"/>
  if (state === 'error') return <div className="mt-3 flex flex-col items-start gap-3"><p role="alert" className="m-0">{error}</p><Button variant="outline" onClick={retry}>Try again</Button></div>
  if (!plans.length) return <p className="mt-3 mb-0">{project.blueprint_availability === 'unavailable' ? 'The client has no floor plan. The designer draws it.' : project.blueprint_availability === 'later' ? 'The client sends the floor plan later.' : 'No file yet.'}</p>
  return <ul className="mt-3 mb-0 flex list-none flex-col gap-4 p-0">{plans.map(plan => <li key={plan.id}>
    <a href={originalFloorPlanHref(project.id, plan.id)} target="_blank" rel="noopener noreferrer" className="flex min-h-14 items-center gap-3 rounded-xl border border-border px-4 py-3 text-foreground no-underline transition-colors duration-150 hover:bg-accent focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring">
      <Icon name="plan" className="size-6"/><span className="min-w-0 flex-1 wrap-anywhere"><span className="font-semibold underline underline-offset-3">{planName(plan)}</span><span className="block text-[15px] text-muted-foreground">{fileType(plan)}, {fileSize(plan.file_size)}</span></span>
    </a>
  </li>)}</ul>
}

/** A client's request until a designer is on it: what was asked, the files, and the Admin's decision. */
export function RequestTab({ project, workflow, stage, planData, decisions, jump, onJumped, onAct, onChanged }) {
  useEffect(() => {
    if (!jump) return
    const title = document.getElementById('decision-title')
    title?.focus({ preventScroll: true })
    title?.scrollIntoView?.({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
    onJumped()
  }, [jump, onJumped])
  const client = project.client_name || 'the client', history = workflow?.history || []
  const sent = history.findLast(event => event.stage === 'submitted'), returned = history.findLast(event => event.stage === 'returned_to_client')
  const terms = decisions?.find(item => item.subject_type === 'process_terms')
  return <div className="flex flex-col gap-8">
    <div className="grid grid-cols-2 items-start gap-x-14 gap-y-9 max-[1080px]:grid-cols-1">
      <section aria-labelledby="request-title">
        <PartHeading id="request-title" title="The request"><PartAction id="details-edit" about="project details" onClick={() => onAct('edit', 'details-edit')}>Edit</PartAction></PartHeading>
        <DetailsList items={[['Sent', sent ? messageDay(sent.created_at) : messageDay(project.created_at)], ['Contact', project.contact_number], ['Location', project.location], ['Work', workText(project)], ['Includes', includesText(project)], ...projectFacts(project),
          ['Designer', project.preferred_designer_name ? `Asked for ${project.preferred_designer_name}` : 'No preference'], ['Terms', terms ? `Agreed to version ${terms.subject_version}` : null]]}/>
      </section>
      <section aria-labelledby="files-title"><PartHeading id="files-title" title="Floor plan"/><RequestFiles project={project} planData={planData}/></section>
    </div>
    <div className="border-t border-border pt-7">
      {stage === 'submitted' ? <Decision projectId={project.id} client={client} workflow={workflow} onChanged={onChanged}/>
        : stage === 'returned_to_client' ? <section aria-labelledby="returned-title"><PartHeading id="returned-title" title="What you asked for"/><p className="mt-3 mb-0 max-w-[640px] leading-relaxed whitespace-pre-line wrap-anywhere">{returned?.note || 'No note was recorded.'}</p></section>
          : <Assign project={project} onChanged={onChanged}/>}
    </div>
  </div>
}
