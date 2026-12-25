import { NotificationCenter } from '../../components/NotificationCenter.jsx'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { Skeleton } from '../../components/ui/skeleton.jsx'
import { useLoaded } from '../../lib/useLoaded.js'
import { accountTasks, loadAdminHome, loadDesignerHome, messageTasks, setupTasks, taskCount } from './homeTasks.js'
import { listed } from './projectSteps.js'
import { ProjectLink, ProjectTable } from './ProjectTable.jsx'
import { StageBars } from './StageBars.jsx'
import { TaskList } from './TaskList.jsx'
import { projectTasks } from './workRows.js'

const H2 = 'm-0 text-[22px] leading-tight font-semibold tracking-[-.01em]'
// A big screen shows your tasks on the left and the other projects beside them.
const COLUMNS = 'wide:grid wide:grid-cols-[minmax(0,10fr)_minmax(0,11fr)] wide:items-start wide:gap-x-14'
const BESIDE = 'mt-9 min-w-0 wide:mt-0'
const LINK = 'cursor-pointer border-0 bg-transparent p-0 text-base font-semibold text-foreground underline underline-offset-3 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'

function HomeLoading() {
  return <Loading label="Loading your home page…" className="gap-7.5">
    <Skeleton className="h-9 w-65 max-w-full"/>
    <div className={COLUMNS}>
      <div className="flex flex-col gap-8"><Skeleton className="h-30"/>{[1, 2, 3].map(line => <div key={line} className="flex items-center justify-between gap-5"><div className="flex-1"><Skeleton className="w-3/5"/><Skeleton className="mt-2 w-2/5"/></div><Skeleton className="h-11 w-45"/></div>)}</div>
      <div className="hidden flex-col gap-7 wide:flex"><Skeleton className="h-7 w-1/2"/>{[1, 2, 3, 4].map(line => <Skeleton key={line} className="h-9"/>)}</div>
    </div>
  </Loading>
}

export function LoadProblem({ onRetry }) {
  return <Empty role="alert"><EmptyTitle>This page did not load</EmptyTitle><EmptyDescription>VED could not get the data. Your work is safe.</EmptyDescription><Button variant="outline" onClick={onRetry}>Try again</Button></Empty>
}

const Missing = ({ names, onRetry }) => names.length > 0 && <Alert variant="warning" className="mb-5">VED could not check {listed(names)}. <button type="button" className={LINK} onClick={onRetry}>Try again</button></Alert>
const seeAll = rows => rows.length === 1 ? 'See your project' : `See all ${rows.length} projects`

/** What an Admin has to do, then what waits for someone else. */
export function AdminHome() {
  const { data, state, retry } = useLoaded(loadAdminHome)
  const rows = data?.rows || []
  const setup = data?.setup ? setupTasks(data.setup) : []
  const tasks = data ? [...projectTasks(rows), ...messageTasks(data.messages), ...accountTasks(data.accounts), ...setup] : []
  const waiting = rows.filter(row => ['Designer', 'Client'].includes(row.group))
  const title = tasks.length && tasks.length === setup.length ? 'Set up VED' : tasks.length ? taskCount(tasks) : 'Home'
  return <div>
    {state === 'loading' ? <HomeLoading/> : <>
      <PageHeading title={title} className="mb-7.5"><Button asChild variant="outline"><a href="#/app/projects/new"><Icon name="plus"/>New project</a></Button></PageHeading>
      {state === 'error' ? <LoadProblem onRetry={retry}/> : <>
        <Missing names={data.missing} onRetry={retry}/>
        <div className={COLUMNS}><div className="min-w-0"><TaskList tasks={tasks}/></div>
        {rows.length > 0 ? <section aria-labelledby="waiting-title" className={BESIDE}>
          <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1"><h2 id="waiting-title" className={H2}>Waiting for someone else</h2><a href="#/app/projects" className={LINK}>{seeAll(rows)}</a></div>
          {waiting.length > 0 ? <ProjectTable rows={waiting.slice(0, 8)} caption="Projects that wait for a designer or a client" designers/> : <p className="m-0 text-muted-foreground">No project waits for a designer or a client.</p>}
        </section> : <section aria-labelledby="projects-title" className={BESIDE}>
          <h2 id="projects-title" className={H2}>Projects</h2>
          <Empty className="mt-3"><EmptyTitle>No projects yet</EmptyTitle><EmptyDescription className="mb-0">They appear here when a client sends a request, or when you create one.</EmptyDescription></Empty>
        </section>}</div>
      </>}
    </>}
  </div>
}

/** What a Designer has to do, then their other open projects. Updates from VED open beside the title. */
export function DesignerHome() {
  const { data, state, retry } = useLoaded(loadDesignerHome)
  const rows = data?.rows
  const tasks = data ? [...projectTasks(data.rows), ...messageTasks(data.messages)] : []
  const others = (rows || []).filter(row => row.group !== 'you' && row.key !== 'finished')
  return <div>
    {state === 'loading' ? <HomeLoading/> : <>
      <PageHeading title={tasks.length ? taskCount(tasks) : 'My work'} className="mb-7.5"><NotificationCenter updates/></PageHeading>
      {state === 'error' ? <LoadProblem onRetry={retry}/> : <>
        <Missing names={data.missing} onRetry={retry}/>
        {!rows.length && !tasks.length && <Empty><EmptyTitle>No projects yet</EmptyTitle><EmptyDescription className="mb-0">They appear here when VED gives you one.</EmptyDescription></Empty>}
        <div className={COLUMNS}>{(rows.length > 0 || tasks.length > 0) && <div className="min-w-0"><TaskList tasks={tasks}/></div>}
        {rows.length > 0 && <section aria-labelledby="others-title" className={BESIDE}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1"><h2 id="others-title" className={H2}>Nothing to do on these now</h2><a href="#/app/projects" className={LINK}>{seeAll(rows)}</a></div>
          {others.length > 0 ? <ul className="m-0 mt-2 list-none p-0">{others.map(row => <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_210px_minmax(0,1fr)] items-center gap-x-6 gap-y-1 border-b border-border py-3.5 phone:grid-cols-1">
            <div className="min-w-0 wrap-anywhere"><ProjectLink row={row}/><span className="block text-muted-foreground">{row.client}</span></div>
            <StageBars at={row.at} step={row.step}/>
            <p className="m-0">{row.sentence}</p>
          </li>)}</ul> : <p className="mt-2 mb-0 text-muted-foreground">Every open project has something for you to do.</p>}
        </section>}</div>
      </>}
    </>}
  </div>
}
