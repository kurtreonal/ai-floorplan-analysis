import { useEffect, useRef, useState } from 'react'
import { createProject } from '../../api/projects.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { ChoiceGroup, FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { PageSection } from '../../components/ui/page-section.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { refreshMenuCounts } from '../../components/useMenuCounts.js'
import { getAdminHref, getProjectHref } from '../../routes/projectRoutes.js'
import { intakePayload, intakeValues, localToday, SERVICE_CATEGORIES, SERVICE_SCOPES } from './projectIntake.js'
import { useAccounts } from './useAccounts.js'

const PLAN_CHOICES = [['available_now', 'Available now'], ['later', 'The client sends it later'], ['unavailable', 'There is none, draw it from scratch']]
const PAIR = 'grid grid-cols-2 gap-x-5 gap-y-4.5 phone:grid-cols-1 wide:grid-cols-3 wide:gap-x-8'
const FIELDS = ['client', 'contactNumber', 'name', 'location', 'allocatedBudget', 'serviceCategory', 'serviceScopes', 'blueprintAvailability', 'preferredStartDate', 'designer']

/** "₱85,000" is a fine answer for 85000. */
const amount = value => String(value).replace(/[₱,\s]/g, '')

function check(values, today) {
  return {
    client: values.client ? '' : 'Choose a client.',
    contactNumber: /^[+0-9() .-]{7,64}$/.test(values.contactNumber.trim()) ? '' : 'Enter a phone number with at least 7 digits.',
    name: values.name.trim() ? '' : 'Enter a project name.',
    location: values.location.trim() ? '' : 'Enter the location.',
    allocatedBudget: /^\d{1,12}(\.\d{1,2})?$/.test(amount(values.allocatedBudget)) ? '' : 'Enter an amount in numbers, for example 85000.',
    serviceCategory: values.serviceCategory ? '' : 'Choose one.',
    serviceScopes: values.serviceScopes.length ? '' : 'Choose at least one.',
    blueprintAvailability: values.blueprintAvailability ? '' : 'Choose one.',
    preferredStartDate: !values.preferredStartDate || values.preferredStartDate >= today ? '' : 'Choose today or a later date.',
    designer: values.designer ? '' : 'Choose a designer.',
  }
}

function problem(failure) {
  if (failure.status === 401) { window.location.replace('#/signin?reason=session-expired'); return '' }
  if (failure.status === 403) return 'Your account can’t create projects.'
  if (failure.status === 422) return 'VED did not accept these details. Check them, for example the phone number and the date.'
  return failure.status === 503 ? 'VED can’t save projects right now. What you typed stays here. Try again in a few minutes.'
    : 'The answer did not arrive, so the project may exist already. Look in Projects before you try again.'
}

/** People with the same name get their username behind it. */
const options = people => people.map(person => <option key={person.id} value={person.id}>{people.filter(other => other.label === person.label).length > 1 ? `${person.label} (${person.username})` : person.label}</option>)

/** An Admin starts a project for a client who has an account. */
export function NewProjectPage() {
  const clients = useAccounts('CLIENT'), designers = useAccounts('DESIGNER')
  const [values, setValues] = useState(() => ({ ...intakeValues(), client: '', designer: '' }))
  const [tried, setTried] = useState(false), [busy, setBusy] = useState(false), [failed, setFailed] = useState('')
  const form = useRef(null), request = useRef(null)
  useEffect(() => () => request.current?.abort(), [])

  const today = localToday(), errors = check(values, today), wrong = FIELDS.filter(key => errors[key])
  // A date in the past is wrong at once; the rest is said after the first try.
  const errorOf = key => tried || key === 'preferredStartDate' ? errors[key] : ''
  const put = changes => setValues(current => ({ ...current, ...changes }))
  const field = (key, props) => ({ name: key, value: values[key], disabled: busy, onChange: event => put({ [key]: event.target.value }), ...props })
  function pickClient(event) {
    const phoneOf = id => clients.people?.find(person => String(person.id) === id)?.phone_number || ''
    const id = event.target.value, own = values.contactNumber && values.contactNumber !== phoneOf(values.client)
    put({ client: id, ...(!own && { contactNumber: phoneOf(id) }) })
  }

  async function create(event) {
    event.preventDefault()
    if (busy) return
    setTried(true); setFailed('')
    if (wrong.length) {
      const first = form.current.elements.namedItem(wrong[0])
      ;(first instanceof RadioNodeList ? first[0] : first)?.focus()
      return
    }
    const controller = request.current = new AbortController()
    setBusy(true)
    try {
      const { client, designer, ...details } = values
      const project = await createProject({ ...intakePayload({ ...details, allocatedBudget: amount(details.allocatedBudget) }, false, true), client_id: Number(client), designer_id: Number(designer) }, { signal: controller.signal })
      if (controller.signal.aborted) return
      refreshMenuCounts()
      window.location.assign(getProjectHref(project.id))
    } catch (failure) {
      if (controller.signal.aborted) return
      setFailed(problem(failure)); setBusy(false)
    }
  }

  const loadError = clients.error || designers.error
  return <div>
    <nav aria-label="Breadcrumb"><a href="#/app/projects" className="inline-flex min-h-9 items-center text-[15px] text-muted-foreground underline underline-offset-3 hover:text-foreground focus-visible:outline-3 focus-visible:outline-ring">Projects</a></nav>
    <PageHeading title="New project"/>
    {loadError && <Alert variant="destructive" className="mb-5">The clients and designers could not be loaded. Open this page again.</Alert>}
    <form ref={form} noValidate onSubmit={create}>
      <PageSection title="Client"><div className={PAIR}>
        <FormField label="Client account" error={errorOf('client')} hint={<>No account yet? <a href={getAdminHref('users')} className="text-inherit underline underline-offset-3">Create one in People</a>.</>}>{props => <NativeSelect {...field('client', props)} onChange={pickClient}><option value="">{clients.people ? 'Choose a client' : 'Loading…'}</option>{options(clients.people || [])}</NativeSelect>}</FormField>
        <FormField label="Contact number" error={errorOf('contactNumber')}>{props => <Input type="tel" maxLength={64} autoComplete="off" {...field('contactNumber', props)}/>}</FormField>
      </div></PageSection>
      <PageSection title="Project"><div className={PAIR}>
        <FormField label="Project name" error={errorOf('name')}>{props => <Input maxLength={255} autoComplete="off" {...field('name', props)}/>}</FormField>
        <FormField label="Location" error={errorOf('location')}>{props => <Input maxLength={500} autoComplete="off" {...field('location', props)}/>}</FormField>
        <FormField label="Budget in pesos" error={errorOf('allocatedBudget')}>{props => <Input inputMode="decimal" autoComplete="off" {...field('allocatedBudget', props)}/>}</FormField>
      </div></PageSection>
      <PageSection title="Work"><div className={PAIR}>
        <ChoiceGroup legend="Type of work" name="serviceCategory" options={SERVICE_CATEGORIES} value={values.serviceCategory} onChange={serviceCategory => put({ serviceCategory })} disabled={busy} error={errorOf('serviceCategory')}/>
        <ChoiceGroup legend="What is included" name="serviceScopes" options={SERVICE_SCOPES} value={values.serviceScopes} onChange={serviceScopes => put({ serviceScopes })} multiple disabled={busy} error={errorOf('serviceScopes')}/>
      </div></PageSection>
      <PageSection title="Plan and start"><div className={PAIR}>
        <ChoiceGroup legend="Floor plan" name="blueprintAvailability" options={PLAN_CHOICES} value={values.blueprintAvailability} onChange={blueprintAvailability => put({ blueprintAvailability })} disabled={busy} error={errorOf('blueprintAvailability')}/>
        <FormField label="Preferred start date" optional error={errorOf('preferredStartDate')}>{props => <Input type="date" min={today} max="9999-12-31" {...field('preferredStartDate', props)}/>}</FormField>
      </div></PageSection>
      <PageSection title="Designer">
        <div className={PAIR}>
        <FormField label="Assign to" error={errorOf('designer')}>{props => <NativeSelect {...field('designer', props)}><option value="">{designers.people ? 'Choose a designer' : 'Loading…'}</option>{options(designers.people || [])}</NativeSelect>}</FormField>
        <FormField label="Instructions for the designer" optional className="col-span-full wide:col-span-2">{props => <Textarea rows={3} maxLength={2000} {...field('designerInstructions', props)}/>}</FormField>
        </div>
      </PageSection>
      <div className="flex flex-col gap-4.5 border-t border-border pt-6">
        {tried && wrong.length > 0 && <Alert variant="destructive">Correct {wrong.length === 1 ? '1 field' : `${wrong.length} fields`} above to create the project.</Alert>}
        {failed && <Alert variant="destructive">{failed}</Alert>}
        <div className="flex flex-wrap gap-2.5"><Button type="submit" className="min-h-12" disabled={busy}>{busy ? 'Creating…' : 'Create project'}</Button><Button asChild variant="outline" className="min-h-12"><a href="#/app/projects">Cancel</a></Button></div>
      </div>
    </form>
  </div>
}
