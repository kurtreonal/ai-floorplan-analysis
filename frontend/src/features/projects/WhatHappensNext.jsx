import { cn } from '../../lib/utils.js'
import { PartHeading } from './PartHeading.jsx'

const STEPS = [
  ['VED checks your request', 'VED tells you if something is missing.'],
  ['A designer draws the plan', 'You see it in 2D and 3D, with its materials and cost.'],
  ['You approve or reject it', 'VED changes a rejected plan and sends it again.'],
  ['You get the final bid', 'It adds labor. The work starts after you approve it.'],
]

/** The way of a request, for someone who sends their first one. */
export function WhatHappensNext({ className }) {
  return <section aria-labelledby="first-steps" className="min-w-0"><PartHeading id="first-steps" title="What happens next"/>
    <ol className={cn('m-0 mt-1.5 grid list-none grid-cols-1 p-0', className)}>{STEPS.map(([title, text], index) => <li key={title} className="flex gap-4.5 border-b border-border py-4">
      <span aria-hidden="true" className="grid size-8.5 shrink-0 place-items-center rounded-full bg-accent font-semibold">{index + 1}</span>
      <div className="min-w-0"><p className="m-0 font-semibold">{title}</p><p className="m-0 leading-normal text-muted-foreground">{text}</p></div></li>)}</ol>
  </section>
}
