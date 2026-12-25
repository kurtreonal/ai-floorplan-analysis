import { useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { ShowMore } from '../../components/ui/list-search.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableName, TableRow } from '../../components/ui/table.jsx'
import { TabsNav } from '../../components/ui/tabs.jsx'
import { useLoaded } from '../../lib/useLoaded.js'
import { getProjectHref, getReviewHref, getReviewsHref } from '../../routes/projectRoutes.js'
import { dayInText, quoted } from '../projects/projectSteps.js'
import { TakeBackDialog } from './ReviewDecision.jsx'
import { clientOf, designerOf, planVersion, splitReviews, starting } from './reviews.js'

const PAGE = 40, NARROW = '@max-[760px]:hidden'
const LINK = 'text-foreground underline underline-offset-3 wrap-anywhere focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'
const load = signal => workflowRequest('/admin/draft-submissions', { signal })
const day = row => starting(dayInText(row.decided_at))

/** Plans with their project and designer. A narrow page keeps the project and its button; the rest is under the name. */
function PlanTable({ caption, rows, when, plan, action }) {
  return <div className="@container"><Table className="table-fixed">
    <caption className="sr-only">{caption}</caption>
    <TableHeader><TableRow><TableHead className="w-[23%] @max-[760px]:w-auto">Project</TableHead><TableHead className={NARROW}>Plan</TableHead><TableHead className={`w-[18%] ${NARROW}`}>Designer</TableHead><TableHead className={`w-[13%] ${NARROW}`}>{when}</TableHead><TableHead className="w-43 @max-[430px]:w-28"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
    <TableBody>{rows.map((row, index) => <TableRow key={row.review_id}>
      <TableName><a href={getProjectHref(row.project_id)} className={LINK}>{row.project_name}</a>
        <span className="mt-0.5 hidden text-[15px] font-normal text-muted-foreground @max-[760px]:block">{plan(row)}<span className="block">{designerOf(row)}, {dayInText(row.decided_at)}</span></span></TableName>
      <TableCell className={`wrap-anywhere ${NARROW}`}>{plan(row)}</TableCell><TableCell className={`wrap-anywhere ${NARROW}`}>{designerOf(row)}</TableCell><TableCell className={NARROW}>{day(row)}</TableCell>
      <TableCell className="text-right">{action(row, index)}</TableCell>
    </TableRow>)}</TableBody>
  </Table></div>
}

const Muted = ({ children }) => <span className="block text-[15px] text-muted-foreground">{children}</span>

/** The plans that designers sent, and the ones the clients can see. `tab` comes from the address. */
export function ReviewsPage({ tab = 'waiting' }) {
  const { data, state, retry, reload } = useLoaded(load)
  const [taking, setTaking] = useState(null), [note, setNote] = useState(null), [limit, setLimit] = useState(PAGE)
  if (state !== 'ready') return <section aria-label="Reviews"><PageHeading title="Reviews"/>{state === 'loading' ? <Loading label="Loading the plans…" rows={5}/>
    : <Empty role="alert"><EmptyTitle>The plans did not load</EmptyTitle><EmptyDescription>VED could not get the plans that wait for you.</EmptyDescription><Button variant="outline" onClick={retry}>Try again</Button></Empty>}</section>
  const { waiting, approved } = splitReviews(data)
  const items = [['waiting', 'Waiting for you', waiting], ['approved', 'Approved', approved]].map(([id, label, rows]) => ({ id, label, href: getReviewsHref(id), count: <span className="text-[15px] font-normal text-muted-foreground tabular-nums">{rows.length}</span> }))
  async function taken(row) {
    await reload()
    setNote(`${row.project_name} is back with ${designerOf(row)}. ${starting(clientOf(row))} can no longer see it.`)
  }
  return <section aria-label="Reviews">
    <PageHeading title="Reviews"/>
    <TabsNav label="Reviews" current={tab} items={items} className="mb-5"/>
    <div key={tab} className="animate-in duration-200 fade-in-0">
      {tab === 'approved' ? <>
        <div id="review-note" tabIndex={-1} className="outline-none not-empty:mb-5">{note && <Alert variant="success">{note}</Alert>}</div>
        {!approved.length ? <Empty><EmptyTitle>No approved plans</EmptyTitle><EmptyDescription className="mb-0">A plan stays here after you send it to the client.</EmptyDescription></Empty>
          : <><PlanTable caption="Approved plans" when="Approved" rows={approved.slice(0, limit)}
            plan={row => <><a href={getReviewHref(row.review_id)} className={LINK}>{planVersion(row)}</a>{row.latest_revision_number > row.revision_number && <Muted>{starting(designerOf(row))} is working on version {row.latest_revision_number}</Muted>}</>}
            action={row => <Button id={`take-${row.review_id}`} variant="ghost" className="px-1.5 underline underline-offset-3" aria-label={`Take back the plan for ${row.project_name}`} onClick={() => { setNote(null); setTaking(row) }}>Take back</Button>}/>
          <ShowMore left={approved.length - limit} step={PAGE} onMore={() => setLimit(limit + PAGE)}/></>}
      </> : !waiting.length ? <Empty><EmptyTitle>No plan is waiting for you</EmptyTitle><EmptyDescription className="mb-0">Plans show up here when a designer sends them for review.</EmptyDescription></Empty>
        : <PlanTable caption="Plans waiting for you" when="Sent" rows={waiting} plan={row => <>{planVersion(row)}{row.note && <Muted>{quoted(row.note)}</Muted>}</>}
          action={(row, index) => <Button asChild variant={index ? 'outline' : 'default'} className="@max-[430px]:px-3"><a href={getReviewHref(row.review_id)} aria-label={`Review the plan for ${row.project_name}`}><span>Review<span className="@max-[430px]:hidden"> the plan</span></span></a></Button>}/>}
    </div>
    {taking && <TakeBackDialog row={taking} returnTo={[`take-${taking.review_id}`, 'review-note']} onTaken={taken} onClose={() => setTaking(null)}/>}
  </section>
}
