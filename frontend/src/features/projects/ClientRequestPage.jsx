import { useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { PageSection } from '../../components/ui/page-section.jsx'
import { Skeleton } from '../../components/ui/skeleton.jsx'
import { leaveNote } from '../../lib/leftNote.js'
import { useLoaded } from '../../lib/useLoaded.js'
import { cn } from '../../lib/utils.js'
import { getProjectHref } from '../../routes/projectRoutes.js'
import { ClientCrumb } from './ClientCrumb.jsx'
import { LoadProblem } from './HomePage.jsx'
import { ProcessTerms, TermsAgreement } from './ProcessTerms.jsx'
import { allowedLayoutsForScopes, intakePayload, intakeValues, localToday, plainAmount } from './projectIntake.js'
import { BudgetFields, FloorFiles, PlaceFields, PlanFields, WorkFields } from './RequestFields.jsx'
import { checkFloors, checkRequest, focusFirst, newFloor, problemCount, useRequestSend } from './requestParts.js'

const optional = request => request.catch(failure => { if (failure.name === 'AbortError' || failure.status === 401) throw failure; return null })
/** Only the terms are needed to go on. Without the designers or the extra charge a request can still be sent. */
async function loadStart(signal) {
  const [terms, rules, designers] = await Promise.all([workflowRequest('/client/process-terms', { signal }), optional(workflowRequest('/client/upload-rules', { signal })), optional(workflowRequest('/client/designers', { signal }))])
  return { terms, rules, designers: designers || [] }
}

/** Two steps: read the terms, then tell VED about the project. */
function RequestSteps({ at }) {
  return <ol aria-label="Steps of the request" className="m-0 mb-7 grid max-w-155 list-none grid-cols-2 gap-2 p-0">{['Process and terms', 'Your project'].map((label, index) => <li key={label} aria-current={index === at ? 'step' : undefined}>
    <span className={cn('block h-2 rounded-sm transition-colors duration-250', index < at ? 'bg-foreground' : index === at ? 'bg-primary' : 'bg-border')}/>
    <span className={cn('mt-2 block font-semibold', index > at && 'text-muted-foreground')}>{label}</span>
    <span className="block text-[15px] text-muted-foreground">{index < at ? 'Done' : `Step ${index + 1} of 2`}</span>
  </li>)}</ol>
}

export function ClientRequestPage() {
  const { data, state, retry, reload } = useLoaded(loadStart)
  const [step, setStep] = useState(0), [agreedTo, setAgreedTo] = useState(null), [tried, setTried] = useState(false), [changedTerms, setChangedTerms] = useState(false)
  const [values, setValues] = useState(() => ({ ...intakeValues(), designer: '', size: '' })), [rows, setRows] = useState(() => [newFloor()])
  const title = useRef(null), formElement = useRef(null), moved = useRef(false), requestId = useRef(crypto.randomUUID())
  const { busy, failure, projectId, send } = useRequestSend()
  useEffect(() => { if (moved.current) { window.scrollTo(0, 0); title.current?.focus({ preventScroll: true }) } moved.current = true }, [step])

  if (state === 'loading') return <Loading label="Loading the process and terms…" className="gap-7"><Skeleton className="h-10 w-60"/><Skeleton className="h-14 max-w-155"/><Skeleton className="h-60"/></Loading>
  if (state === 'error') return <><ClientCrumb/><PageHeading title="New request"/><LoadProblem onRetry={retry}/></>

  const { terms, rules, designers } = data
  const agreed = terms.version == null || agreedTo === terms.version
  const files = values.blueprintAvailability === 'available_now', allowed = allowedLayoutsForScopes(values.serviceScopes)
  const wrong = { ...checkRequest(values, { today: localToday(), sizeNeeded: true }), ...(files && checkFloors(rows, allowed)) }
  const form = { values, errors: tried ? wrong : {}, disabled: busy || Boolean(projectId), put: changes => setValues(current => ({ ...current, ...changes })) }
  const goTo = next => { setTried(false); setStep(next) }

  function begin(event) {
    event.preventDefault()
    if (agreed) { setChangedTerms(false); goTo(1); return }
    setTried(true); event.currentTarget.elements.namedItem('terms')?.focus()
  }
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setTried(true)
    if (Object.keys(wrong).length) { focusFirst(formElement.current, wrong); return }
    const { designer, size, ...details } = values
    const request = async () => {
      try {
        const body = { ...intakePayload({ ...details, allocatedBudget: plainAmount(details.allocatedBudget) }), terms_version: terms.version ?? null, request_id: requestId.current, preferred_designer_id: designer ? Number(designer) : null }
        return (await workflowRequest('/client/projects', { method: 'POST', body })).id
      } catch (problem) {
        // VED changed the text meanwhile: read it again. Everything typed so far stays.
        if (problem.code === 'TERMS_NOT_AGREED') { await reload(); setAgreedTo(null); setChangedTerms(true); goTo(0) }
        throw problem
      }
    }
    const id = await send({ request, rows: files ? rows : [], allowed, size: values.blueprintAvailability === 'unavailable' && size.trim(), onSent: row => setRows(current => current.map(item => item.id === row ? { ...item, sent: true } : item)) })
    if (id) { leaveNote('Your request was sent to VED.'); window.location.replace(getProjectHref(id)) }
  }

  return <div>
    <ClientCrumb/>
    <PageHeading title={<span ref={title} tabIndex={-1} className="outline-none">New request</span>}/>
    <RequestSteps at={step}/>
    {step === 0 ? <form noValidate onSubmit={begin}>
      {changedTerms && <Alert variant="warning" className="mb-6">VED changed the process and terms. Read them again. What you typed is still there.</Alert>}
      <ProcessTerms terms={terms} rules={rules}/>
      <PageSection>
        {terms.version != null && <TermsAgreement terms={terms} agreed={agreed} error={tried && !agreed && 'Tick this box to continue.'} onChange={yes => setAgreedTo(yes ? terms.version : null)}/>}
        <div className="flex flex-wrap gap-2.5"><Button type="submit" className="min-h-12 phone:w-full">Continue to your project</Button><Button asChild variant="ghost" className="min-h-12 phone:w-full"><a href="#/app">Cancel</a></Button></div>
      </PageSection>
    </form> : <form ref={formElement} noValidate onSubmit={submit}>
      <PageSection title="Name and place"><PlaceFields form={form}/></PageSection>
      <PageSection title="The work"><WorkFields form={form}/></PageSection>
      <PageSection title="Budget and start"><BudgetFields form={form} designers={designers}/></PageSection>
      <PageSection title="Floor plan"><PlanFields form={form} sizeNeeded><FloorFiles rows={rows} setRows={setRows} allowed={allowed} errors={form.errors} disabled={busy}/></PlanFields></PageSection>
      <PageSection>
        {tried && Object.keys(wrong).length > 0 && <Alert variant="destructive">{problemCount(wrong)}</Alert>}
        {failure && <Alert variant="destructive">{projectId ? 'VED has your request, but not everything arrived. ' : ''}{failure.message}{projectId && ' Send the rest again, or add it later from the project page.'}</Alert>}
        <div className="flex flex-wrap gap-2.5">
          <Button type="submit" className="min-h-12 phone:w-full" aria-disabled={busy || undefined}>{busy ? 'Sending…' : projectId ? 'Send the rest' : 'Send the request'}</Button>
          {projectId ? <Button asChild variant="outline" className="min-h-12 phone:w-full"><a href={getProjectHref(projectId)}>Open the project</a></Button> : <Button variant="outline" className="min-h-12 phone:w-full" disabled={busy} onClick={() => goTo(0)}>Back</Button>}
        </div>
      </PageSection>
    </form>}
  </div>
}
