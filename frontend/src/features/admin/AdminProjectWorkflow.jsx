import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { BLUEPRINT_AVAILABILITY } from '../projects/projectIntake.js'

export function AdminProjectWorkflow({ project, onChanged }) {
  const [accounts, setAccounts] = useState([]), [error, setError] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState('')
  const [clientId, setClientId] = useState(String(project.client_id || '')), [designerId, setDesignerId] = useState(String(project.intake_status==='pending_admin'?project.preferred_designer_id || '':project.owner_id || ''))
  const [budgetEdit,setBudgetEdit]=useState(null)
  const [handoff,setHandoff]=useState(null)
  const handoffKey=`${project.id}:${project.details_revision}`
  const availability=handoff?.key===handoffKey?handoff.availability:project.blueprint_availability || ''
  const instructions=handoff?.key===handoffKey?handoff.instructions:project.designer_instructions || ''
  const editHandoff=changes=>setHandoff({key:handoffKey,availability,instructions,...changes})
  const budgetKey=`${project.id}:${project.allocated_budget}`
  const budget=budgetEdit?.key===budgetKey?budgetEdit.value:project.allocated_budget ?? ''
  async function publishBOM(){
    setBusy(true);setError('');setNotice('')
    try{await workflowRequest(`/projects/${project.id}/approved-bom`,{method:'POST'});setNotice('Approved project BOM published to the client. Quantities and prices are captured.')}
    catch(e){setError(e.message)}finally{setBusy(false)}
  }
  useEffect(() => { const c = new AbortController(); workflowRequest('/admin/accounts', { signal: c.signal })
    .then(setAccounts).catch(e => { if (e.name !== 'AbortError') setError(e.message) }); return () => c.abort()
  }, [project.id])
  useEffect(() => { const c = new AbortController(); const refresh = () => workflowRequest('/admin/accounts', { signal: c.signal }).then(setAccounts).catch(e => { if (e.name !== 'AbortError') setError(e.message) }); window.addEventListener('ved:accounts-changed', refresh); return () => { c.abort(); window.removeEventListener('ved:accounts-changed', refresh) } }, [])
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    const data = new FormData(event.currentTarget)
    const body = { client_id: Number(data.get('client')), designer_id: Number(data.get('designer')),allocated_budget:data.get('budget'),blueprint_availability:availability,designer_instructions:instructions.trim() || null,expected_details_revision:project.details_revision }
    try { await workflowRequest(`/projects/${project.id}/assignment`, { method: 'PUT', body }); onChanged?.()
      setNotice('Client and designer assignment saved.')
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <section className="workflow-panel"><h2>Assignment & client publication</h2>
    {project.intake_status==='pending_admin' && <p className="account-notice">Client submission awaiting review. {project.preferred_designer_name?`Preferred designer: ${project.preferred_designer_name}. `:''}Save an assignment to endorse it to the designer.</p>}
    <form className="workflow-grid" onSubmit={submit}>
      <label className="studio-field">Client<select name="client" value={clientId} onChange={e => setClientId(e.target.value)} required><option value="">Choose client</option>{accounts.filter(x => x.role === 'CLIENT' && !x.disabled && x.username).map(x => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
      <label className="studio-field">Assigned designer<select name="designer" value={designerId} onChange={e => setDesignerId(e.target.value)} required><option value="">Choose designer</option>{accounts.filter(x => x.role === 'DESIGNER' && !x.disabled && x.username).map(x => <option key={x.id} value={x.id}>{x.label} · #{x.id}</option>)}</select><small>{accounts.filter(x => x.role === 'DESIGNER' && !x.disabled && x.username).length} available designers · Admin settings → Users</small></label>
      <label className="studio-field">Allocated budget (PHP)<input name="budget" type="number" min="0" step="0.01" max="999999999999.99" required value={budget} onChange={event=>setBudgetEdit({key:budgetKey,value:event.target.value})} disabled={busy}/></label>
      <label className="studio-field">Floor-plan availability<select required value={availability} disabled={busy} onChange={event=>editHandoff({availability:event.target.value})}><option value="">Choose availability</option>{BLUEPRINT_AVAILABILITY.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label>
      <label className="studio-field project-form-wide">Instructions for the assigned Designer<textarea rows={4} maxLength={2000} value={instructions} disabled={busy} onChange={event=>editHandoff({instructions:event.target.value})} placeholder="What should the Designer create or confirm for the client?"/></label>
      <Button type="submit" variant="outline" disabled={busy}>Save assignment</Button>
    </form>
    <details><summary>Client publication</summary><p>Approving a Designer proposal publishes its project BOM to the Client; this BOM is the Client's cost. Publish again here to adopt updated prices for approved plans.</p><Button variant="outline" disabled={busy} onClick={publishBOM}>Publish approved project BOM</Button>
    </details>{error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
  </section>
}
