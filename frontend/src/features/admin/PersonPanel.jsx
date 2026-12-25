import { useMemo, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Checkbox } from '../../components/ui/checkbox.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { ChoiceGroup, FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Input } from '../../components/ui/input.jsx'
import { SidePanel } from '../../components/ui/side-panel.jsx'
import { useSend } from '../../lib/useSend.js'
import { getProjectHref } from '../../routes/projectRoutes.js'
import { PasswordField } from '../auth/AuthFields.jsx'
import { DetailsList } from '../projects/DetailsList.jsx'
import { count } from './catalogWords.js'
import { accountBody, accountErrors, accountForm, firstName, projectsOf, signsIn } from './people.js'

const NARROW = 'w-[min(560px,100vw)]', PAIR = 'grid grid-cols-2 items-start gap-4 phone:grid-cols-1'
const Kind = ({ name, children }) => <>{name}<span className="block text-[15px] text-muted-foreground">{children}</span></>
const ROLES = [['CLIENT', <Kind key="client" name="Client">Sends requests, and approves plans and bids.</Kind>], ['DESIGNER', <Kind key="designer" name="Designer">Draws plans and prepares estimates.</Kind>]]

/** The form of an account. Without a `person` it makes a new one. */
export function AccountPanel({ person, role = 'CLIENT', returnTo, onSaved, onClose }) {
  const start = useMemo(() => ({ ...accountForm(person), ...!person && { role } }), [person, role])
  const [form, setForm] = useState(start), [tried, setTried] = useState(false), [taken, setTaken] = useState('')
  const revision = useRef(person?.revision), username = useRef(null)
  const { busy, error, run } = useSend()
  const wrong = accountErrors(form, person), shown = tried ? wrong : {}
  const put = change => setForm(current => ({ ...current, ...change }))
  const text = (key, props) => ({ autoComplete: 'off', value: form[key], onChange: event => put({ [key]: event.target.value }), ...props })
  const first = person && firstName(person)

  async function save() {
    setTried(true); setTaken('')
    if (Object.keys(wrong).length) return
    await run(async () => {
      let saved
      try { saved = await workflowRequest(`/admin/accounts${person ? `/${person.id}` : ''}`, { method: person ? 'PUT' : 'POST', body: accountBody(form, person, revision.current) }) } catch (failure) {
        if (failure.status === 409 && /username/i.test(failure.message)) {
          setTaken('Someone else has this username. Choose another one.'); setTimeout(() => username.current?.focus())
          throw new Error('Change the username to save.', { cause: failure })
        }
        const newest = failure.status === 409 && person && (await workflowRequest('/admin/accounts')).find(one => one.id === person.id)
        if (!newest || newest.revision === revision.current) throw failure
        revision.current = newest.revision
        throw new Error('This account changed while you were typing. Your entries are still here. Check them, then save again.', { cause: failure })
      }
      await onSaved(saved)
    })
  }

  return <SidePanel title={person ? `Edit ${person.label}` : 'Create an account'} className={NARROW} submit={person ? 'Save changes' : 'Create account'} busy={busy} dirty={JSON.stringify(form) !== JSON.stringify(start)} returnTo={returnTo} onSubmit={save} onClose={onClose}
    error={tried && Object.keys(wrong).length ? 'Correct the marked fields to save.' : error}>
    <div className="flex flex-col gap-4.5">
      {person?.assigned_projects ? <p className="m-0 text-muted-foreground">{person.role === 'CLIENT' ? 'Client' : 'Designer'}. This can’t change while {first} has a project.</p>
        : <ChoiceGroup legend="Kind of account" options={ROLES} value={form.role} onChange={kind => put({ role: kind })}/>}
      <div className={PAIR}>
        <FormField label="First name" hint={person && !person.first_name ? `Now saved as ${person.label}.` : undefined} error={shown.first_name}>{props => <Input maxLength={80} {...text('first_name', props)}/>}</FormField>
        <FormField label="Last name" error={shown.last_name}>{props => <Input maxLength={80} {...text('last_name', props)}/>}</FormField>
      </div>
      <FormField label="Middle name" optional>{props => <Input maxLength={80} {...text('middle_name', props)}/>}</FormField>
      <FormField label="Email" optional hint="Messages, and codes for a new password, go here." error={shown.email}>{props => <Input type="email" maxLength={320} {...text('email', props)}/>}</FormField>
      <div className={PAIR}>
        <FormField label="Phone number" error={shown.phone_number}>{props => <Input type="tel" maxLength={64} {...text('phone_number', props)}/>}</FormField>
        <FormField label="Location" error={shown.location}>{props => <Input maxLength={500} {...text('location', props)}/>}</FormField>
      </div>
      <FormField label="Username" optional={Boolean(person?.google_linked)} hint={person ? undefined : 'They can also sign in with their email.'} error={shown.username || taken}>{props => <Input ref={username} maxLength={80} autoCapitalize="none" spellCheck={false} {...text('username', props)}/>}</FormField>
      <PasswordField label={person?.username ? 'New password' : 'First password'} optional={Boolean(person?.username || person?.google_linked)} hint={person?.username ? 'Leave it empty to keep the one they have.' : 'At least 8 characters. Give it to them yourself, never in a project note.'} error={shown.password} autoComplete="new-password" value={form.password} onChange={event => put({ password: event.target.value })}/>
      {person && <label className="flex min-h-11 w-fit cursor-pointer items-start gap-3 py-1"><Checkbox checked={form.disabled} onChange={event => put({ disabled: event.target.checked })}/><span>Block sign-in for this person<span className="block text-[15px] text-muted-foreground">{first} stays in this list, so you can let them in again.</span></span></label>}
      {person && <p className="m-0 text-muted-foreground">Saving signs {first} out everywhere.</p>}
    </div>
  </SidePanel>
}

/** Everything about one person, with the ways to change it. */
export function PersonPanel({ person, projects, returnTo, onEdit, onWrite, onAllowed, onRemoved, onClose }) {
  const [removing, setRemoving] = useState(false)
  const { busy, error, run } = useSend()
  const first = firstName(person), mine = projectsOf(person, projects), many = person.assigned_projects
  const allow = () => !busy && run(async () => {
    const form = { ...accountForm(person), disabled: false }
    if (Object.keys(accountErrors(form, person)).length) throw new Error(`Some details of ${first} are missing. Choose Edit, fill them in, and take off the block there.`)
    await onAllowed(await workflowRequest(`/admin/accounts/${person.id}`, { method: 'PUT', body: accountBody(form, person, person.revision) }))
  })
  const remove = () => run(async () => { await workflowRequest(`/admin/accounts/${person.id}`, { method: 'DELETE', body: { expected_revision: person.revision } }); await onRemoved(person) })
  return <SidePanel title={person.label} description={person.role === 'CLIENT' ? 'Client' : 'Designer'} className={NARROW} returnTo={returnTo} onClose={onClose}>
    {person.disabled && <Alert variant="warning"><p className="m-0">{first} is blocked and can’t sign in. Their projects are kept.</p><Button className="mt-3" aria-disabled={busy || undefined} onClick={allow}>Let {first} sign in again</Button>{error && !removing && <p role="alert" className="mt-3 mb-0 font-semibold text-destructive">{error}</p>}</Alert>}
    <div>
      <DetailsList items={[['Email', person.email || 'No email'], ['Phone', person.phone_number], ['Location', person.location], ['Username', person.username], ['Signs in with', signsIn(person)]]}/>
      <div className="mt-5 flex flex-wrap gap-2.5"><Button variant="outline" onClick={onEdit}><Icon name="edit"/>Edit</Button>{person.email && !person.disabled && <Button variant="outline" onClick={onWrite}><Icon name="message"/>Write a message</Button>}</div>
    </div>
    <section><h3 className="m-0 text-[19px] leading-tight font-semibold">Projects</h3>
      {!projects ? <p className="mt-2 mb-0 text-muted-foreground">{count(many, 'project', 'projects')}. Their names did not load.</p> : !mine.length ? <p className="mt-2 mb-0 text-muted-foreground">No projects yet</p>
        : <ul className="m-0 mt-1.5 list-none p-0">{mine.map(project => <li key={project.id} className="border-b border-border"><a href={getProjectHref(project.id)} className="flex min-h-11 items-center py-2 font-semibold wrap-anywhere text-foreground underline underline-offset-3">{project.name}</a></li>)}</ul>}
    </section>
    <Button variant="destructive" className="self-start" onClick={() => setRemoving(true)}>Remove {first}</Button>
    {removing && <ConfirmDialog title={`Remove ${person.label}?`} description={`${first} can no longer sign in. The profile, the password and the Google link are deleted, and this cannot be undone. Projects, files and history are kept.`} confirm={`Remove ${first}`} keep={`Keep ${first}`} variant="destructive" busy={busy} error={error} onConfirm={remove} onClose={() => setRemoving(false)}>
      {many > 0 && <p className="m-0">{count(many, 'project is', 'projects are')} still theirs. Choose someone else for {many === 1 ? 'it' : 'them'} afterwards.</p>}
    </ConfirmDialog>}
  </SidePanel>
}
