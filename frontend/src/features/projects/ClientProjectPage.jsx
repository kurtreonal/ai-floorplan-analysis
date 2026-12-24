import { useCallback, useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Badge } from '../../components/ui/badge.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { Skeleton } from '../../components/ui/skeleton.jsx'
import { TabsNav } from '../../components/ui/tabs.jsx'
import { clearNote, readNote } from '../../lib/leftNote.js'
import { useLoaded } from '../../lib/useLoaded.js'
import { cn } from '../../lib/utils.js'
import { getProjectHref } from '../../routes/projectRoutes.js'
import { useProjectMessages } from '../messages/projectMessagesContext.js'
import { BidCosts, MaterialCosts, QuotationCosts } from './ClientCosts.jsx'
import { ClientCrumb } from './ClientCrumb.jsx'
import { ClientDecision } from './ClientDecision.jsx'
import { ClientPlan } from './ClientPlan.jsx'
import { clientView, totalsText } from './clientSteps.js'
import { AgreedSoFar, ClientHistoryTab, ClientVisitsTab, MessagesTab, PLAN_GRID, PlanTab, QuotationsTab } from './ClientTabs.jsx'
import { decisionWords } from './decisionWords.js'
import { LoadProblem } from './HomePage.jsx'
import { NextStepCard, ProjectProgress } from './ProjectProgress.jsx'
import { isRequest, money } from './projectSteps.js'
import { ReturnedRequest } from './ReturnedRequest.jsx'
import { SentRequest } from './SentRequest.jsx'

/** `extra` answers may fail alone: the page still opens without them. */
const extra = request => request.catch(failure => { if (failure.name === 'AbortError' || failure.status === 401) throw failure; return null })

async function loadProject(id, signal) {
  const get = path => workflowRequest(`/client/projects/${id}/${path}`, { signal })
  const project = (await workflowRequest('/client/projects', { signal })).find(item => item.id === id)
  if (!project) return { missing: true }
  const [request, quotations, publication, bid, events, floors] = await Promise.all([
    get('request'), get('quotations'),
    // A quotation can come before any plan (T4.2), so a missing plan is not a problem.
    get('publication').catch(failure => { if (failure.status === 404) return null; throw failure }),
    extra(get('bid-summary')), extra(get('timeline')), isRequest(project) ? get('files') : [],
  ])
  return { project, request, quotations, publication, bid, events, floors }
}

function ProjectLoading() {
  return <Loading label="Loading your project…" className="gap-6"><Skeleton className="h-10 w-80 max-w-full"/><Skeleton className="h-14"/><Skeleton className="h-32"/><Skeleton className="h-100"/></Loading>
}

function NotFound() {
  return <section aria-labelledby="project-problem" className="max-w-160"><PageHeading title="This project can’t be opened"/>
    <p id="project-problem" role="alert" className="mt-0 mb-5">It is not one of your projects, or VED removed it.</p>
    <Button asChild variant="outline"><a href="#/app">Back to My projects</a></Button></section>
}

/** What came of the last step. It takes the keyboard, because the button that was pressed is gone. */
function Outcome({ outcome }) {
  const place = useRef(null)
  useEffect(() => { if (outcome.focus) place.current.focus() }, [outcome])
  return <div ref={place} tabIndex={-1} className="mb-6 scroll-mt-6 outline-none"><Alert variant={outcome.variant}>{outcome.text}</Alert></div>
}

/** What a Client looks at and answers: the plan with its cost, a final bid or a quotation. */
function Offer({ kind, data, agreed, onDecided }) {
  const { project, publication, quotations, bid } = data, [quotation] = quotations
  if (kind === 'plan') {
    const { estimate } = publication, price = totalsText(estimate.totals || (estimate.currency && estimate.total != null ? { [estimate.currency]: estimate.total } : {}))
    return <div className={`${PLAN_GRID} grid-rows-[auto_1fr]`}>
      <ClientPlan publication={publication}/>
      <div className="row-span-2 min-w-0 max-[1080px]:row-span-1"><MaterialCosts publication={publication} project={publication.project}/></div>
      <ClientDecision key={publication.publication_id} anchor="decide" projectId={project.id} subject={{ subject_type: 'publication', subject_id: publication.publication_id }} item={publication} words={decisionWords('plan', { price })} onDecided={onDecided}/>
    </div>
  }
  const price = money(quotation.amount, quotation.currency)
  return <div className={PLAN_GRID}>
    {kind === 'bid' ? <BidCosts bid={bid} quotation={quotation} agreed={agreed} project={project} publication={publication} approvedAt={publication?.decision?.decision === 'approved' ? publication.decision.decided_at : null}/> : <QuotationCosts quotation={quotation} budget={project.allocated_budget}/>}
    <ClientDecision key={quotation.id} anchor="decide" projectId={project.id} subject={{ subject_type: 'quotation', subject_id: quotation.id }} item={quotation} words={decisionWords(kind, { price, agreed: agreed && money(agreed.amount, agreed.currency) })} onDecided={onDecided}/>
  </div>
}

/** Which tabs this project has, most useful first. What is open above them is not repeated. */
function tabsOf({ publication, quotations }, open) {
  const rest = open === 'quotation' || open === 'bid' ? quotations.slice(1) : quotations
  return { rest, tabs: [publication && open !== 'plan' && ['plans', 'Plan'], ['messages', 'Messages'], ['visits', 'Visits'], rest.length > 0 && ['costs', open === 'quotation' || open === 'bid' ? 'Earlier quotations' : 'Quotation'], ['history', 'History']].filter(Boolean) }
}

function ProjectPage({ projectId, tab }) {
  const load = useCallback(signal => loadProject(projectId, signal), [projectId])
  const { data, state, retry, reload } = useLoaded(load)
  const [outcome, setOutcome] = useState(() => { const text = readNote(); return text && { variant: 'success', text, focus: true } })
  const [answered, setAnswered] = useState(null) // What was just decided stays open, with its answer.
  const [writing, setWriting] = useState(0)
  const lower = useRef(null), jumped = useRef(false), { projects: unread } = useProjectMessages()
  const ready = state === 'ready' && !data.missing
  useEffect(clearNote, [])
  // An address that names a tab opens the page at its tabs.
  useEffect(() => { if (ready && !jumped.current) { jumped.current = true; if (tab !== 'overview') lower.current.scrollIntoView() } }, [ready, tab])

  if (state === 'loading') return <ProjectLoading/>
  if (state === 'error') return <><ClientCrumb/><LoadProblem onRetry={retry}/></>
  if (data.missing) return <NotFound/>

  const { project, request, quotations, publication, events, floors } = data
  const { waiting, steps, next } = clientView(project, { events, startDate: request.preferred_start_date })
  const offer = waiting && waiting !== 'returned' ? waiting : answered
  const { rest, tabs } = tabsOf(data, offer), current = tabs.some(([id]) => id === tab) ? tab : tabs[0][0]
  const agreed = quotations.slice(1).find(quotation => quotation.agreed_price) || quotations.slice(1).find(quotation => quotation.decision?.decision === 'approved')
  const price = quotations.find(quotation => quotation.agreed_price)
  const people = isRequest(project) ? project.requested_designer_name && `You asked for ${project.requested_designer_name}` : project.assigned_designer_name && `Designer: ${project.assigned_designer_name}`

  /** `refused`: VED changed or closed what was on the screen, so nothing was saved. */
  async function decided(refused, done) {
    if (!refused && !done) setAnswered(waiting)
    if (refused) setAnswered(null)
    await reload()
    setOutcome(refused ? { variant: 'warning', text: refused, focus: true } : done ? { variant: 'success', text: done, focus: true } : null)
  }
  async function sent(text) { await reload(); setOutcome({ variant: 'success', text, focus: true }) }
  function write() { window.location.hash = getProjectHref(projectId, 'messages'); setWriting(count => count + 1); lower.current.scrollIntoView() }
  function toDecision() { const box = document.getElementById('decide'); box.scrollIntoView(); box.querySelector('h2')?.focus({ preventScroll: true }) }

  return <article aria-labelledby="project-title">
    <ClientCrumb/>
    <PageHeading title={<span id="project-title">{project.name}</span>} intro={[project.location, people].filter(Boolean).join('. ')}><Button variant="outline" onClick={write}><Icon name="message"/>Message VED</Button></PageHeading>
    {outcome && <Outcome outcome={outcome}/>}
    <ProjectProgress steps={steps}/>
    <div className="mt-6"><NextStepCard next={next}>{waiting && waiting !== 'returned' && <Button variant="outline" className={cn('min-h-12.5 border-transparent px-6 phone:w-full', waiting !== 'plan' && 'min-[1081px]:hidden')} onClick={toDecision}>Go to the decision</Button>}</NextStepCard></div>
    <div className="mt-7 empty:hidden">
      {waiting === 'returned' ? <ReturnedRequest key={request.returned_at} request={request} floors={floors} onSent={() => sent('Your request was sent again.')}/>
        : offer ? <Offer kind={offer} data={data} agreed={agreed} onDecided={decided}/>
          : isRequest(project) ? <SentRequest project={project} request={request} floors={floors} onSent={sent}/>
            : project.workflow_stage === 'client_approved' && publication && <AgreedSoFar project={project} publication={publication} agreed={price}/>}
    </div>
    <div ref={lower} className="mt-10 scroll-mt-4" onClick={() => setWriting(0)}><TabsNav label="More about this project" current={current} items={tabs.map(([id, label]) => ({ id, label, href: getProjectHref(projectId, id), count: id === 'messages' && unread.some(item => item.project_id === projectId && item.unread > 0) && <Badge variant="warning">New</Badge> }))}/></div>
    <div key={current} className="mt-6 min-h-60 animate-in duration-200 fade-in-0">
      {current === 'plans' && <PlanTab publication={publication}/>}
      {current === 'messages' && <MessagesTab projectId={projectId} focus={writing}/>}
      {current === 'visits' && <ClientVisitsTab projectId={projectId}/>}
      {current === 'costs' && <QuotationsTab quotations={rest} project={project} onDecided={decided}/>}
      {current === 'history' && <ClientHistoryTab events={events} onRetry={reload}/>}
    </div>
  </article>
}

/** A Client's own project, at its own address: where it is, what needs an answer, then everything else. */
export function ClientProjectPage({ projectId, tab }) {
  return projectId ? <ProjectPage key={projectId} projectId={projectId} tab={tab}/> : <NotFound/>
}
