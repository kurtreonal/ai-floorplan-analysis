import {FolderOpen,Clock,CheckCircle2,Plus,ArrowLeft} from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { buildCanonicalScene } from '../viewer-3d/canonicalScene.js'
import { buildDraftRoomScene } from '../detection-review/draftRoomScene.js'
import { deviceFamily } from '../detection-review/devicePresentation.js'
import { DemoInterpretationCanvas as PlanCanvas } from '../detection-review/DemoInterpretationCanvas.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Loading, PageLoading } from '../../components/ui/loading.jsx'
import { Viewer3DErrorBoundary } from '../viewer-3d/Viewer3DErrorBoundary.jsx'
import {ClientPlanSubmission} from './ClientPlanSubmission.jsx'
import {ClientProjectTable} from './ClientProjectTable.jsx'
import {ClientRequestEdit} from './ClientRequestEdit.jsx'
import {ApprovedClientBOM} from './ApprovedClientBOM.jsx'
import {ClientApprovals} from './ClientApprovals.jsx'
import {ClientAvailabilityButton} from './ClientAvailability.jsx'
import {ProjectMessagesButton} from '../messages/ProjectMessagesButton.jsx'
import {AccountDialog} from '../settings/AccountDialog.jsx'
const Canvas = lazy(() => import('../viewer-3d/Viewer3DCanvas.jsx').then(m => ({ default: m.Viewer3DCanvas })))

export function ClientPortal() {
  const [projects, setProjects] = useState([]), [opened, setOpened] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(true), [floor, setFloor] = useState('')
  const [view,setView] = useState('2d')
  const [submission,setSubmission]=useState(null),[refresh,setRefresh]=useState(0)
  const [submissionBusy,setSubmissionBusy]=useState(false),[submissionNotice,setSubmissionNotice]=useState('')
  const [editing,setEditing]=useState(null),[editBusy,setEditBusy]=useState(false)
  function startSubmission(project={}){setSubmissionNotice('');setSubmission(project)}
  useEffect(() => { const c = new AbortController(); workflowRequest('/client/projects', { signal: c.signal }).then(setProjects).catch(e => { if (e.name !== 'AbortError') setError(e.message) }).finally(() => { if (!c.signal.aborted) setBusy(false) }); return () => c.abort() }, [refresh])
  const publication = opened?.publication
  // A project can have a quotation to decide on before any plan is published (T4.2), so a
  // missing publication is not an error. `notice` survives the reload after a refused decision.
  async function open(project, notice = '') { setBusy(true); setError(notice)
    try {
      const [data, quotations] = await Promise.all([
        workflowRequest(`/client/projects/${project.id}/publication`).catch(e => { if (e.status === 404) return null; throw e }),
        workflowRequest(`/client/projects/${project.id}/quotations`)])
      setOpened(before => ({ project, publication: data, quotations, loads: (before?.loads || 0) + 1 }))
      setFloor(shown => data?.layouts.some(x => String(x.id) === shown) ? shown : String(data?.layouts[0]?.id || ''))
    } catch (e) { setError([notice, e.message].filter(Boolean).join(' ')) } finally { setBusy(false) }
  }
  function close() { setOpened(null); setError(''); setRefresh(n => n + 1) }
  const layout = publication?.layouts.find(x => String(x.id) === floor)
  let scene = null, approvedDraft = null, presentations = {}
  if (layout) { try {
    if (layout.kind === 'approved_draft') {
      approvedDraft = {...layout.draft,wirings:[...layout.draft.observed_wiring,...layout.draft.generated_wiring.map(w => ({...w,origin:'generated'}))]}
      presentations = Object.fromEntries(approvedDraft.symbols.map(s => [s.id,{name:s.class_name || 'Device',label:s.class_name || 'Device',family:deviceFamily(s.class_name),artworkSrc:publication.legend_artwork?.[s.symbol_legend_id] || publication.legend_artwork?.[`class:${s.class_id}`]}]))
      scene = buildDraftRoomScene(approvedDraft,layout.width,layout.height,.8,presentations)
    } else scene = buildCanonicalScene(layout.geometry,layout.extension)
  } catch { /* A malformed historical layout must not expose another revision. */ } }
  return <section className="client-portal" aria-busy={busy}><header className="client-portal-heading"><div><span className="project-kicker">CLIENT WORKSPACE</span><h1>{opened ? opened.project.name : 'Your projects'}</h1><p>{opened?'What VED has published for this project.':'Track your requests and open the designs VED has published for you.'}</p></div>{!opened && <Button disabled={busy} onClick={()=>startSubmission()}><Plus size={18}/>New project</Button>}{opened && <div className="client-portal-actions"><ProjectMessagesButton project={opened.project}/><ClientAvailabilityButton canEdit project={opened.project}/><Button variant="outline" disabled={busy} onClick={close}><ArrowLeft size={16}/>Your projects</Button></div>}</header>
    {error && <p className="client-page-error" role="alert">{error}</p>}{busy && <Loading label="Loading your projects…"/>}
    {submissionNotice&&<p role="status" className="contact-success">{submissionNotice}</p>}
    {!opened && !busy && <div className="client-project-overview">{[[FolderOpen,'Projects',projects.length],[Clock,'In progress',projects.filter(project=>!project.approved).length],[CheckCircle2,'Ready to view',projects.filter(project=>project.approved).length]].map(([Icon,label,count])=><div key={label}><span><Icon size={18}/>{label}</span><strong>{count}</strong></div>)}</div>}
    {submission && <AccountDialog title={submission.id?`Add floor plans · ${submission.name}`:'New project request'} description="Share the project details and available floor plans. Admin reviews your request and assigns a Designer." className="client-project-dialog" busy={submissionBusy} onClose={()=>{setSubmission(null);setRefresh(n=>n+1)}}><ClientPlanSubmission key={submission.id || 'new'} embedded onBusyChange={setSubmissionBusy} project={submission.id?submission:undefined} onSubmitted={message=>{setSubmissionNotice(message);setSubmission(null);setRefresh(n=>n+1)}} onClose={()=>{setSubmission(null);setRefresh(n=>n+1)}}/></AccountDialog>}
    {editing && <AccountDialog title={`Edit request · ${editing.name}`} description="Admin returned this request. Update the details and send it again." className="client-project-dialog" busy={editBusy} onClose={()=>{setEditing(null);setRefresh(n=>n+1)}}><ClientRequestEdit project={editing} onBusyChange={setEditBusy} onClose={()=>setEditing(null)} onSaved={message=>{setSubmissionNotice(message);setEditing(null);setRefresh(n=>n+1)}}/></AccountDialog>}
    {!opened && !busy && <ClientProjectTable projects={projects} onOpen={project=>open(project)} onSubmit={startSubmission} onEdit={project=>{setSubmissionNotice('');setEditing(project)}}/>}
    {opened && <ClientApprovals key={`approvals-${opened.loads}`} projectId={opened.project.id} publication={publication} quotations={opened.quotations} onDecided={message=>open(opened.project,message)}/>}
    {opened && !publication && <p>VED has not published a plan for this project yet.</p>}
    {publication && <><p className="client-publication-note">{publication.estimate?'Published':'Approved'} {new Date(publication.approved_at).toLocaleDateString()} - Read-only planning presentation</p>
      <label className="studio-field">Floor / approved layout<select value={floor} onChange={e => setFloor(e.target.value)}>{publication.layouts.map(x => <option key={x.id} value={x.id}>{x.floor_name || `Floor ${x.floor_id}`} · Version {x.version}</option>)}</select></label>
      {approvedDraft && <div className="workflow-dashboard-tabs" role="group" aria-label="Read-only layout view"><Button variant={view==='2d'?'default':'outline'} aria-pressed={view==='2d'} onClick={()=>setView('2d')}>2D layout</Button><Button variant={view==='3d'?'default':'outline'} aria-pressed={view==='3d'} onClick={()=>setView('3d')}>3D view</Button></div>}
      {scene ? <Viewer3DErrorBoundary projectId={publication.project.id}><Suspense fallback={<PageLoading label="Building the 3D view…"/>}><div className="workflow-client-view">{approvedDraft && view==='2d' ? <PlanCanvas key={layout.id} readOnlyPresentation width={layout.width} height={layout.height} draft={approvedDraft} tool="pan" layers={{source:false,walls:true,rooms:false,symbols:true,wirings:true,dimensions:false,names:false}} presentations={presentations}/> : <Canvas scene={scene} readOnlyPresentation estimated={layout.kind==='approved_draft'} projectLabel={publication.project.name}/>}</div></Suspense></Viewer3DErrorBoundary> : <p>This saved layout is available for VED review; its 3D preview needs an updated geometry version.</p>}
      {publication.estimate ? <ApprovedClientBOM key={`bom-${opened.loads}`} estimate={publication.estimate} project={publication.project} decision={publication.decision} bidUrl={`/client/projects/${publication.project.id}/bid-summary`}/> : <p>Layout approved. Ask VED Admin to publish the project BOM.</p>}
    </>}
  </section>
}
