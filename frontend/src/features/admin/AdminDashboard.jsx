import { useState } from 'react'
import { ArrowDownLeft, ArrowRight, Cable, Check, ClipboardCheck, Clock3, FilePlus2, FolderOpen, History, Mail, Package, Plus, RefreshCw, Settings, Shapes, Users, Wallet } from 'lucide-react'
import { Button } from '../../components/ui/button.jsx'
import { getAdminHref, getProjectHref } from '../../routes/projectRoutes.js'
import { groupLegendChoices } from '../../api/legendChoices.js'
import { CreateProjectForm } from '../projects/CreateProjectForm.jsx'
import { ProjectAge } from '../projects/ProjectAge.jsx'
import { AccountDialog } from '../settings/AccountDialog.jsx'
import { useAdminOverview } from './useAdminOverview.js'
import './adminDashboard.css'

const stages = [
  ['Planning', ['draft', 'uploaded']], ['Analysis', ['processing', 'needs_review']],
  ['Design', ['layout_ready', 'routing_ready']], ['Estimates & reports', ['estimated', 'report_ready']],
]
const date = value => {
  if (!value) return null
  const parsed = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}
const when = value => date(value)?.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) || 'Date unavailable'
const number = value => value == null ? '—' : value.toLocaleString()
const counted = (value, label, plural = `${label}s`) => `${number(value)} ${value === 1 ? label : plural}`
const openInbox = () => window.dispatchEvent(new Event('ved:open-admin-inbox'))

function Metric({ label, value, detail, icon: Icon, href, onClick }) {
  const content = <><span className="admin-metric-label"><Icon size={17} aria-hidden="true"/>{label}</span><strong>{number(value)}</strong><span className="admin-metric-detail">{detail}<ArrowRight size={14} aria-hidden="true"/></span></>
  return href ? <a className="admin-metric" href={href}>{content}</a> : <button type="button" className="admin-metric" onClick={onClick}>{content}</button>
}

export function AdminDashboard({ projects, loadState, projectError, onRefreshProjects, onProjectCreated }) {
  const { resources, loading, updatedAt, refresh } = useAdminOverview()
  const [createOpen, setCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [sort, setSort] = useState('updated')
  const ready = key => resources[key]?.status === 'ready'
  const accounts = resources.accounts?.data || []
  const proposals = resources.proposals?.data || []
  const materials = (resources.materials?.data || []).filter(item => item.is_active)
  const inbox = resources.inbox?.data
  const settings = resources.defaults?.data?.settings
  const clients = accounts.filter(account => account.role === 'CLIENT' && !account.disabled)
  const designers = accounts.filter(account => account.role === 'DESIGNER' && !account.disabled)
  const pending = projects.filter(project => project.intake_status === 'pending_admin')
  const awaiting = proposals.filter(proposal => proposal.status === 'submitted')
  const approved = proposals.filter(proposal => proposal.status === 'approved')
  const failures = Object.values(resources).filter(resource => resource.status === 'error').map(resource => resource.label)
  const projectReady = loadState === 'ready'
  const recent = [...projects].sort((a, b) => (date(sort === 'updated' ? b.updated_at : b.created_at)?.getTime() || 0) - (date(sort === 'updated' ? a.updated_at : a.created_at)?.getTime() || 0) || b.id - a.id).slice(0, 6)
  const missingAccounts = [!clients.some(person => person.username) && 'Client', !designers.some(person => person.username) && 'Designer'].filter(Boolean)
  const peopleNeedSetup = ready('accounts') && missingAccounts.length > 0
  const stageCounts = stages.map(([label, statuses]) => ({ label, count: projects.filter(project => statuses.includes(project.status)).length }))
  const shortcuts = [
    { label: 'People & access', icon: Users, href: getAdminHref('users'), detail: ready('accounts') ? `${counted(clients.length, 'client')} · ${counted(designers.length, 'designer')}` : 'Client and Designer accounts' },
    { label: 'Material prices', icon: Wallet, href: getAdminHref('prices'), detail: ready('materials') ? `${number(materials.length)} active items · ${number(materials.filter(item => item.unit_price == null).length)} need prices` : 'Products, pricing and imports' },
    { label: 'Device assemblies', icon: Package, href: getAdminHref('assemblies'), detail: ready('materials') ? counted(materials.filter(item => item.is_assembly).length, 'active assembly', 'active assemblies') : 'Device parts and combinations' },
    { label: 'Wire & conduit', icon: Cable, href: getAdminHref('pairs'), detail: ready('defaults') ? counted((settings.wire_conduit_pairs || []).length, 'configured pairing') : 'Compatible wiring materials' },
    { label: 'Device legends', icon: Shapes, href: getAdminHref('legends'), detail: ready('legends') ? `${number(groupLegendChoices(resources.legends.data).length)} available device entries` : 'Approved symbols and artwork' },
    { label: 'Shared defaults', icon: Settings, href: '#/app/settings?section=defaults', detail: ready('defaults') ? `${settings.ceiling_height_meters ?? '—'} mtrs ceiling · new-plan defaults` : 'Heights, materials and editor defaults' },
  ]
  function reload() { refresh(); onRefreshProjects(); window.dispatchEvent(new Event('ved:refresh-admin-inbox')) }
  return <article className="admin-dashboard" aria-labelledby="admin-dashboard-title">
    <header className="admin-dashboard-heading"><div><span className="project-kicker mono">WORKSPACE OVERVIEW</span><h1 id="admin-dashboard-title">Admin dashboard</h1><p>Start projects, move reviews forward, and keep your workspace ready.</p></div>
      <div className="admin-dashboard-refresh"><small>{loading || loadState === 'loading' ? 'Updating overview…' : updatedAt ? `Last checked ${updatedAt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}` : 'Workspace overview'}</small><Button type="button" variant="outline" disabled={loading} onClick={reload}><RefreshCw size={15} aria-hidden="true"/>Refresh</Button></div>
    </header>

    <section className="admin-project-start" aria-labelledby="admin-project-start-title">
      <div className="admin-project-start-copy"><span className="admin-step-label"><FilePlus2 size={16} aria-hidden="true"/>START A PROJECT</span><h2 id="admin-project-start-title">Your next project starts here.</h2><p>Add the client’s requirements and budget, choose a Designer, and decide whether to upload a plan or create one from scratch.</p>
        <div className="admin-project-start-actions"><Button type="button" onClick={() => setCreateOpen(true)}><Plus size={18} aria-hidden="true"/>Create new project</Button><a href="#/app/clients">View clients & projects<ArrowRight size={15} aria-hidden="true"/></a></div>
        {peopleNeedSetup && <p className="admin-setup-note">Before submitting a project, <a href={getAdminHref('users')}>set up {missingAccounts.join(' and ')} {missingAccounts.length === 1 ? 'account' : 'accounts'}</a> with sign-in access.</p>}
      </div>
      <ol className="admin-project-steps" aria-label="New project workflow">{[['01', 'Client & requirements', 'Contact details, location and budget'], ['02', 'Assign a Designer', 'Availability and clear instructions'], ['03', 'Plan, review & publish', 'Upload a blueprint or start from scratch']].map(([step, title, detail]) => <li key={step}><span>{step}</span><div><strong>{title}</strong><small>{detail}</small></div></li>)}</ol>
    </section>

    {(failures.length > 0 || loadState === 'error') && <div className="admin-overview-error" role="alert"><strong>Some information could not be loaded.</strong><p>{loadState === 'error' ? `${projectError || 'Projects are unavailable.'} ` : ''}{failures.length ? `Unavailable sections: ${failures.join(', ')}.` : ''} Refresh to retry. Project creation and management links remain available.</p></div>}

    <section className="admin-dashboard-metrics" aria-label="Workspace summary">
      <Metric label="Active projects" value={projectReady ? projects.length : null} detail="Across all clients" icon={FolderOpen} href="#/app/clients"/>
      <Metric label="Client endorsements" value={projectReady ? pending.length : null} detail="Awaiting your assignment" icon={ArrowDownLeft} onClick={() => { const panel = document.getElementById('admin-attention'); panel?.scrollIntoView({ block: 'start' }); panel?.focus({ preventScroll: true }) }}/>
      <Metric label="Recent proposals" value={ready('proposals') ? awaiting.length : null} detail="Submitted for your review" icon={ClipboardCheck} href={getAdminHref('reviews')}/>
      <Metric label="Unread messages" value={ready('inbox') ? inbox.unread : null} detail="Open the contact inbox" icon={Mail} onClick={openInbox}/>
    </section>

    <div className="admin-dashboard-columns">
      <section id="admin-attention" tabIndex={-1} className="admin-overview-panel" aria-labelledby="admin-attention-title"><header><div><span className="admin-section-label">YOUR NEXT ACTIONS</span><h2 id="admin-attention-title">Needs your attention</h2></div></header>
        <div className="admin-attention-list">
          <a href={pending[0] ? getProjectHref(pending[0].id) : '#/app/clients'}><span className="admin-action-icon"><Users size={18} aria-hidden="true"/></span><div><strong>Endorse client requests</strong><small>{projectReady ? pending.length ? `${counted(pending.length, 'project')} ${pending.length === 1 ? 'needs' : 'need'} a Designer and your instructions.` : 'No client requests awaiting assignment.' : 'Client requests are not yet available.'}</small></div><span className="admin-action-count">{projectReady ? pending.length : '—'}</span><ArrowRight size={15} aria-hidden="true"/></a>
          <a href={getAdminHref('reviews')}><span className="admin-action-icon"><ClipboardCheck size={18} aria-hidden="true"/></span><div><strong>Review Designer proposals</strong><small>{ready('proposals') ? awaiting.length ? 'Open the saved plan, then approve or return with a comment.' : 'No awaiting proposals in recent review history.' : 'Proposal information is not yet available.'}</small></div><span className="admin-action-count">{ready('proposals') ? awaiting.length : '—'}</span><ArrowRight size={15} aria-hidden="true"/></a>
          <button type="button" onClick={openInbox}><span className="admin-action-icon"><Mail size={18} aria-hidden="true"/></span><div><strong>Read messages</strong><small>Questions from Clients, Designers and website visitors.</small></div><span className="admin-action-count">{ready('inbox') ? inbox.unread : '—'}</span><ArrowRight size={15} aria-hidden="true"/></button>
        </div>
        {projectReady && pending.length > 0 && <div className="admin-endorsement-preview"><h3>Latest client requests</h3>{[...pending].sort((a, b) => b.id - a.id).slice(0, 3).map(project => <a key={project.id} href={getProjectHref(project.id)}><span><strong>{project.name}</strong><small>{project.client_name || 'Client'} · {when(project.created_at)}</small></span><ArrowRight size={14} aria-hidden="true"/></a>)}</div>}
      </section>
      <section className="admin-overview-panel" aria-labelledby="admin-progress-title"><header><div><span className="admin-section-label">PROJECT PIPELINE</span><h2 id="admin-progress-title">Work in progress</h2></div><span className="admin-quiet-badge">{projectReady ? counted(projects.length, 'project') : 'Loading'}</span></header>
        <div className="admin-stage-list">{stageCounts.map(stage => <div key={stage.label}><span>{stage.label}</span><strong>{projectReady ? stage.count : '—'}</strong><div className="admin-stage-track"><span style={{ width: projectReady && projects.length ? `${100 * stage.count / projects.length}%` : '0%' }}/></div></div>)}</div>
        <p className="admin-panel-note">{projectReady && !projects.length ? 'Create your first project to start the pipeline.' : 'Stages reflect the current saved status of available projects.'}</p>
        <a className="admin-panel-link" href={getAdminHref('reviews')}><Check size={15} aria-hidden="true"/>{ready('proposals') ? `${approved.length} approved in recent review history` : 'Open proposal review history'}<ArrowRight size={14} aria-hidden="true"/></a>
      </section>
    </div>

    <section className="admin-overview-panel" aria-labelledby="admin-recent-title"><header><div><span className="admin-section-label">PICK UP WHERE WORK LEFT OFF</span><h2 id="admin-recent-title">Recent projects</h2></div><div className="admin-panel-actions"><label className="sr-only" htmlFor="admin-project-sort">Sort recent projects</label><select id="admin-project-sort" value={sort} onChange={event => setSort(event.target.value)}><option value="updated">Recently updated</option><option value="created">Newest first</option></select><a href="#/app/clients">View all<ArrowRight size={14} aria-hidden="true"/></a></div></header>
      {projectReady && recent.length > 0 ? <div className="admin-recent-scroll"><table className="admin-recent-table"><caption className="sr-only">Six most recent projects. Open a project to manage its assignment, floors and plans.</caption><thead><tr><th scope="col">Project / client</th><th scope="col">Designer</th><th scope="col">Stage</th><th scope="col">Allocated budget</th><th scope="col">Updated</th><th scope="col"><span className="sr-only">Open project</span></th></tr></thead><tbody>{recent.map(project => <tr key={project.id}><th scope="row"><a href={getProjectHref(project.id)}>{project.name}</a><small>{[project.client_name || 'Client not assigned', project.location].filter(Boolean).join(' · ')}</small><ProjectAge createdAt={project.created_at}/></th><td>{project.designer_name || accounts.find(account => account.id === project.owner_id)?.label || 'Not assigned'}</td><td><span className="admin-quiet-badge">{project.intake_status === 'pending_admin' ? 'Admin endorsement' : project.status.replaceAll('_', ' ')}</span></td><td>{project.allocated_budget == null ? 'Not set' : `PHP ${Number(project.allocated_budget).toLocaleString('en-PH', { maximumFractionDigits: 2 })}`}</td><td>{when(project.updated_at)}</td><td><a className="admin-project-open" aria-label={`Open ${project.name}`} href={getProjectHref(project.id)}><ArrowRight size={17} aria-hidden="true"/></a></td></tr>)}</tbody></table></div>
        : <div className="admin-dashboard-empty"><FolderOpen size={26} aria-hidden="true"/><strong>{loadState === 'loading' ? 'Loading projects…' : loadState === 'error' ? 'Projects could not be loaded' : 'Ready for your first project'}</strong><p>{loadState === 'loading' ? 'Gathering your latest work.' : loadState === 'error' ? 'Use Refresh to retry loading your projects.' : 'The project you create will appear here with its client, Designer and progress.'}</p>{projectReady && <Button type="button" variant="outline" onClick={() => setCreateOpen(true)}><Plus size={15} aria-hidden="true"/>Create new project</Button>}</div>}
    </section>

    <section aria-labelledby="admin-management-title"><div className="admin-section-heading"><div><span className="admin-section-label">EVERYTHING IN ONE PLACE</span><h2 id="admin-management-title">Manage your workspace</h2></div><a href={getAdminHref('users')}>Administration<ArrowRight size={14} aria-hidden="true"/></a></div><div className="admin-management-grid">{shortcuts.map(({ label, detail, icon: Icon, href }) => <a key={label} href={href}><span className="admin-action-icon"><Icon size={20} aria-hidden="true"/></span><strong>{label}</strong><small>{detail}</small><ArrowRight className="admin-shortcut-arrow" size={15} aria-hidden="true"/></a>)}</div></section>

    <div className="admin-dashboard-columns admin-dashboard-bottom">
      <section className="admin-overview-panel" aria-labelledby="admin-activity-title"><header><div><span className="admin-section-label">RECENT CHANGES</span><h2 id="admin-activity-title">Workspace activity</h2></div><a href={getAdminHref('activity')}>View log<ArrowRight size={14} aria-hidden="true"/></a></header>
        {ready('activity') ? resources.activity.data.length ? <ol className="admin-activity-preview">{resources.activity.data.slice(0, 5).map(item => <li key={item.id}><span className="admin-action-icon"><History size={15} aria-hidden="true"/></span><div><strong>{item.action.replaceAll('_', ' ').toLowerCase()}</strong><p>{item.summary}</p><small>{when(item.created_at)}</small></div></li>)}</ol> : <p className="admin-panel-note">Administrative changes will appear here as work begins.</p> : <p className="admin-panel-note">{loading ? 'Loading recent activity…' : 'Activity is unavailable. Open the log or refresh to retry.'}</p>}
      </section>
      <section className="admin-overview-panel" aria-labelledby="admin-team-title"><header><div><span className="admin-section-label">DESIGNER ASSIGNMENTS</span><h2 id="admin-team-title">Your design team</h2></div><a href={getAdminHref('users')}>Manage people<ArrowRight size={14} aria-hidden="true"/></a></header>
        {ready('accounts') ? designers.length ? <ul className="admin-team-list">{[...designers].sort((a, b) => b.assigned_projects - a.assigned_projects || a.label.localeCompare(b.label)).slice(0, 5).map(person => <li key={person.id}><span className="admin-team-avatar" aria-hidden="true">{person.label.slice(0, 2).toUpperCase()}</span><div><strong>{person.label}</strong><small>{person.username ? 'Sign-in configured' : 'Sign-in setup needed'}</small></div><span>{number(person.assigned_projects)}<small>{person.assigned_projects === 1 ? 'project' : 'projects'}</small></span></li>)}</ul> : <p className="admin-panel-note">Add a Designer in People & access before assigning a project.</p> : <p className="admin-panel-note">{loading ? 'Loading Designers…' : 'Designer information is unavailable.'}</p>}
        <div className="admin-team-footer"><Clock3 size={14} aria-hidden="true"/><span>Counts show active assignments, not availability or capacity.</span></div>
      </section>
    </div>

    {createOpen && <AccountDialog title="Create new project" description="Start with the client, project requirements and Designer assignment. A blueprint is optional." busy={creating} onClose={() => setCreateOpen(false)}>
      {peopleNeedSetup && <p className="admin-setup-note">Need an account first? <a href={getAdminHref('users')}>Open People & access</a>.</p>}
      <CreateProjectForm embedded onBusyChange={setCreating} onCreated={project => { setCreateOpen(false); onProjectCreated(project) }}/>
    </AccountDialog>}
  </article>
}
