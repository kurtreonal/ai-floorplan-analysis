import {useState} from 'react'
import {Search} from 'lucide-react'
import {Button} from '../../components/ui/button.jsx'
import {ProjectMessagesButton} from '../messages/ProjectMessagesButton.jsx'
import {ClientAvailabilityButton} from './ClientAvailability.jsx'
import {ProjectAge} from './ProjectAge.jsx'
import {stageGroup,stageLabel} from './workflowStages.js'

const money=(amount,currency='PHP')=>new Intl.NumberFormat(undefined,{style:'currency',currency}).format(Number(amount))
// Client filters group the workflow stages; the row shows the exact stage label.
const stage=project=>{const group=stageGroup(project.workflow_stage);return group==='Intake'?'review':group==='Design'?'design':'approved'}
// T2.3 (panel item S9): the Designer the Client asked for, then the Admin's final choice.
function designerText(project){
  const requested=project.requested_designer_name,assigned=project.assigned_designer_name
  if(project.intake_status==='pending_admin' || !assigned)return requested?`Requested: ${requested} · awaiting Admin`:'Designer: VED will assign one'
  return requested && requested!==assigned?`Designer: ${assigned} · you asked for ${requested}`:`Designer: ${assigned}`
}
// T4.2: what the backend says this Client can still approve or reject.
const toDecide=project=>[project.plan_can_decide && 'plan and costs',project.latest_quotation?.can_decide && (project.latest_quotation.final_bid?'final bid':'quotation')].filter(Boolean).join(', ')
function PublishedCost({project}){
  if(!project.approved_bom)return <span className="client-muted">Not published yet</span>
  const totals=Object.entries(project.approved_bom.totals || {})
  return <>{totals.length?totals.map(([currency,total])=><div key={currency}>{money(total,currency)}</div>):'Not priced yet'}<small>{project.approved_bom.incomplete?'Partial estimate':project.approved_bom.estimated?'Estimated total':'Published total'}</small></>
}
export function ClientProjectTable({projects,onOpen,onSubmit,onEdit}){
  const [sort,setSort]=useState('recent'),[filter,setFilter]=useState('all'),[query,setQuery]=useState('')
  const rows=projects.filter(project=>(filter==='all' || stage(project)===filter) && `${project.name} ${project.location || ''}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):Date.parse(b.created_at)-Date.parse(a.created_at))
  return <section className="client-directory client-project-list" aria-label="Your project list">
    <div className="client-project-toolbar"><label className="client-project-search"><Search size={18} aria-hidden="true"/><input type="search" aria-label="Search your projects" placeholder="Search projects or locations" value={query} onChange={event=>setQuery(event.target.value)}/></label><label>Status<select value={filter} onChange={event=>setFilter(event.target.value)}><option value="all">All projects</option><option value="review">Admin review</option><option value="design">Design in progress</option><option value="approved">Ready to view</option></select></label><label>Sort<select value={sort} onChange={event=>setSort(event.target.value)}><option value="recent">Newest first</option><option value="name">Project name</option></select></label></div>
    <div className="client-list-caption">{rows.length} {rows.length===1?'project':'projects'}</div>
    <div className="studio-table-scroll"><table className="studio-project-table client-project-table"><thead><tr><th>Project</th><th>Status</th><th>Budget</th><th>Published estimate</th><th>Action</th></tr></thead><tbody>{rows.map(project=><tr key={project.id}><th scope="row"><strong>{project.name}</strong><ProjectAge createdAt={project.created_at}/><small className="client-muted">{project.location || 'Location not provided'}</small><small className="client-muted client-designer">{designerText(project)}</small>{project.latest_quotation && <small className="client-muted client-quotation">Quotation v{project.latest_quotation.version}: {new Intl.NumberFormat(undefined,{style:'currency',currency:project.latest_quotation.currency}).format(Number(project.latest_quotation.amount))}{project.latest_quotation.valid_until ? ` · valid until ${new Date(`${project.latest_quotation.valid_until}T00:00:00`).toLocaleDateString([],{dateStyle:'medium'})}` : ''}</small>}{toDecide(project) && <small className="client-decision-needed">Waiting for your decision: {toDecide(project)}</small>}{project.next_site_visit && <small className="client-muted client-site-visit">Site visit: {new Date(project.next_site_visit.scheduled_start).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})}</small>}{project.return_note && <p className="client-return-note"><strong>Returned by Admin:</strong> {project.return_note}</p>}<div className="client-project-mobile-info"><span className={`client-stage client-stage-${stage(project)}`}>{stageLabel(project)}</span><small>Budget: {project.allocated_budget==null?'Not allocated':money(project.allocated_budget)}</small><div><small>Published estimate</small><PublishedCost project={project}/></div></div></th><td><span className={`client-stage client-stage-${stage(project)}`}>{stageLabel(project)}</span></td><td>{project.allocated_budget==null?<span className="client-muted">Not allocated</span>:money(project.allocated_budget)}</td><td><PublishedCost project={project}/></td><td><div className="client-project-actions">{project.approved || project.latest_quotation?<Button variant="outline" onClick={()=>onOpen(project)}>{project.approved?'View project':'View quotation'}</Button>:<small className="client-muted">Available after Admin review</small>}{project.intake_status==='pending_admin' && project.workflow_stage==='returned_to_client' && onEdit && <Button onClick={()=>onEdit(project)}>Edit request</Button>}{project.intake_status==='pending_admin' && <Button variant="outline" onClick={()=>onSubmit(project)}>Add files</Button>}<ProjectMessagesButton compact project={project}/><ClientAvailabilityButton canEdit compact project={project}/></div></td></tr>)}{!rows.length && <tr><td colSpan={5}><div className="client-empty-state"><strong>{projects.length?'No matching projects':'Your projects will appear here'}</strong><p>{projects.length?'Try another search or status.':'Send a floor plan to start a project with VED.'}</p></div></td></tr>}</tbody></table></div>
  </section>
}
