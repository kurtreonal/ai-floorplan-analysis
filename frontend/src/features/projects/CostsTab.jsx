import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Badge } from '../../components/ui/badge.jsx'
import { Button } from '../../components/ui/button.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { FormDialog } from '../../components/ui/form-dialog.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { useSend } from '../../lib/useSend.js'
import { getEstimateHref } from '../../routes/projectRoutes.js'
import { messageDay } from '../messages/messageDate.js'
import { localToday } from './projectIntake.js'
import { bidState, dayInText, money, onDay } from './projectSteps.js'
import { PartHeading } from './PartHeading.jsx'

const Unread = ({ what, onRetry }) => <div className="mt-3 flex flex-col items-start gap-3"><p role="alert" className="m-0">{what} could not be loaded.</p><Button variant="outline" onClick={onRetry}>Try again</Button></div>

/** Amounts under each other, as the server worked them out. Nothing is added up here. */
function Amounts({ rows, total }) {
  return <dl className="m-0">{rows.map(([label, value]) => <div key={label} className="flex justify-between gap-4 border-b border-border py-2.5"><dt className="min-w-0">{label}</dt><dd className="m-0 text-right tabular-nums">{value}</dd></div>)}
    {total && <div className="flex justify-between gap-4 pt-3 text-[19px] font-semibold"><dt>Total</dt><dd className="m-0 text-right tabular-nums">{total}</dd></div>}</dl>
}
const percent = value => `${Number(value)}%`
const bidRows = (bid, admin) => { const say = amount => money(amount, bid.currency); return [
  ['Materials', say(bid.material_total)], [admin ? `Extra charges, ${percent(bid.extra_charge_percent)}` : 'Extra charges', say(bid.extra_charge_amount)],
  [admin ? `Labor, ${say(bid.labor_rate)} per m² for ${Number(bid.floor_area_square_meters)} m²` : 'Labor', say(bid.labor_amount)], [admin ? `Markup, ${percent(bid.markup_percent)}` : 'Markup', say(bid.markup_amount)]] }

/** The Admin's final bid: the approved materials, plus labor for a floor area, extra charges and markup. */
function FinalBid({ projectId, client, costs, rates, ready, onChanged }) {
  const now = bidState(costs)
  const [area, setArea] = useState(now?.bid?.floor_area_square_meters ?? '')
  const { busy, error, setError, run } = useSend()
  if (!now) return <Unread what="The final bid" onRetry={onChanged}/>
  function save(event) {
    event.preventDefault()
    if (!(Number(area) > 0)) { setError('Enter the floor area in square meters.'); return }
    run(async () => { await workflowRequest(`/projects/${projectId}/bid-finalizations`, { method: 'POST', body: { floor_area_square_meters: String(area) } }); await onChanged() })
  }
  const { bids } = costs, { bid, state } = now, bom = bids.approved_bom
  const earlier = bids.finalizations.filter(item => item !== bid)
  const canSave = bom && !bom.incomplete && bom.currency
  const unset = rates && ['extra_charge_percent', 'labor_rate_per_square_meter', 'markup_percent'].some(rate => rates[rate] == null)
  return <>
    {state === 'no-list' ? <p className="mt-3 mb-0">{ready ? `Send the material list to ${client} first. The final bid is made from it.` : `You make it after ${client} approves the plan and its materials.`}</p>
      : !bid && bom.incomplete ? <p className="mt-3 mb-0">Some materials have no price or no measured length. Fix them in the material list, then approve the plan again.</p>
        : !bid && !bom.currency ? <p className="mt-3 mb-0">The material list uses more than one currency, so it has no single total.</p>
          : <p className="mt-3 mb-0">{now.replaced ? 'The plan or its prices changed, so the last final bid no longer counts. ' : 'Made from the plan and its materials. '}Labor uses the floor area.</p>}
    {bid && <div className="mt-3"><Amounts rows={bidRows(bid, true)} total={money(bid.grand_total, bid.currency)}/><p className="mt-1.5 mb-0 text-[15px] text-muted-foreground">Saved {onDay(bid.finalized_at)}{bid.finalized_by_name && ` by ${bid.finalized_by_name}`}, as version {now.quotation?.version}.</p></div>}
    {canSave && <form className="mt-4 flex flex-col items-start gap-4" onSubmit={save} noValidate>
      <FormField label="Floor area in m²" className="w-full max-w-50">{props => <Input type="number" min="0.01" step="0.01" value={area} disabled={busy} onChange={event => { setArea(event.target.value); setError('') }} {...props}/>}</FormField>
      {!bid && <div className="w-full"><Amounts rows={[['Materials', money(bom.total, bom.currency)], ...(rates?.kind === 'preview' ? [['Extra charges', rates.extra_charge_percent == null ? 'Not set' : percent(rates.extra_charge_percent)], ['Labor', rates.labor_rate_per_square_meter == null ? 'Not set' : `${money(rates.labor_rate_per_square_meter, bom.currency)} per m²`], ['Markup', rates.markup_percent == null ? 'Not set' : percent(rates.markup_percent)]] : [])]}/>
        <p className="mt-2 mb-0 text-[15px] text-muted-foreground">{unset ? <>Set the missing rates in <a href="#/app/settings?section=defaults" className="font-semibold text-foreground underline underline-offset-3">Settings</a> first.</> : 'VED works out the total when you save.'}</p></div>}
      <FieldError>{error}</FieldError>
      <Button type="submit" variant={bid ? 'outline' : 'default'} disabled={busy}>{busy ? 'Saving…' : bid ? 'Save again as a new version' : 'Save the final bid'}</Button>
    </form>}
    {earlier.length > 0 && <details className="group mt-4"><summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 font-semibold focus-visible:outline-3 focus-visible:outline-ring">Earlier final bids<Icon name="down" className="transition-transform duration-200 group-open:rotate-180"/></summary>
      <ul className="m-0 flex list-none flex-col gap-6 p-0">{earlier.map(item => <li key={item.id}><p className="m-0 font-semibold">{messageDay(item.finalized_at)}{item.finalized_by_name && `, ${item.finalized_by_name}`}</p><Amounts rows={bidRows(item, true)} total={money(item.grand_total, item.currency)}/></li>)}</ul></details>}
  </>
}

function quotationStatus(quotation, decision, replaced) {
  if (decision) return decision.decision === 'approved' ? [`${decision.agreed_price ? 'Agreed' : 'Approved'} ${dayInText(decision.decided_at)}`, 'success'] : [`Rejected ${dayInText(decision.decided_at)}`, 'destructive']
  if (replaced) return ['Replaced', 'default']
  if (quotation.published_at) return [`Sent ${dayInText(quotation.published_at)}`, 'default']
  return quotation.valid_until && quotation.valid_until < localToday() ? ['Expired', 'default'] : ['Not published', 'warning']
}
const EMPTY = { scope_summary: '', amount: '', currency: 'PHP', valid_until: '' }

function QuotationDialog({ projectId, start, returnTo, onChanged, onClose }) {
  const [form, setForm] = useState(start), [wrong, setWrong] = useState({})
  const { busy, error, run } = useSend()
  const field = key => ({ value: form[key], disabled: busy, onChange: event => { setForm(current => ({ ...current, [key]: event.target.value })); setWrong(current => ({ ...current, [key]: undefined })) } })
  async function save() {
    const body = { scope_summary: form.scope_summary.trim(), amount: String(form.amount), currency: form.currency, valid_until: form.valid_until || null }
    const found = { ...(body.scope_summary ? {} : { scope_summary: 'Describe what the price covers.' }), ...(Number(form.amount) > 0 ? {} : { amount: 'Enter an amount.' }) }
    setWrong(found)
    if (!Object.keys(found).length && await run(async () => { await workflowRequest(`/projects/${projectId}/quotations`, { method: 'POST', body }); await onChanged() })) onClose()
  }
  return <FormDialog title="Write a quotation" description="It is saved as a new version. The client sees it only after you publish it." submit="Save the quotation" busy={busy} error={error} returnTo={returnTo} onSubmit={save} onClose={onClose}>
    <FormField label="What the price covers" error={wrong.scope_summary}>{props => <Textarea rows={4} maxLength={2000} {...field('scope_summary')} {...props}/>}</FormField>
    <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-4"><FormField label="Amount" error={wrong.amount}>{props => <Input type="number" min="0.01" step="0.01" {...field('amount')} {...props}/>}</FormField>
      <FormField label="Currency">{props => <NativeSelect {...field('currency')} {...props}><option>PHP</option><option>USD</option></NativeSelect>}</FormField></div>
    <FormField label="Valid until" optional>{props => <Input type="date" min={localToday()} {...field('valid_until')} {...props}/>}</FormField>
  </FormDialog>
}

function Quotations({ projectId, costs, admin, onChanged }) {
  const { quotations, decisions, bids } = costs
  const [writing, setWriting] = useState(null)
  const { busy, error, run } = useSend()
  if (!quotations) return <Unread what="The quotations" onRetry={onChanged}/>
  const current = bids?.finalizations.find(item => item.id === bids.current_finalization_id)?.quotation_id
  const publish = quotation => run(async () => { await workflowRequest(`/projects/${projectId}/quotations/${quotation.id}/publish`, { method: 'POST' }); await onChanged() })
  return <>
    {!quotations.length ? <p className="mt-3 mb-0 text-muted-foreground">No quotations yet.</p> : <ul className="mt-1 mb-0 list-none p-0">{quotations.map(quotation => {
      const finalBid = quotation.source === 'bid_finalization', replaced = finalBid && Boolean(bids) && quotation.id !== current
      const [status, variant] = quotationStatus(quotation, decisions?.find(item => item.subject_type === 'quotation' && item.subject_id === quotation.id), replaced)
      return <li key={quotation.id} className="border-b border-border py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5"><span className="font-semibold">Version {quotation.version}</span><Badge variant={variant}>{status}</Badge><span className="ml-auto font-semibold tabular-nums">{money(quotation.amount, quotation.currency)}</span></div>
        <p className="mt-1.5 mb-0 leading-normal wrap-anywhere text-muted-foreground">{quotation.scope_summary}{quotation.valid_until && ` Valid until ${messageDay(`${quotation.valid_until}T00:00:00`)}.`}</p>
        {admin && <div className="mt-2 flex flex-wrap gap-2.5">{status === 'Not published' && <Button variant="outline" disabled={busy} aria-label={`Publish version ${quotation.version}`} onClick={() => publish(quotation)}>Publish</Button>}
          <Button id={`quotation-copy-${quotation.id}`} variant="ghost" className="-ml-1.5 px-1.5 underline underline-offset-3" disabled={busy} aria-label={`Write a new one from this, version ${quotation.version}`} onClick={() => setWriting({ start: { scope_summary: quotation.scope_summary, amount: quotation.amount, currency: quotation.currency, valid_until: '' }, returnTo: `quotation-copy-${quotation.id}` })}>Write a new one from this</Button></div>}
      </li>
    })}</ul>}
    <FieldError className="mt-3">{error}</FieldError>
    {admin && <Button id="quotation-new" variant="outline" className="mt-4" disabled={busy} onClick={() => setWriting({ start: EMPTY, returnTo: 'quotation-new' })}>Write a quotation</Button>}
    {writing && <QuotationDialog projectId={projectId} {...writing} onChanged={onChanged} onClose={() => setWriting(null)}/>}
  </>
}

function MaterialList({ project, client, approved, admin, missing, onChanged }) {
  const [asking, setAsking] = useState(false)
  const { busy, error, run } = useSend()
  const estimate = approved?.estimate, count = estimate?.items?.length
  const send = async () => { if (await run(async () => { await workflowRequest(`/projects/${project.id}/approved-bom`, { method: 'POST' }); await onChanged() })) setAsking(false) }
  if (approved === undefined) return <Loading label="Loading the material list…" className="mt-5"/>
  if (!approved) return <Unread what="The material list" onRetry={onChanged}/>
  return <>
    <p className="mt-3 mb-0">{estimate ? <>{count} {count === 1 ? 'item' : 'items'}{estimate.incomplete ? ', some without a price or a length' : ', all with a price'}. {approved.decision?.decision === 'approved' ? `This is the list ${client} approved.` : `${client} can see this list.`}</> : `It follows from the plans. ${client} sees it once VED approves a plan.`}</p>
    {estimate?.total != null && estimate.currency && <p className="mt-1.5 mb-0">Total <strong className="font-semibold tabular-nums">{money(estimate.total, estimate.currency)}</strong>{project.allocated_budget != null && <span className="text-muted-foreground">, for a budget of {money(project.allocated_budget)}</span>}</p>}
    <FieldError className="mt-3">{!asking && error}</FieldError>
    <div className="mt-4 flex flex-wrap gap-2.5">
      <Button asChild variant="outline"><a href={getEstimateHref(project.id)}>Open the material list</a></Button>
      {admin && (missing ? <Button disabled={busy} onClick={send}>{busy ? 'Sending…' : `Send it to ${client}`}</Button> : estimate && <Button id="prices-send" variant="outline" onClick={() => setAsking(true)}>Send today’s prices</Button>)}
    </div>
    {asking && <ConfirmDialog title={`Send today’s prices to ${client}?`} description={`${client} gets the approved plans with the newest prices. If the list changes, ${client} decides again and a saved final bid no longer counts.`} confirm="Send the prices" busy={busy} error={error} returnTo="prices-send" onConfirm={send} onClose={() => setAsking(false)}/>}
  </>
}

/** The final bid, the quotations and the material list. The server does every calculation. */
export function CostsTab({ project, stage, costs, role, onChanged }) {
  const admin = role === 'ADMIN', client = project.client_name || 'the client'
  const [more, setMore] = useState({})
  useEffect(() => {
    const controller = new AbortController(), read = path => workflowRequest(`/projects/${project.id}/${path}`, { signal: controller.signal }).catch(() => null)
    Promise.all([read('approved-bom'), read('bid-summary')]).then(([approved, summary]) => { if (!controller.signal.aborted) setMore({ approved, summary }) })
    return () => controller.abort()
  }, [project.id, costs])
  const { approved, summary } = more
  const materials = <section aria-labelledby="materials-title"><PartHeading id="materials-title" title="Material list"/><MaterialList project={project} client={client} approved={approved} admin={admin} missing={admin && stage === 'client_approved' && bidState(costs)?.state === 'no-list'} onChanged={onChanged}/></section>
  const quotations = <section aria-labelledby="quotations-title"><PartHeading id="quotations-title" title="Quotations"/><Quotations projectId={project.id} costs={costs} admin={admin} onChanged={onChanged}/></section>
  return <div className="grid grid-cols-2 items-start gap-x-14 gap-y-9 max-[1080px]:grid-cols-1">
    {!admin && materials}
    <section aria-labelledby="bid-title"><PartHeading id="bid-title" title="Final bid"/>
      {admin ? <FinalBid key={costs.bids?.current_finalization_id ?? 'none'} projectId={project.id} client={client} costs={costs} rates={summary} ready={stage === 'client_approved'} onChanged={onChanged}/>
        : summary === undefined ? <Loading label="Loading the final bid…" plain className="mt-5"/>
        : summary?.grand_total ? <div className="mt-3"><Amounts rows={bidRows(summary, false)} total={money(summary.grand_total, summary.currency)}/></div>
          : <p className="mt-3 mb-0">Not made yet. After {client} approves the plan, VED adds labor, extra charges and markup. You then see the amounts here.</p>}
    </section>
    {admin ? <div className="flex flex-col gap-9">{quotations}{materials}</div> : quotations}
  </div>
}
