import { useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { PageSection } from '../../components/ui/page-section.jsx'
import { DetailsList } from './DetailsList.jsx'
import { TermsAgreement, TermsText } from './ProcessTerms.jsx'
import { allowedLayoutsForScopes, intakePayload, intakeValues, localToday, plainAmount } from './projectIntake.js'
import { BudgetFields, FloorFiles, PlaceFields, PlanFields, WorkFields } from './RequestFields.jsx'
import { SentFiles } from './SentFiles.jsx'
import { checkFloors, checkRequest, focusFirst, newFloor, problemCount, useRequestSend } from './requestParts.js'
import { requestDetails } from './projectWords.js'

const IN_DETAILS = ['name', 'location', 'contactNumber', 'serviceCategory', 'serviceScopes', 'allocatedBudget', 'preferredStartDate']

/** A request VED sent back (T3.1b): correct it, add files, send it again. `floors`: what VED has already. */
export function ReturnedRequest({ request, floors, onSent }) {
  const [values, setValues] = useState(() => ({ ...intakeValues(request), size: '' }))
  const [rows, setRows] = useState(() => floors.length ? [] : [newFloor()])
  const [open, setOpen] = useState(false), [tried, setTried] = useState(false), [agreedTo, setAgreedTo] = useState(null)
  const [terms, setTerms] = useState(request.terms_to_agree) // Only when the text changed since this Client agreed.
  const formElement = useRef(null), { busy, failure, projectId, send } = useRequestSend()

  const files = values.blueprintAvailability === 'available_now', allowed = allowedLayoutsForScopes(values.serviceScopes)
  const agreed = !terms || agreedTo === terms.version
  const wrong = { ...(files && checkFloors(rows, allowed)), ...checkRequest(values, { today: localToday(), savedDate: request.preferred_start_date }), ...(!agreed && { terms: 'Tick this box to send the request.' }) }
  const showDetails = open || (tried && IN_DETAILS.some(key => wrong[key]))
  const form = { values, errors: tried ? wrong : {}, disabled: busy || Boolean(projectId), put: changes => setValues(current => ({ ...current, ...changes })) }
  const url = `/client/projects/${request.id}/request`

  /** The list becomes a form, and the keyboard goes on in its first field. */
  function change() { setOpen(true); setTimeout(() => formElement.current?.elements.namedItem('name')?.focus()) }
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setTried(true)
    if (Object.keys(wrong).length) { setTimeout(() => focusFirst(formElement.current, wrong)); return }
    const { size, ...details } = values
    const save = async () => {
      try {
        await workflowRequest(url, { method: 'PUT', body: { ...intakePayload({ ...details, allocatedBudget: plainAmount(details.allocatedBudget) }), terms_version: terms?.version ?? null } })
        return request.id
      } catch (problem) {
        // The text changed while editing (T2.2): show the new one, keep what was typed.
        if (problem.code === 'TERMS_NOT_AGREED') await workflowRequest(url).then(fresh => { setTerms(fresh.terms_to_agree); setAgreedTo(null) }).catch(() => {})
        throw problem
      }
    }
    if (await send({ request: save, rows: files ? rows : [], allowed, size: values.blueprintAvailability === 'unavailable' && size.trim(), onSent: row => setRows(current => current.map(item => item.id === row ? { ...item, sent: true } : item)) })) onSent()
  }

  return <form ref={formElement} noValidate onSubmit={submit}>
    <PageSection title="Floor plan">
      <SentFiles floors={floors}/>
      <PlanFields form={form}><FloorFiles rows={rows} setRows={setRows} allowed={allowed} floors={floors} errors={form.errors} disabled={busy} needed={!floors.length}/></PlanFields>
    </PageSection>
    <PageSection title="The rest of your request">
      {showDetails ? <div className="flex flex-col gap-5.5"><PlaceFields form={form}/><WorkFields form={form}/><BudgetFields form={form} savedDate={request.preferred_start_date}/></div>
        : <><DetailsList items={requestDetails(request, true)} className="-mt-2.5"/><Button variant="outline" className="w-fit" onClick={change}>Change these details</Button></>}
    </PageSection>
    {terms && <PageSection title="The process and terms changed"><TermsText body={terms.body}/><TermsAgreement terms={terms} agreed={agreed} disabled={form.disabled} error={form.errors.terms} onChange={yes => setAgreedTo(yes ? terms.version : null)}/></PageSection>}
    <PageSection>
      {tried && Object.keys(wrong).length > 0 && <Alert variant="destructive">{problemCount(wrong)}</Alert>}
      {failure && <Alert variant="destructive">{projectId ? 'VED has your request, but not everything arrived. ' : ''}{failure.message}{projectId && ' Send the rest again.'}</Alert>}
      <div className="flex flex-wrap gap-2.5"><Button type="submit" className="min-h-12 min-w-38 phone:w-full" aria-disabled={busy || undefined}>{busy ? 'Sending…' : projectId ? 'Send the rest' : 'Send again'}</Button>{projectId && <Button variant="outline" className="min-h-12 phone:w-full" onClick={onSent}>Continue without it</Button>}</div>
    </PageSection>
  </form>
}
