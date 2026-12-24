import { useState } from 'react'
import { Button } from '../../components/ui/button.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { NextStepCard } from './ProjectProgress.jsx'

const SHOWN = 7

/** Everything that waits for you: the first task as the dark card, the others in a list. */
export function TaskList({ tasks }) {
  const [all, setAll] = useState(false)
  if (!tasks.length) return <Empty><EmptyTitle>Nothing needs you now</EmptyTitle><EmptyDescription className="mb-0">New tasks appear here.</EmptyDescription></Empty>
  const [first, ...others] = tasks, shown = all ? others : others.slice(0, SHOWN), more = others.length - shown.length
  function showAll() {
    setAll(true)
    // The button is gone now, so the keyboard goes on at the first new task.
    requestAnimationFrame(() => document.getElementById(`task-${others[SHOWN].id}`)?.focus())
  }
  // The card's button often opens a plan, so the project's name opens the project.
  const name = first.name && (first.projectHref && first.projectHref !== first.href ? <a href={first.projectHref} className="text-inherit underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-current">{first.name}</a> : first.name)
  return <>
    <NextStepCard next={{ kind: 'next', lead: others.length ? 'Start with this one' : 'Do this next', title: <>{first.title} {name}</>, text: first.text }}>
      <Button asChild className="min-h-12.5 px-6 phone:w-full"><a href={first.href}>{first.label}</a></Button>
    </NextStepCard>
    {others.length > 0 && <ul aria-label="More tasks" className="m-0 mt-3.5 list-none p-0">{shown.map(task => <li key={task.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border py-4">
      <div className="min-w-0 flex-[1_1_340px] wrap-anywhere"><p id={`about-${task.id}`} className="m-0 text-[17px] font-semibold">{task.title} {task.name}</p><p className="m-0 text-muted-foreground">{task.text}</p></div>
      <Button asChild variant="outline" className="min-w-45"><a id={`task-${task.id}`} href={task.href} aria-describedby={`about-${task.id}`}>{task.label}</a></Button>
    </li>)}</ul>}
    {more > 0 && <Button variant="ghost" className="mt-2 px-1.5 underline underline-offset-3" onClick={showAll}>Show {more} more</Button>}
  </>
}
