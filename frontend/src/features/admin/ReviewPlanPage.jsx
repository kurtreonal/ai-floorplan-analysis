import { useCallback, useEffect, useMemo, useState } from 'react'
import { applicationDefaults } from '../../api/applicationDefaults.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { fetchProject } from '../../api/projects.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { Skeleton } from '../../components/ui/skeleton.jsx'
import { useLoaded } from '../../lib/useLoaded.js'
import { getAdminHref, getPlanEditorHref, getProjectHref, getReviewsHref } from '../../routes/projectRoutes.js'
import { MaterialTable } from '../projects/ClientCosts.jsx'
import { ClientPlan, DeviceKey } from '../projects/ClientPlan.jsx'
import { devicesOf, leavingOf } from '../projects/clientPlan.js'
import { PLAN_GRID } from '../projects/ClientTabs.jsx'
import { NextStepCard, ProjectProgress } from '../projects/ProjectProgress.jsx'
import { onDay } from '../projects/projectSteps.js'
import { loadWorkflow } from '../projects/useProjectPage.js'
import { count } from './catalogWords.js'
import { ReviewDecision } from './ReviewDecision.jsx'
import { clientOf, designerOf, deviceOrigin, materialSums, planVersion, reviewView, starting, unsureDevices } from './reviews.js'

const H2 = 'm-0 text-[22px] leading-tight font-semibold tracking-[-.01em]'
const CRUMB = 'inline-flex min-h-9 items-center text-[15px] text-muted-foreground underline underline-offset-3 hover:text-foreground focus-visible:outline-3 focus-visible:outline-ring'
const LINK = 'font-semibold text-foreground underline underline-offset-3 focus-visible:outline-3 focus-visible:outline-ring'
const LISTED = 8

/** The project and its stage, for the progress bar. Without them the plan can still be reviewed. */
async function loadPlace(projectId, signal) {
  const [project, workflow] = await Promise.all([fetchProject(projectId, { signal }).catch(() => null), loadWorkflow(projectId, signal)])
  return { project, workflow }
}
async function loadVisit(projectId, signal) {
  const [defaults, visits] = await Promise.all([applicationDefaults(null, signal), workflowRequest(`/projects/${projectId}/site-visits`, { signal })])
  return visits.some(visit => visit.status === 'completed') ? 'done' : defaults.settings.require_site_visit_before_publication ? 'missing' : null
}

const Crumb = ({ tab }) => <nav aria-label="Breadcrumb"><a href={getReviewsHref(tab)} className={CRUMB}>All reviews</a></nav>

/** One plan that a designer sent: its drawing, devices and cost, and the decision. */
export function ReviewPlanPage({ reviewId }) {
  useEffect(() => { document.documentElement.scrollTop = 0 }, []) // Not where the list was scrolled to.
  const load = useCallback(async signal => {
    const rows = await workflowRequest('/admin/draft-submissions', { signal }), row = rows.find(one => one.review_id === reviewId)
    if (!row) return { row: null }
    return { row, kept: rows.filter(one => one.status === 'approved' && one.project_id === row.project_id && one.floor_plan_id !== row.floor_plan_id).length, ...await loadPlace(row.project_id, signal) }
  }, [reviewId])
  const { data, state, retry, reload } = useLoaded(load)
  const [decided, setDecided] = useState(null) // How it stands after a decision, until the list says the same.
  if (state === 'loading') return <section aria-label="Review a plan"><Crumb/><Loading label="Loading the plan…" className="mt-2 gap-6"><Skeleton className="h-10 w-80 max-w-full"/><Skeleton className="h-14"/><Skeleton className="h-32"/><Skeleton className="h-90"/></Loading></section>
  if (state === 'error') return <section aria-label="Review a plan"><Crumb/><Empty role="alert" className="mt-3"><EmptyTitle>This plan did not load</EmptyTitle><EmptyDescription>VED could not get it. Nothing was decided.</EmptyDescription><Button variant="outline" onClick={retry}>Try again</Button></Empty></section>
  const shown = decided && data.row?.status !== decided.row.status ? decided : data
  if (!shown.row) return <section aria-label="Review a plan"><Crumb/><Empty className="mt-3"><EmptyTitle>This plan is not waiting for you</EmptyTitle><EmptyDescription>It was returned, or the designer has saved a newer version since.</EmptyDescription><Button asChild variant="outline"><a href={getReviewsHref()}>See all reviews</a></Button></Empty></section>
  async function onDecided(row) {
    const place = await loadPlace(row.project_id)
    setDecided({ ...shown, ...place, row }); reload()
  }
  return <Review {...shown} onDecided={onDecided}/>
}

function Review({ row, project, workflow, kept, onDecided }) {
  const { review_id: id, project_id: projectId, status } = row, client = clientOf(row), designer = designerOf(row)
  const plan = useLoaded(useCallback(signal => workflowRequest(`/admin/draft-submissions/${id}/plan`, { signal }), [id]))
  // A list that can't be made is only a warning: the plan can still be approved (panel audit A-05).
  const bom = useLoaded(useCallback(signal => workflowRequest(`/admin/draft-submissions/${id}/bom`, { signal }).catch(problem => { if (problem.status === 401) throw problem; return { problem: problem.message } }), [id]))
  const visit = useLoaded(useCallback(signal => loadVisit(projectId, signal), [projectId]))
  const drawing = useMemo(() => {
    const layout = plan.data?.layouts[0]
    if (!layout) return null
    const { draft } = layout, { scores } = plan.data, { devices, presentations } = devicesOf(draft, plan.data.legend_artwork)
    const unsure = unsureDevices({ draft, scores, presentations, designer })
    return { devices, unsure, flags: Object.fromEntries(unsure.map(one => [one.id, one.number])), origin: deviceOrigin({ draft, scores, designer }) }
  }, [plan.data, designer])
  const { steps, next } = reviewView({ row, project, workflow, marks: drawing?.unsure.length })
  const toDecision = () => { const box = document.getElementById('decide'); box.scrollIntoView(); box.querySelector('h2').focus({ preventScroll: true }) }
  const intro = `${starting(client)}. ${planVersion(row)}, ${status === 'submitted' ? `sent by ${designer} ${onDay(row.decided_at)}` : `drawn by ${designer}`}.`
  return <article aria-labelledby="review-title">
    <Crumb tab={status === 'approved' ? 'approved' : 'waiting'}/>
    <PageHeading title={<span id="review-title">{row.project_name}</span>} intro={intro}><Button asChild variant="outline"><a href={getProjectHref(projectId)}>Open the project</a></Button></PageHeading>
    {steps && <ProjectProgress steps={steps}/>}
    <div className="mt-6"><NextStepCard next={next}>{status === 'submitted' && <Button className="min-h-12.5 px-6 phone:w-full" onClick={toDecision}>Go to the decision</Button>}</NextStepCard></div>
    <div className={`mt-9 ${PLAN_GRID}`}>
      {plan.state === 'loading' ? <Loading label="Loading the drawing…"><Skeleton className="h-8 w-60 max-w-full"/><Skeleton className="h-100"/></Loading>
        : plan.state === 'error' ? <Empty role="alert"><EmptyTitle>The drawing did not load</EmptyTitle><EmptyDescription>Look at it before you decide.</EmptyDescription><Button variant="outline" onClick={plan.retry}>Try again</Button></Empty>
          : <ClientPlan publication={plan.data} title="The plan" flags={drawing.flags} marks={false} problem="The drawing of this version can’t be shown here. Open the full plan to see it.">
            <Button asChild variant="outline"><a href={getPlanEditorHref(projectId, row.floor_id, row.floor_plan_id, row.processing_job_id)}>Open the full plan</a></Button></ClientPlan>}
      <div className="flex min-w-0 flex-col gap-7">
        {row.latest_revision_number > row.revision_number && <Alert variant="default" icon="edit">{starting(designer)} is working on version {row.latest_revision_number}. “Open the full plan” shows that one.</Alert>}
        {drawing && <section aria-labelledby="devices-title"><div className="flex min-h-11 items-center"><h2 id="devices-title" className={H2}>Devices</h2></div><DeviceKey devices={drawing.devices} passages={leavingOf(plan.data.layouts[0])} lines/><p className="mt-3 mb-0 leading-normal text-muted-foreground">{drawing.origin}</p></section>}
        {drawing?.unsure.length > 0 && <section aria-labelledby="unsure-title"><h2 id="unsure-title" className={H2}>The software was unsure</h2>
          <ol className="mt-3 mb-0 flex list-none flex-col gap-3.5 p-0">{drawing.unsure.slice(0, LISTED).map(({ id: device, number, name, text }) => <li key={device} className="flex gap-3"><span className="grid size-6.5 shrink-0 place-items-center rounded-full bg-secondary text-[15px] font-semibold text-secondary-foreground"><span className="sr-only">Mark </span>{number}</span><div className="min-w-0"><p className="m-0 font-semibold wrap-anywhere">{name}</p><p className="m-0 text-muted-foreground">{text}</p></div></li>)}</ol>
          {drawing.unsure.length > LISTED && <p className="mt-3 mb-0 text-muted-foreground">{count(drawing.unsure.length - LISTED, 'more is', 'more are')} marked on the drawing.</p>}</section>}
      </div>
    </div>
    <div className="mt-10 grid grid-cols-2 items-start gap-x-14 gap-y-9 max-[1080px]:grid-cols-1">
      {status === 'submitted' ? <Materials bom={bom} client={client}/> : status === 'approved' && <section aria-labelledby="materials-title"><h2 id="materials-title" className={H2}>Materials</h2><p className="mt-3 mb-0 leading-normal">The materials and prices were saved when the plan was approved. Later price changes do not change them. <a href={getProjectHref(projectId, 'costs')} className={LINK}>Open the costs</a></p></section>}
      <ReviewDecision row={row} visit={visit.data} sums={materialSums(bom.data)} kept={kept} onDecided={onDecided}/>
    </div>
  </article>
}

/** The cost of the plan as the client will see it. The list itself opens with a button. */
function Materials({ bom: { data, state, retry }, client }) {
  const [open, setOpen] = useState(false), sums = materialSums(data)
  return <section aria-labelledby="materials-title" className="min-w-0">
    <h2 id="materials-title" className={H2}>Materials</h2>
    {state === 'loading' ? <Loading label="Adding up the materials…" plain rows={3} className="mt-4"/>
      : !sums ? <div className="mt-3"><p role="alert" className="mt-0 mb-3 leading-normal">The cost could not be checked{data?.problem ? `: ${data.problem}` : '.'} You can still approve.</p><Button variant="outline" onClick={retry}>Try again</Button></div>
        : !sums.lines ? <p className="mt-3 mb-0 leading-normal">This plan has no materials yet, so {client} sees no cost.</p> : <>
          <p className="mt-2 mb-0 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 border-b border-border py-2.5"><span>{sums.unpriced ? `${sums.lines - sums.unpriced} of ${count(sums.lines, 'item', 'items')} with a price` : count(sums.lines, 'item', 'items')}</span><strong className="text-xl font-semibold tabular-nums">{sums.amount || 'Not priced yet'}</strong></p>
          {sums.incomplete && <Alert variant="warning" className="mt-4"><strong className="block font-semibold">{[sums.unpriced && `${count(sums.unpriced, 'item has', 'items have')} no price.`, sums.unmeasured && `${count(sums.unmeasured, 'part is', 'parts are')} not fully measured.`].filter(Boolean).join(' ') || 'Some items have no price or no measurement.'}</strong>
            They are not in this amount. You can still approve, and {client} sees it as “Priced so far”. The final bid needs every price. {sums.unpriced > 0 && <a href={getAdminHref('prices')} className={LINK}>Add the prices</a>}</Alert>}
          <Button variant="outline" className="mt-4" aria-expanded={open} aria-controls="material-list" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'} the material list</Button>
          <div id="material-list" className="mt-3">{open && <div className="animate-in duration-200 fade-in-0"><MaterialTable estimate={data} label="Material list"/></div>}</div>
        </>}
  </section>
}
