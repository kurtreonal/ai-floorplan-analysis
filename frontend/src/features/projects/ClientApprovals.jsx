import { useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { AccountDialog } from '../settings/AccountDialog.jsx'
import { ProjectBudgetSummary } from './ProjectBudgetSummary.jsx'
import { decisionText, quotationName } from './clientDecision.js'

const money = (amount, currency) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(amount))
const day = value => new Date(`${value}T00:00:00`).toLocaleDateString([], { dateStyle: 'medium' })

function Status({ item }) {
  if (item.decision) return <p className={`client-decision-status client-decision-${item.decision.decision}`}>{decisionText(item.decision)}{item.agreed_price ? ' · Agreed price' : ''}</p>
  if (item.can_decide) return <p className="client-decision-status client-decision-open">Waiting for your decision</p>
  return item.closed_reason ? <p className="client-decision-status">{item.closed_reason}</p> : null
}

function ApprovalCard({ title, name, item, subject, onChoose, children }) {
  const choose = decision => onChoose({ ...subject, name, decision })
  return <article className="workflow-panel client-approval-card" aria-label={title}>
    <h3>{title}</h3>
    <Status item={item}/>
    {children}
    {item.decision?.reason && <p><strong>Your reason:</strong> {item.decision.reason}</p>}
    {item.can_decide && <div className="client-approval-actions">
      <Button type="button" aria-label={`Approve ${name}`} onClick={() => choose('approved')}>Approve</Button>
      <Button type="button" variant="outline" aria-label={`Reject ${name}`} onClick={() => choose('rejected')}>Reject</Button>
    </div>}
  </article>
}

function DecisionDialog({ projectId, choice, onClose, onDecided }) {
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const rejecting = choice.decision === 'rejected'
  async function confirm(event) {
    event.preventDefault()
    if (busy) return
    if (rejecting && !reason.trim()) { setError('Tell VED why you are rejecting this.'); return }
    setBusy(true); setError('')
    const body = { subject_type: choice.subject_type, subject_id: choice.subject_id, decision: choice.decision, reason: rejecting ? reason.trim() : null }
    try {
      await workflowRequest(`/projects/${projectId}/client-decisions`, { method: 'POST', body })
      onDecided('')
    } catch (failure) {
      // 409: this version changed or was already decided, so show the reason beside the current one.
      if (failure.status === 409) onDecided(failure.message)
      else { setError(failure.message); setBusy(false) }
    }
  }
  return <AccountDialog title={`${rejecting ? 'Reject' : 'Approve'} ${choice.name}?`} busy={busy} onClose={onClose}
    description="VED keeps this as your decision on this version. You can't change it afterwards.">
    <form className="client-decision-form" onSubmit={confirm}>
      {choice.amount && <p className="client-approval-amount">{choice.amount}</p>}
      {rejecting && <label>Reason for VED<textarea required maxLength={1000} rows={4} value={reason} disabled={busy} onChange={event => setReason(event.target.value)}/></label>}
      {error && <p role="alert">{error}</p>}
      <div className="client-approval-actions">
        <Button type="submit" disabled={busy}>{busy ? 'Saving…' : rejecting ? 'Confirm rejection' : 'Confirm approval'}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
      </div>
    </form>
  </AccountDialog>
}

// T4.2 (panel items S10, S11): quick check-and-approve cards for the Client. Every figure and
// whether a version can still be decided come from the backend, which checks each decision again.
export function ClientApprovals({ projectId, publication, quotations, onDecided }) {
  const [choice, setChoice] = useState(null)
  const estimate = publication?.estimate, [newest, ...earlier] = quotations
  const agreed = earlier.find(quotation => quotation.agreed_price)
  if (!estimate && !newest) return null
  const totals = Object.entries(estimate?.totals || (estimate?.currency && estimate.total != null ? { [estimate.currency]: estimate.total } : {}))
    .map(([currency, total]) => money(total, currency)).join(' + ')
  const offered = newest && money(newest.amount, newest.currency)
  return <section className="client-approvals" aria-labelledby="client-approvals-title">
    <h2 id="client-approvals-title">Plans and prices from VED</h2>
    <div className="client-approval-cards">
      {estimate && <ApprovalCard title="Plan and costs" name="the plan and its costs" item={publication} onChoose={setChoice}
        subject={{ subject_type: 'publication', subject_id: publication.publication_id, amount: totals }}>
        <p className="client-approval-amount">{totals || 'Not priced yet'} <small>{estimate.incomplete ? 'priced so far' : 'materials'}</small></p>
        <ul className="client-approval-plans" aria-label="Floor plans">{publication.layouts.map(layout => <li key={layout.id}>{layout.floor_name || `Floor ${layout.floor_id}`} · Version {layout.version}</li>)}</ul>
        <ProjectBudgetSummary comparison={estimate.budget_comparison}/>
        {estimate.budget_comparison && <small>This compares materials only. Labor and other charges are part of the final bid.</small>}
        {estimate.incomplete && <p>Some items still need measurements or prices, so the total can change. If it does, VED asks for your decision again.</p>}
      </ApprovalCard>}
      {newest && <ApprovalCard title={quotationName(newest)} name={newest.final_bid ? 'the final bid' : `quotation version ${newest.version}`} item={newest} onChoose={setChoice}
        subject={{ subject_type: 'quotation', subject_id: newest.id, amount: offered }}>
        <p className="client-approval-amount">{offered}</p>
        <p className="client-approval-scope">{newest.scope_summary}</p>
        {newest.valid_until && <small>Valid until {day(newest.valid_until)}</small>}
        {agreed && newest.can_decide && <p>You agreed to {money(agreed.amount, agreed.currency)} (version {agreed.version}) earlier. That stays the agreed price unless you approve this one.</p>}
      </ApprovalCard>}
    </div>
    {earlier.length > 0 && <details className="client-earlier-quotations"><summary>Earlier quotations ({earlier.length})</summary>
      <ul>{earlier.map(quotation => <li key={quotation.id}><strong>{quotationName(quotation)} · {money(quotation.amount, quotation.currency)}</strong>
        {quotation.decision ? <Status item={quotation}/> : <p className="client-decision-status">Replaced by a newer quotation</p>}
        <p className="client-approval-scope">{quotation.scope_summary}</p>
        {quotation.decision?.reason && <p>Your reason: {quotation.decision.reason}</p>}</li>)}</ul></details>}
    {choice && <DecisionDialog projectId={projectId} choice={choice} onClose={() => setChoice(null)}
      onDecided={message => { setChoice(null); onDecided(message) }}/>}
  </section>
}
