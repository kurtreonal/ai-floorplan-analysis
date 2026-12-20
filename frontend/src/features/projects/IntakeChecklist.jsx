import { useState } from 'react'
import { Button } from '../../components/ui/button.jsx'

// T3.1 (panel item S19): the request's required fields, then Validate or Return with a note.
// The backend refuses Validate while anything is missing and Return without a note.
export function IntakeChecklist({ workflow, canMove, busy, onMove }) {
  const [note, setNote] = useState('')
  const missing = workflow.checklist.filter(item => !item.complete)
  const can = stage => canMove && workflow.allowed_next.some(next => next.stage === stage)
  return <div className="intake-checklist">
    <h3>Required fields</h3>
    <ul>{workflow.checklist.map(item => <li key={item.key} className={item.complete ? 'complete' : 'missing'}>
      <span aria-hidden="true">{item.complete ? '✓' : '✗'}</span> {item.label}{item.complete ? '' : ' (missing)'}</li>)}</ul>
    {can('for_validation') && <div className="intake-decision">
      <Button type="button" disabled={busy || missing.length > 0} onClick={() => onMove('for_validation', null)}>Validate request</Button>
      {missing.length > 0 && <small>Validate is available once every required field is complete.</small>}
    </div>}
    {can('returned_to_client') && <form className="intake-decision" onSubmit={event => { event.preventDefault(); onMove('returned_to_client', note.trim()).then(ok => { if (ok) setNote('') }) }}>
      <label>Note for the Client<textarea rows={3} maxLength={500} required value={note} disabled={busy} onChange={event => setNote(event.target.value)} placeholder="What should the Client add or change?"/></label>
      <Button type="submit" variant="outline" disabled={busy || !note.trim()}>Return to Client</Button>
    </form>}
  </div>
}
