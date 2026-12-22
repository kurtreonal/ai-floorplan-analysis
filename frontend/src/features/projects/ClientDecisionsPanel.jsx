import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'

const money = (amount, currency) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(amount))
const when = value => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
const subject = d => d.subject_type === 'process_terms' ? `Process and terms version ${d.subject_version}`
  : d.subject_type === 'publication' ? 'Approved plan and BOM'
  : `${d.final_bid ? 'Final bid, quotation' : 'Quotation'} version ${d.subject_version}`

// T4.1 (panel items S10, S12): what the Client approved or rejected, who decided and when.
// Read-only: a decision is the Client's own and never changes.
export function ClientDecisionsPanel({ projectId }) {
  const [decisions, setDecisions] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const c = new AbortController()
    workflowRequest(`/projects/${projectId}/client-decisions`, { signal: c.signal }).then(setDecisions)
      .catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => c.abort()
  }, [projectId])

  return <section className="workflow-panel client-decisions" aria-labelledby="client-decisions-title">
    <h2 id="client-decisions-title">Client decisions</h2>
    {error ? <p role="alert">{error}</p>
      : decisions === null ? <p role="status">Loading Client decisions…</p>
      : decisions.length === 0 ? <p className="client-muted">The Client has not decided on anything yet.</p>
      : <ul className="quotation-list">{decisions.map(d => <li key={d.id}>
        <strong>{subject(d)}{d.amount && d.currency ? ` · ${money(d.amount, d.currency)}` : ''}</strong>
        <span className={`quotation-status${d.decision === 'approved' ? ' quotation-published' : ''}`}>{d.subject_type === 'process_terms' ? 'Agreed' : d.decision === 'approved' ? 'Approved' : 'Rejected'}</span>
        {d.agreed_price && <span className="quotation-status quotation-published">Agreed price</span>}
        <small>{when(d.decided_at)}{d.decided_by_name ? ` · ${d.decided_by_name}` : ''}</small>
        {d.outdated && <small>For an earlier version of the plan or its costs</small>}
        {d.reason && <p>{d.reason}</p>}
        {d.terms_body && <details className="process-terms-history"><summary>Text the Client agreed to</summary><p className="process-terms-body">{d.terms_body}</p></details>}
      </li>)}</ul>}
  </section>
}
