import { useState } from 'react'
import { originalFloorPlanHref } from '../../api/floorPlans.js'
import { Badge } from '../../components/ui/badge.jsx'
import { Button } from '../../components/ui/button.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../components/ui/dropdown-menu.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Input } from '../../components/ui/input.jsx'
import { sweepClass } from '../../components/ui/sweepClass.js'
import { cn } from '../../lib/utils.js'
import { getDetectionReviewHref } from '../../routes/projectRoutes.js'
import { isBlankPlan, planHref, planName, planStatus } from './planDetails.js'
import { usePlanReading } from './usePlanReading.js'

/** One floor plan: its name (which opens it), its status, and everything else in one menu.
 *  `onAct(what)` opens the page's own dialog: rename, layout, details or trash. */
export function PlanRow({ project, plan, canEdit, onAct, onChanged }) {
  const reading = usePlanReading({ projectId: project.id, planId: plan.id, initialJob: plan.latest_job, onChanged, onNeedsLayout: () => onAct('layout') })
  const [again, setAgain] = useState(false), [page, setPage] = useState('')
  const { state, job, message, active } = reading
  const name = planName(plan), blank = isBlankPlan(plan), href = state === 'completed' ? planHref(project.id, plan, job) : null
  const [label, variant] = planStatus(plan, reading)
  const problem = state === 'failed' ? job?.error_message || 'The software could not read this plan. Try again.' : ['start_error', 'monitor_error', 'unavailable'].includes(state) ? message : null
  const canRead = canEdit && !blank
  const version = plan.submission?.revision_number
  // One button for the whole reading, so that the keyboard stays on it while its words change.
  const button = canRead && state === 'ready' ? ['Find the devices', () => reading.start()]
    : canRead && state === 'starting' ? ['Starting…']
      : canRead && active ? reading.cancelling ? ['Stopping…'] : ['Stop', reading.cancel]
        : canRead && ['failed', 'cancelled', 'start_error'].includes(state) ? ['Try again', () => reading.start()]
          : state === 'monitor_error' ? ['Check again', reading.retry]
            : canRead && state === 'completed' ? ['Re-analyze', () => setAgain(true)] : null
  return <li className="grid grid-cols-[minmax(0,1fr)_200px_170px_44px] items-center gap-x-5 gap-y-1.5 border-b border-border py-3 phone:grid-cols-[minmax(0,1fr)_44px]">
    <div className="min-w-0 wrap-anywhere">
      {href ? <a href={href} className="font-semibold text-foreground underline underline-offset-3">{name}</a> : <span className="font-semibold">{name}</span>}
      {name !== plan.original_filename && !blank && <p className="m-0 text-[15px] text-muted-foreground">{plan.original_filename}</p>}
      {blank && <p className="m-0 text-[15px] text-muted-foreground">Drawn from a blank plan</p>}
    </div>
    <div role="status" className="phone:col-span-2 phone:row-start-2"><Badge variant={variant}>{label}</Badge>
      {active && <span className="mt-1.5 flex items-center gap-2.5"><span className={cn(sweepClass, 'flex rounded-full')}><progress value={job?.progress ?? 0} max="100" aria-label={`Progress for ${name}`} className="h-2 w-30 appearance-none overflow-hidden rounded-full bg-border [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-border [&::-webkit-progress-value]:bg-primary"/></span><span className="text-[15px]">{job?.progress ?? 0}%</span></span>}
      {state === 'completed' && version && <span className="mt-1 block text-[15px] text-muted-foreground">Version {version}</span>}
    </div>
    <div className="phone:col-span-2 phone:row-start-3 phone:empty:hidden">
      {button && <Button id={`plan-read-${plan.id}`} variant="outline" size="sm" className="min-h-11 aria-disabled:cursor-default aria-disabled:opacity-50" aria-disabled={!button[1] || undefined} onClick={button[1]}>{state === 'completed' && <Icon name="redo"/>}{button[0]}</Button>}
    </div>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button id={`plan-menu-${plan.id}`} variant="ghost" size="icon" aria-label={`More for ${name}`} className="phone:col-start-2 phone:row-start-1"><Icon name="more"/></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canEdit && <DropdownMenuItem onSelect={() => onAct('rename')}><Icon name="edit"/>{plan.name || plan.display_name ? 'Rename' : 'Name this plan'}</DropdownMenuItem>}
        <DropdownMenuItem onSelect={() => onAct('layout')}><Icon name="layers"/>What the plan shows</DropdownMenuItem>
        {canRead && !active && !['starting', 'completed'].includes(state) && import.meta.env.DEV && <DropdownMenuItem onSelect={() => setAgain(true)}><Icon name="redo"/>Find the devices on one page</DropdownMenuItem>}
        {state === 'completed' && !blank && <DropdownMenuItem asChild><a href={getDetectionReviewHref(project.id, plan.id, job.job_id)}><Icon name="list"/>List of found devices</a></DropdownMenuItem>}
        <DropdownMenuItem asChild><a href={originalFloorPlanHref(project.id, plan.id)} target="_blank" rel="noopener noreferrer"><Icon name="save"/>{blank ? 'Download the blank sheet' : 'Download the original'}</a></DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onAct('details')}><Icon name="tag"/>File details</DropdownMenuItem>
        {canEdit && <><DropdownMenuSeparator/><DropdownMenuItem variant="destructive" onSelect={() => onAct('trash')}><Icon name="close"/>Move to the trash</DropdownMenuItem></>}
      </DropdownMenuContent>
    </DropdownMenu>
    {problem ? <p role="alert" className="col-span-full m-0 text-[15px] text-destructive">{problem}</p> : message && <p role="status" className="col-span-full m-0 text-[15px] text-muted-foreground">{message}</p>}
    {again && <ConfirmDialog title={state === 'completed' ? 'Re-analyze this plan?' : 'Find the devices on one page'} description="The software reads the original drawing again. It normally keeps what you corrected or added. Check the plan again before you send it." confirm={state === 'completed' ? 'Re-analyze' : 'Find them'} returnTo={`plan-read-${plan.id}`} onClose={() => setAgain(false)} onConfirm={() => { setAgain(false); reading.start(page) }}>
      {import.meta.env.DEV && <FormField label="Page" optional hint="For testing. Leave it empty to read every page.">{props => <Input type="number" min="1" max="50" step="1" value={page} onChange={event => setPage(event.target.value)} {...props}/>}</FormField>}
    </ConfirmDialog>}
  </li>
}
