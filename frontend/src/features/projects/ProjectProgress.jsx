import { cn } from '../../lib/utils.js'

const BAR = { done: 'bg-foreground', now: 'bg-primary', later: 'bg-border' }

/** The five steps of a project. A phone shows the bars and one line about the current step. */
export function ProjectProgress({ steps }) {
  const at = steps.findIndex(step => step.state === 'now')
  return <div>
    <ol aria-label="Project progress" className="m-0 grid list-none grid-cols-5 gap-2 p-0 phone:gap-1.25">{steps.map(({ label, state, note }) => <li key={label} aria-current={state === 'now' ? 'step' : undefined} className="min-w-0">
      <span className={cn('block h-2 rounded-sm transition-colors duration-250', BAR[state])}/>
      <span className={cn('mt-2 block font-semibold phone:sr-only', state === 'later' && 'text-muted-foreground')}>{label}</span>
      <span className="block pr-1.5 text-[15px] leading-snug text-muted-foreground phone:sr-only">{note}</span>
    </li>)}</ol>
    <p aria-hidden="true" className="mt-2 mb-0 hidden phone:block"><strong className="font-semibold">{at < 0 ? 'Finished' : steps[at].label}</strong>{at >= 0 && <>, step {at + 1} of {steps.length}. <span className="text-muted-foreground">{steps[at].note}</span></>}</p>
  </div>
}

/** What to do now (dark, it is your turn) or who VED is waiting for (cream). `children` is its one button. */
export function NextStepCard({ next, children }) {
  const yours = next.kind === 'next'
  return <section aria-label={yours ? 'Next step' : 'Status'} className={cn('flex flex-wrap items-center gap-x-7 gap-y-4 rounded-xl px-6.5 py-6 phone:p-5', yours ? 'on-ink bg-secondary text-secondary-foreground' : 'border border-border bg-muted')}>
    <div className="min-w-0 flex-[1_1_380px] phone:basis-full">
      <p className={cn('m-0', yours ? 'opacity-80' : 'text-muted-foreground')}>{next.lead}</p>
      <h2 className="mt-0.75 mb-0 text-[25px] leading-[1.2] font-semibold wrap-anywhere">{next.title}</h2>
      <p className={cn('mt-1.5 mb-0 leading-normal wrap-anywhere', yours && 'opacity-90')}>{next.text}</p>
    </div>
    {children}
  </section>
}
