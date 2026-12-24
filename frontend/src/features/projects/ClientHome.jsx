import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { Skeleton } from '../../components/ui/skeleton.jsx'
import { clearNote, readNote } from '../../lib/leftNote.js'
import { useLoaded } from '../../lib/useLoaded.js'
import { getProjectHref } from '../../routes/projectRoutes.js'
import { timeRange } from './availabilityTimes.js'
import { clientRow } from './clientSteps.js'
import { LoadProblem } from './HomePage.jsx'
import { NextStepCard, ProjectProgress } from './ProjectProgress.jsx'
import { WhatHappensNext } from './WhatHappensNext.jsx'

const H2 = 'm-0 text-[22px] leading-tight font-semibold tracking-[-.01em]'
const LINK = 'font-semibold text-foreground underline underline-offset-3 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'
const loadProjects = signal => workflowRequest('/client/projects', { signal })

function HomeLoading() {
  return <Loading label="Loading your projects…" className="gap-7.5">
    <Skeleton className="h-9 w-60 max-w-full"/><Skeleton className="h-32"/><Skeleton className="h-13"/>
    {[1, 2].map(line => <div key={line} className="flex flex-col gap-4 border-t border-border pt-7"><Skeleton className="h-7 w-2/5"/><Skeleton className="w-3/5"/><Skeleton className="h-13"/></div>)}
  </Loading>
}

function FirstVisit({ name }) {
  return <>
    <PageHeading title={name ? `Welcome, ${name}` : 'Welcome'} className="mb-6"/>
    <NextStepCard next={{ kind: 'next', lead: 'Start here', title: 'Send your first project request', text: 'Tell VED about the place and the work. You can add a floor plan now or later.' }}>
      <Button asChild className="min-h-12.5 px-6 phone:w-full"><a href="#/app/projects/new">Start a request</a></Button>
    </NextStepCard>
    <div className="mt-10"><WhatHappensNext className="wide:grid-cols-2 wide:gap-x-14"/></div>
  </>
}

/** One project below the first one: what happens, its button, and how far it is. */
function ProjectArticle({ row }) {
  return <article aria-label={row.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-5 border-t border-border py-7 phone:grid-cols-1">
    <div className="min-w-0 wrap-anywhere">
      <h3 className={H2}>{row.name}</h3>
      <p className="mt-1.5 mb-0 text-[17px] font-semibold">{row.what}</p>
      {row.facts && <p className="mt-0.5 mb-0 leading-normal text-muted-foreground">{row.facts}</p>}
    </div>
    <Button asChild variant="outline" className="min-w-43 phone:order-last phone:w-full"><a href={row.href} aria-label={`${row.action}: ${row.name}`}>{row.action}</a></Button>
    <div className="col-span-full"><ProjectProgress steps={row.steps}/></div>
  </article>
}

/** The visits that are booked, and where to say when you are free. */
function SiteVisits({ rows: open }) {
  const rows = open.filter(row => row.visit), rest = open.length - rows.length
  return <section aria-labelledby="visits-title" className="border-t border-border pt-7"><h2 id="visits-title" className={H2}>Site visits</h2>
    {rows.length > 0 && <ul className="m-0 mt-2 list-none p-0">{rows.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-border py-3 last:border-b-0">
      <p className="m-0 min-w-0 wrap-anywhere"><span className="font-semibold">{row.name}</span><span className="block text-muted-foreground">{timeRange(row.visit.scheduled_start, row.visit.scheduled_end)}</span></p>
      <a href={getProjectHref(row.id, 'visits')} aria-label={`Your free times for ${row.name}`} className={`${LINK} inline-flex min-h-11 items-center`}>Your free times</a>
    </li>)}</ul>}
    {rest > 0 && <p className="mt-2 mb-0 leading-normal">{rows.length ? 'No visit is booked for your other projects.' : 'No visit is booked.'} You can say when you are free on a project’s Visits tab.</p>}
  </section>
}

/** A Client's projects: what needs an answer first, then what waits for VED. */
export function ClientHome({ user }) {
  const { data, state, retry } = useLoaded(loadProjects)
  const [note] = useState(readNote)
  useEffect(clearNote, [])
  if (state === 'loading') return <HomeLoading/>
  if (state === 'error') return <><PageHeading title="My projects"/><LoadProblem onRetry={retry}/></>
  if (!data.length) return <FirstVisit name={(user?.display_name || '').trim().split(/\s+/)[0]}/>
  const rows = data.map(clientRow), yours = rows.filter(row => row.waiting), theirs = rows.filter(row => !row.waiting), open = rows.filter(row => row.open)
  const [first, ...others] = yours
  const both = yours.length > 0 && theirs.length > 0
  return <div>
    <PageHeading title="My projects" className="mb-6.5"><Button asChild variant="outline"><a href="#/app/projects/new"><Icon name="plus"/>New request</a></Button></PageHeading>
    {note && <Alert variant="success" className="mb-6">{note}</Alert>}
    <div className={both ? 'wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-14' : undefined}>
      {first && <section aria-labelledby="yours-title" className="mb-7 min-w-0"><h2 id="yours-title" className="sr-only">Waiting for you</h2>
        <NextStepCard next={{ kind: 'next', lead: first.name, title: first.what, text: first.facts }}><Button asChild className="min-h-12.5 px-6 phone:w-full"><a href={first.href} aria-label={`${first.action}: ${first.name}`}>{first.action}</a></Button></NextStepCard>
        <div className="mt-6 mb-8"><ProjectProgress steps={first.steps}/></div>
        {others.map(row => <ProjectArticle key={row.id} row={row}/>)}
      </section>}
      {theirs.length > 0 && <section aria-labelledby="theirs-title" className="mb-7 min-w-0"><h2 id="theirs-title" className={`${H2} mb-3.5`}>{theirs.every(row => !row.open) ? 'Finished projects' : 'Waiting for VED'}</h2>{theirs.map(row => <ProjectArticle key={row.id} row={row}/>)}</section>}
    </div>
    {open.length > 0 && <SiteVisits rows={open}/>}
  </div>
}
