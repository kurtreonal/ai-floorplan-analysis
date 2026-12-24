import { cn } from '../../lib/utils.js'
import { STEPS } from './projectSteps.js'

/** The five steps of a project as small bars, with the name of the step it is in. */
export function StageBars({ at, step, className }) {
  return <span className={cn('flex items-center gap-3', className)}><span aria-hidden="true" className="grid flex-none grid-cols-[repeat(5,14px)] gap-0.75">{STEPS.map((label, index) => <span key={label} className={cn('h-1.75 rounded-[3px]', index < at ? 'bg-foreground' : index === at ? 'bg-primary' : 'bg-border')}/>)}</span><span>{step}</span></span>
}
