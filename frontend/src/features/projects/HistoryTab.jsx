import { Button } from '../../components/ui/button.jsx'
import { messageDay } from '../messages/messageDate.js'
import { money } from './projectSteps.js'
import { projectEvents } from './projectWords.js'

export function HistoryTab({ project, workflow, decisions, onRetry }) {
  const events = projectEvents(workflow?.history, decisions, project.client_name || 'The client')
  return <section aria-label="History">
    {(!workflow || !decisions) && <div className="mb-5 flex flex-col items-start gap-3"><p role="alert" className="m-0">A part of the history could not be loaded.</p><Button variant="outline" onClick={onRetry}>Try again</Button></div>}
    {!events.length ? <p className="m-0 text-muted-foreground">Nothing has been recorded for this project yet.</p> : <ol className="m-0 list-none p-0">{events.map(({ id, at, title, person, note, decision }) => <li key={id} className="grid grid-cols-[150px_minmax(0,1fr)] gap-x-5 border-b border-border py-3 first:pt-0 phone:grid-cols-1">
      <time dateTime={at} title={new Date(at).toLocaleString()} className="text-muted-foreground">{messageDay(at)}</time>
      <div className="min-w-0 wrap-anywhere"><p className="m-0 font-semibold">{title}{decision?.amount && decision.currency && `, ${money(decision.amount, decision.currency)}`}</p>
        {person && <p className="m-0 text-[15px] text-muted-foreground">{person}{decision?.agreed_price && ', this is the agreed price'}{decision?.outdated && ', for an earlier version of the plan or its costs'}</p>}
        {note && <p className="mt-1 mb-0 leading-normal whitespace-pre-line">{note}</p>}
        {decision?.terms_body && <details className="mt-1"><summary className="flex min-h-9 w-fit cursor-pointer items-center font-semibold underline underline-offset-3 focus-visible:outline-3 focus-visible:outline-ring">Read the terms</summary><p className="mt-1 mb-0 max-w-[720px] leading-relaxed whitespace-pre-line">{decision.terms_body}</p></details>}</div>
    </li>)}</ol>}
  </section>
}
