import { useCallback, useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Badge } from '../../components/ui/badge.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { refreshMenuCounts } from '../../components/useMenuCounts.js'
import { useLoaded } from '../../lib/useLoaded.js'
import { messageDay } from '../messages/messageDate.js'
import { ProjectMessagesPanel } from '../messages/ProjectMessagesPanel.jsx'
import { useProjectMessages } from '../messages/projectMessagesContext.js'
import { timeRange } from './availabilityTimes.js'
import { FreeTimes } from './ClientAvailability.jsx'
import { MaterialCosts, QuotationCosts } from './ClientCosts.jsx'
import { ClientDecision } from './ClientDecision.jsx'
import { ClientPlan } from './ClientPlan.jsx'
import { quotationTitle } from './clientSteps.js'
import { decisionWords } from './decisionWords.js'
import { DetailsList } from './DetailsList.jsx'
import { PartHeading } from './PartHeading.jsx'
import { dayInText, money } from './projectSteps.js'
import { clientEvent } from './projectWords.js'

export const PLAN_GRID = 'grid grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)] items-start gap-x-13 gap-y-7 max-[1080px]:grid-cols-1'
const HALVES = 'grid grid-cols-2 items-start gap-x-14 gap-y-9 max-[1080px]:grid-cols-1'
const ANSWER = { approved: ['Approved', 'success'], rejected: ['Rejected', 'destructive'] }

function AnswerBadge({ decision }) {
  if (!decision) return null
  const [word, variant] = ANSWER[decision.decision]
  return <Badge variant={variant}>{word} {dayInText(decision.decided_at)}</Badge>
}

/** The plan VED published, after the answer or while its cost is still being made. */
export function PlanTab({ publication }) {
  const { decision, estimate } = publication
  const title = decision?.decision === 'approved' ? 'The plan you approved' : decision ? 'The plan you rejected' : 'The plan'
  return <div className={PLAN_GRID}>
    <ClientPlan publication={publication} title={title}><AnswerBadge decision={decision}/></ClientPlan>
    {estimate ? <MaterialCosts publication={publication} project={publication.project}/> : <section aria-labelledby="cost-title"><PartHeading id="cost-title" title="Materials and cost"/><p className="mt-1.5 mb-0">VED is still preparing the cost of this plan.</p></section>}
  </div>
}

/** Shows its children once someone scrolls to them, so an unseen message is not marked as read. */
function WhenSeen({ children }) {
  const place = useRef(null), [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (seen) return undefined
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setSeen(true) })
    observer.observe(place.current)
    return () => observer.disconnect()
  }, [seen])
  return seen ? children : <div ref={place} className="min-h-75"/>
}

export function MessagesTab({ projectId, focus }) {
  const { apply } = useProjectMessages()
  const read = useCallback(result => { apply?.(result); refreshMenuCounts() }, [apply])
  return <WhenSeen><ProjectMessagesPanel projectId={projectId} beside focus={focus} onRead={read}/></WhenSeen>
}

const VISIT = { scheduled: ['Booked', 'default'], completed: ['Done', 'success'], cancelled: ['Cancelled', 'destructive'] }

export function ClientVisitsTab({ projectId }) {
  const load = useCallback(signal => workflowRequest(`/client/projects/${projectId}/site-visits`, { signal }), [projectId])
  const { data: visits, state, retry } = useLoaded(load)
  return <div className={HALVES}>
    <section aria-labelledby="visits-title"><PartHeading id="visits-title" title="Site visits"/>
      {state === 'loading' && <Loading label="Loading the visits…" rows={2} className="mt-4"/>}
      {state === 'error' && <div className="mt-3 flex flex-col items-start gap-3"><p role="alert" className="m-0">The visits could not be loaded.</p><Button variant="outline" onClick={retry}>Try again</Button></div>}
      {visits && !visits.length && <p className="mt-1.5 mb-0 text-muted-foreground">No visit yet.</p>}
      {visits?.length > 0 && <ul className="m-0 mt-1 list-none p-0">{visits.map(visit => { const [status, variant] = VISIT[visit.status] || [visit.status]
        return <li key={visit.id} className="flex min-h-13 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-border py-2.5"><span className="font-semibold">{timeRange(visit.scheduled_start, visit.scheduled_end)}</span><Badge variant={variant}>{status}</Badge></li> })}</ul>}
    </section>
    <FreeTimes projectId={projectId}/>
  </div>
}

/** Every quotation that is not already open above the tabs, newest first. */
export function QuotationsTab({ quotations, project, onDecided }) {
  return <div className="flex flex-col gap-9">{quotations.map(quotation => <div key={quotation.id} className="grid grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)] items-start gap-x-13 gap-y-5 not-first:border-t not-first:border-border not-first:pt-7 max-[1080px]:grid-cols-1">
    <QuotationCosts quotation={quotation} budget={project.allocated_budget}><AnswerBadge decision={quotation.decision}/></QuotationCosts>
    {quotation.decision ? quotation.agreed_price && <p className="m-0 font-semibold">This is the agreed price{quotation.final_bid ? '' : ' until you approve the final bid'}.</p>
      : quotation.can_decide || quotation.closed_reason ? <ClientDecision projectId={project.id} subject={{ subject_type: 'quotation', subject_id: quotation.id }} item={quotation} words={decisionWords(quotation.final_bid ? 'bid' : 'quotation', { price: money(quotation.amount, quotation.currency) })} onDecided={(message) => onDecided(message, `You answered ${quotationTitle(quotation).toLowerCase()}.`)}/>
        : <p className="m-0 text-muted-foreground">VED replaced it with a newer quotation.</p>}
  </div>)}</div>
}

export function ClientHistoryTab({ events, onRetry }) {
  const lines = events?.map((event, index) => ({ ...clientEvent(event), at: event.at, id: index })).filter(event => event.title)
  return <section aria-label="History">
    {!events ? <div className="flex flex-col items-start gap-3"><p role="alert" className="m-0">The history could not be loaded.</p><Button variant="outline" onClick={onRetry}>Try again</Button></div>
      : !lines.length ? <p className="m-0 text-muted-foreground">Nothing has happened on this project yet.</p>
        : <ol className="m-0 list-none p-0">{lines.map(({ id, at, title, text }) => <li key={id} className="grid grid-cols-[150px_minmax(0,1fr)] gap-x-5 border-b border-border py-3 first:pt-0 phone:grid-cols-1">
          <time dateTime={at} title={new Date(at).toLocaleString()} className="text-muted-foreground">{messageDay(at)}</time>
          <div className="min-w-0 wrap-anywhere"><p className="m-0 font-semibold">{title}</p>{text && <p className="mt-0.5 mb-0 leading-normal whitespace-pre-line text-muted-foreground">{text}</p>}</div></li>)}</ol>}
  </section>
}

/** While VED prepares the final bid: what is settled, and what the bid will add. */
export function AgreedSoFar({ project, publication, agreed }) {
  return <div className={HALVES}>
    <section aria-labelledby="agreed-title"><PartHeading id="agreed-title" title="Agreed so far"/><DetailsList items={[
      ['Price', agreed && <><strong className="font-semibold">{money(agreed.amount, agreed.currency)}</strong><br/>{quotationTitle(agreed)}, agreed {dayInText(agreed.decision.decided_at)}</>],
      ['Plan', publication.decision && `Approved ${dayInText(publication.decision.decided_at)}`],
      ['Your budget', project.allocated_budget != null && money(project.allocated_budget)],
    ]}/></section>
    <section aria-labelledby="adds-title"><PartHeading id="adds-title" title="What the bid adds"/><p className="mt-1.5 mb-0 leading-normal">Labor, markup and other charges, on top of the materials you approved.{agreed && ' The agreed price stays until you approve the bid.'}</p></section>
  </div>
}
