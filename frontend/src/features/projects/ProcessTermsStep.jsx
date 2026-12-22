import { useState } from 'react'
import { Button } from '../../components/ui/button.jsx'
import { ProcessTermsAgreement } from './ProcessTermsAgreement.jsx'
import { extraChargeText } from './extraCharge.js'

// T2.2 (panel item S7): the first step of a new request. VED's own text replaces the built-in
// steps once an Admin saves it; until then there is nothing to agree to (user decision,
// 22 December 2026). Charges always come from Admin settings.
export function ProcessTermsStep({ terms, rules, rulesFailed, onContinue, onClose }) {
  const [agreed, setAgreed] = useState(false)
  const needsAgreement = terms.version != null
  return <div className="process-terms">
    <h3>{needsAgreement ? 'Process and terms' : 'How it works'}</h3>
    {needsAgreement ? <p className="process-terms-body">{terms.body}</p> : <ol>
      <li>Send your request. VED checks it and may return it with a note if something is missing.</li>
      <li>VED assigns a Designer and may schedule a site visit.</li>
      <li>VED publishes the plan, its costs and quotations for you to approve or reject.</li>
      <li>VED starts the work after you approve the final bid.</li>
    </ol>}
    <h3>What to prepare</h3>
    <ul>
      <li>Your contact number, project location, budget and the work you need.</li>
      <li>Floor plans in JPG, PNG or PDF, if you have them. You can also send them later.</li>
    </ul>
    <h3>Charges</h3>
    <p>{extraChargeText(rules, rulesFailed)}</p>
    {needsAgreement && <ProcessTermsAgreement terms={terms} agreed={agreed} onChange={setAgreed}/>}
    <div className="account-actions">
      {onClose && <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>}
      <Button type="button" disabled={needsAgreement && !agreed} onClick={() => onContinue(terms.version)}>{needsAgreement ? 'Agree and continue' : 'Continue'}</Button>
    </div>
  </div>
}
