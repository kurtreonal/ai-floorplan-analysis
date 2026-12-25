import { useState } from 'react'
import { updateProject } from '../../api/projects.js'
import { Button } from '../../components/ui/button.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { useSend } from '../../lib/useSend.js'
import { messageDay } from '../messages/messageDate.js'
import { DetailsList } from './DetailsList.jsx'
import { PartAction, PartHeading } from './PartHeading.jsx'
import { includesText, projectFacts, workText } from './projectWords.js'

const initials = name => name.split(/\s+/).filter(Boolean).map(part => part[0]).filter((_, index, all) => index === 0 || index === all.length - 1).join('').toUpperCase()

function Instructions({ project, onSaved }) {
  const [text, setText] = useState(project.designer_instructions || '')
  const { busy, error, run } = useSend()
  const save = () => run(async () => onSaved(await updateProject(project.id, { designer_instructions: text.trim() || null, expected_details_revision: project.details_revision })))
  return <form className="mt-5 flex flex-col items-start gap-3" onSubmit={event => { event.preventDefault(); save() }}>
    <FormField label="Instructions for the designer" error={error} className="w-full">{props => <Textarea rows={4} maxLength={2000} value={text} disabled={busy} onChange={event => setText(event.target.value)} {...props}/>}</FormField>
    <Button type="submit" variant="outline" disabled={busy || text.trim() === (project.designer_instructions || '')}>{busy ? 'Saving…' : 'Save instructions'}</Button>
  </form>
}

export function OverviewTab({ project, role, onAct, onSaved }) {
  const admin = role === 'ADMIN', client = project.client_name || 'the client', designer = project.designer_name
  const work = [['Work', workText(project)], ['Includes', includesText(project)], ...projectFacts(project)]
  return <div className="grid grid-cols-2 items-start gap-x-14 gap-y-9 max-[1080px]:grid-cols-1">
    <section aria-labelledby="details-title">
      <PartHeading id="details-title" title={admin ? 'Project details' : `What ${client} asked for`}>{admin && <PartAction id="details-edit" about="project details" onClick={() => onAct('edit', 'details-edit')}>Edit</PartAction>}</PartHeading>
      <DetailsList items={admin ? [
        ['Client', <>{project.client_name || 'No client yet'}{project.contact_number && <span className="block text-[15px] text-muted-foreground">{project.contact_number}</span>}
          <span className="block"><PartAction id="client-change" onClick={() => onAct('client', 'client-change')}>Change the client</PartAction></span></>],
        ['Location', project.location], ...work, ['Created', messageDay(project.created_at)],
      ] : [['Contact number', project.contact_number], ['Location', project.location], ...work]}/>
    </section>
    {admin ? <section aria-labelledby="designer-title">
      <PartHeading id="designer-title" title="Designer"><PartAction id="designer-change" about="the designer" onClick={() => onAct('designer', 'designer-change')}>{designer ? 'Change' : 'Choose'}</PartAction></PartHeading>
      <div className="mt-3 flex items-center gap-3">
        {designer && <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground">{initials(designer)}</span>}
        <div className="min-w-0 wrap-anywhere"><p className="m-0 font-semibold">{designer || 'No designer yet'}</p>
          {project.preferred_designer_name && <p className="m-0 text-[15px] text-muted-foreground">{project.preferred_designer_id === project.owner_id ? `The designer ${client} asked for` : `${client} asked for ${project.preferred_designer_name}`}</p>}</div>
      </div>
      <Instructions key={project.details_revision} project={project} onSaved={onSaved}/>
    </section> : <section aria-labelledby="instructions-title">
      <PartHeading id="instructions-title" title="Instructions from VED"/>
      <p className="mt-3 mb-0 leading-relaxed whitespace-pre-line wrap-anywhere">{project.designer_instructions || <span className="text-muted-foreground">No instructions yet.</span>}</p>
    </section>}
  </div>
}
