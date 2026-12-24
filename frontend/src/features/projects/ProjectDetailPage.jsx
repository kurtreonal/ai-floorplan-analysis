import { useCallback, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../components/ui/dropdown-menu.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { Skeleton } from '../../components/ui/skeleton.jsx'
import { TabsNav } from '../../components/ui/tabs.jsx'
import { refreshMenuCounts } from '../../components/useMenuCounts.js'
import { useSend } from '../../lib/useSend.js'
import { getProjectHref } from '../../routes/projectRoutes.js'
import { ProjectMessagesButton } from '../messages/ProjectMessagesButton.jsx'
import { CostsTab } from './CostsTab.jsx'
import { HistoryTab } from './HistoryTab.jsx'
import { OverviewTab } from './OverviewTab.jsx'
import { PlansTab } from './PlansTab.jsx'
import { AssignmentDialog, DeleteProjectDialog, EditProjectDialog, MoveStageDialog } from './ProjectDialogs.jsx'
import { NextStepCard, ProjectProgress } from './ProjectProgress.jsx'
import { bidState, isRequest, projectView } from './projectSteps.js'
import { RequestTab } from './RequestTab.jsx'
import { useProjectPage } from './useProjectPage.js'
import { useProjectPlans } from './useProjectPlans.js'
import { VisitsTab } from './VisitsTab.jsx'

const TABS = [['overview', 'Overview'], ['plans', 'Plans'], ['costs', 'Costs'], ['visits', 'Visits'], ['history', 'History']]
const CRUMB = 'inline-flex min-h-9 items-center text-[15px] text-muted-foreground underline underline-offset-3 hover:text-foreground focus-visible:outline-3 focus-visible:outline-ring'

function Unavailable({ error, onRetry }) {
  return <section aria-labelledby="project-problem" className="max-w-[640px]">
    <PageHeading title="This project can’t be opened"/>
    <p id="project-problem" role="alert" className="mt-0 mb-5">{error}</p>
    <div className="flex flex-wrap gap-2.5">{onRetry && <Button onClick={onRetry}>Try again</Button>}<Button asChild variant="outline"><a href="#/app">Back to Home</a></Button></div>
  </section>
}

function ProjectLoading() {
  return <Loading label="Loading project details…" className="gap-6">
    <Skeleton className="h-10 w-80 max-w-full"/><Skeleton className="h-14"/><Skeleton className="h-32"/><Skeleton className="h-64"/></Loading>
}

export function ProjectDetailPage({ projectId, tab = 'overview', session }) {
  // A Client's page has one tab more, for its messages.
  return projectId ? <ProjectPage projectId={projectId} tab={TABS.some(([id]) => id === tab) ? tab : 'overview'} role={session?.user?.role}/> : <Unavailable error="The project address is invalid."/>
}

function ProjectPage({ projectId, tab, role }) {
  const admin = role === 'ADMIN'
  const { project, workflow, costs, error, reload, retry, setProject } = useProjectPage(projectId, role)
  const planData = useProjectPlans(projectId)
  const [act, setAct] = useState(null) // { what: edit | client | designer | move | delete | finish, returnTo }
  const [asked, setAsked] = useState({ task: null, count: 0 }) // What the next step card asks a tab to open: decision | upload | blank.
  const step = useSend()
  const answered = useCallback(() => setAsked(current => ({ ...current, task: null })), [])

  if (!project) return error ? <Unavailable error={error} onRetry={retry}/> : <ProjectLoading/>

  const changed = async () => { refreshMenuCounts(); await reload() }
  const plansLoading = planData.state === 'loading'
  const { stage, steps, next } = projectView({ project, workflow, role, plans: planData.state === 'ready' ? planData.plans : null, costs })
  const request = admin && isRequest(project)
  const post = (path, body) => step.run(async () => { await workflowRequest(`/projects/${projectId}/${path}`, { method: 'POST', ...(body && { body }) }); await changed() })
  const ask = task => () => setAsked(current => ({ task, count: current.count + 1 }))
  const tasks = {
    decision: () => { if (tab !== 'overview') window.location.hash = getProjectHref(projectId); ask('decision')() },
    publish: () => post(`quotations/${bidState(costs).quotation.id}/publish`),
    start: () => post('workflow', { stage: 'in_progress', note: null }),
    redesign: () => post('workflow', { stage: 'for_design', note: null }),
    finish: () => setAct({ what: 'finish', returnTo: 'project-next' }),
    upload: ask('upload'),
    blank: ask('blank'),
  }
  const { action } = next, here = action?.href === getProjectHref(projectId, tab)
  const look = action?.main ? { variant: 'default' } : { variant: 'outline' }
  const place = 'min-h-12.5 px-6 phone:w-full'
  // A step on the open tab needs no link to it; its form is right below.
  const button = !action || (here && !tasks[action.task]) ? null
    : action.href ? here && action.task === 'bid' ? null : <Button asChild {...look} className={place}><a href={action.href} onClick={tasks[action.task]}>{action.label}</a></Button>
      : <Button id="project-next" {...look} className={place} disabled={step.busy} onClick={tasks[action.task]}>{step.busy ? 'Working…' : action.label}</Button>
  const card = here && action.task === 'bid' ? { ...next, text: `${next.text} Enter the floor area below, then save it.` } : next
  const open = (what, returnTo) => setAct({ what, returnTo })
  const close = () => { setAct(null); step.setError('') }
  const dialog = { project, returnTo: act?.returnTo, onChanged: changed, onClose: close }

  return <article aria-labelledby="project-title">
    <nav aria-label="Breadcrumb"><a href={admin ? '#/app/projects' : '#/app'} className={CRUMB}>{admin ? 'Projects' : 'My work'}</a></nav>
    <PageHeading title={<span id="project-title">{project.name}</span>} intro={[project.client_name, project.location].filter(Boolean).join(', ')}>
      <div className="flex flex-wrap gap-2.5"><ProjectMessagesButton project={project}/>
        {admin && <DropdownMenu>
          <DropdownMenuTrigger asChild><Button id="project-more" variant="outline"><Icon name="more"/>More</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => open('edit', 'project-more')}><Icon name="edit"/>Edit project details</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => open('move', 'project-more')}><Icon name="redo"/>Move to another stage</DropdownMenuItem>
            <DropdownMenuSeparator/>
            <DropdownMenuItem variant="destructive" onSelect={() => open('delete', 'project-more')}><Icon name="close"/>Delete project</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>}</div>
    </PageHeading>
    {error && <Alert variant="warning" className="mb-5">{error} What you see may be old. <button type="button" className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-foreground underline underline-offset-3" onClick={retry}>Try again</button></Alert>}
    <ProjectProgress steps={steps}/>
    <div className="mt-6">{!admin && plansLoading ? <Skeleton className="h-32"/> : <NextStepCard next={card}>{button}</NextStepCard>}</div>
    {!act && step.error && <p role="alert" className="mt-3 mb-0 text-destructive">{step.error}</p>}
    <TabsNav label="Project" className="mt-7" current={tab} items={TABS.map(([id, label]) => ({ id, label, href: getProjectHref(projectId, id) }))}/>
    <div key={tab} className="mt-7 animate-in duration-200 fade-in-0">
      {tab === 'overview' && (request ? <RequestTab project={project} workflow={workflow} stage={stage} planData={planData} decisions={costs.decisions} jump={asked.task === 'decision'} onJumped={answered} onAct={open} onChanged={changed}/>
        : <OverviewTab project={project} role={role} onAct={open} onSaved={setProject}/>)}
      {tab === 'plans' && <PlansTab key={asked.count} project={project} planData={planData} role={role} initialTool={['upload', 'blank'].includes(asked.task) ? asked.task : null} onOpened={answered} onChanged={changed}/>}
      {tab === 'costs' && <CostsTab project={project} stage={stage} costs={costs} role={role} onChanged={changed}/>}
      {tab === 'visits' && <VisitsTab project={project} onChanged={changed}/>}
      {tab === 'history' && <HistoryTab project={project} workflow={workflow} decisions={costs.decisions} onRetry={reload}/>}
    </div>
    {act?.what === 'edit' && <EditProjectDialog {...dialog} onSaved={saved => { setProject(saved); changed() }} onReload={reload}/>}
    {act?.what === 'move' && <MoveStageDialog {...dialog} projectId={projectId} workflow={workflow}/>}
    {['designer', 'client'].includes(act?.what) && <AssignmentDialog {...dialog} what={act.what}/>}
    {act?.what === 'delete' && <DeleteProjectDialog {...dialog}/>}
    {act?.what === 'finish' && <ConfirmDialog title="Mark the project as finished?" description={`${project.client_name || 'The client'} sees that the work is done. A finished project can’t be opened again.`} confirm="Mark as finished" busy={step.busy} error={step.error} returnTo={act.returnTo} onClose={close}
      onConfirm={async () => { if (await post('workflow', { stage: 'completed', note: null })) close() }}/>}
  </article>
}
