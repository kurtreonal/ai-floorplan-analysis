import { Button } from '../../../components/ui/button.jsx'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../../components/ui/dropdown-menu.jsx'
import { Icon } from '../../../components/ui/icon.jsx'
import { cn } from '../../../lib/utils.js'
import { floating, LinkButton, Pill, PillButton, RoundButton } from './pills.jsx'

const round = 'grid size-11 shrink-0 place-items-center rounded-full text-foreground transition-colors duration-150 hover:bg-accent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'

// What became of the changes nobody saved yet. "Save draft" still makes the version others can see.
const KEPT = { saving: 'Auto saving…', kept: 'Auto saved', failed: 'Not auto saved. Trying again…', elsewhere: 'Changed in another window. Reload to see it.' }
function Kept({ status, at }) {
  const wrong = ['failed', 'elsewhere'].includes(status)
  return <span role="status" className={cn('pointer-events-none absolute top-[calc(100%+4px)] right-0 rounded-md bg-[#fafbfc]/90 px-1.5 text-[15px] whitespace-nowrap text-muted-foreground', wrong ? 'font-semibold text-destructive' : '@max-[900px]/ed:sr-only')}>
    {KEPT[status]}{status === 'kept' && at && ` ${at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}</span>
}

/** The less-used things of a plan. `groups` are lists of {label, href} or {label, onSelect}. */
// Focus goes back to the plan's name, unless the choice opened something that took it.
function PlanMenu({ title, groups }) {
  return <DropdownMenu>
    <DropdownMenuTrigger id="plan-menu" className={cn(floating, 'flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-3xl py-0 pr-3.5 pl-4.5 font-medium hover:bg-accent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring @max-[900px]/ed:flex-1 @max-[900px]/ed:justify-between')}>
      <span className="truncate">{title}</span><Icon name="down" className="size-4.5"/>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="w-72.5" onCloseAutoFocus={event => { if (document.activeElement !== document.body) event.preventDefault() }}>
      {groups.map((items, index) => <div key={index} role="group">
        {index > 0 && <DropdownMenuSeparator/>}
        {items.map(({ label, href, onSelect }) => href ? <DropdownMenuItem key={label} asChild><a href={href}>{label}</a></DropdownMenuItem> : <DropdownMenuItem key={label} onSelect={onSelect}>{label}</DropdownMenuItem>)}
      </div>)}
    </DropdownMenuContent>
  </DropdownMenu>
}

/** What waits for the designer, or who the plan waits for. */
function WhatNow({ now, next, onAbout, onNext }) {
  return <section aria-label={now.waiting ? 'Status' : 'What to do now'} tabIndex={-1} id="plan-now"
    className={cn(floating, 'mx-auto flex min-h-11 min-w-0 shrink-0 items-center gap-2 rounded-3xl py-1 pr-1.25 pl-3 @max-[1290px]/ed:order-3 @max-[1290px]/ed:shrink', now.waiting && 'bg-accent')}>
    {now.count > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-[#c94e28] px-1.5 text-[15px] leading-none font-bold text-white">{now.count}</span>}
    <p className={cn('m-0 font-semibold whitespace-nowrap @max-[900px]/ed:whitespace-normal', !now.link && !now.count && 'pr-2')}>{now.text}</p>
    {now.link && <LinkButton onClick={() => onAbout(now.about)}>{now.link}</LinkButton>}
    {now.count > 0 && <Button variant="secondary" size="sm" className="rounded-full text-base" onClick={onNext}>{next ? 'Next' : 'Show'}</Button>}
  </section>
}

export function EditorTopBar({ project, planName, menu, bell, now, next, onAbout, onNext, view, onView, canUndo, canRedo, onUndo, onRedo, canEdit, saved, saving, onSave, canSend, onSend, drawing = false, kept }) {
  return <header className="pointer-events-none absolute inset-x-3.5 top-3.5 z-6 flex items-center gap-x-3 gap-y-2.5 @max-[1290px]/ed:flex-wrap @max-[900px]/ed:inset-x-2 @max-[900px]/ed:top-2 @max-[900px]/ed:gap-x-1.5 @max-[900px]/ed:gap-y-2">
    <h1 className="sr-only">Plan editor, {[project.name, planName].filter(Boolean).join(', ')}</h1>
    <div className="flex min-w-0 items-center gap-2 @max-[900px]/ed:flex-[1_1_calc(100%-90px)] @max-[900px]/ed:gap-1.5">
      <a href={project.href} title="Back to the project" aria-label="Back to the project" className={cn(floating, round)}><Icon name="arrow-left"/></a>
      <PlanMenu title={[project.name, planName].filter(Boolean).join(', ')} groups={menu}/>
      {bell}
    </div>
    <WhatNow now={now} next={next} onAbout={onAbout} onNext={onNext}/>
    <div className="flex shrink-0 items-center gap-2 @max-[1290px]/ed:ml-auto @max-[900px]/ed:contents">
      <Pill label="View of the plan" className="p-0.75 @max-[900px]/ed:order-2 @max-[900px]/ed:mr-auto">
        {[['2d', 'Edit 2D', 'plan'], ['3d', 'View 3D', 'cube']].map(([id, label, icon]) => <PillButton key={id} aria-pressed={view === id} disabled={drawing && view !== id} onClick={() => onView(id)} className="px-3.25 [&_svg]:@max-[900px]/ed:hidden" icon={icon}>{label}</PillButton>)}
      </Pill>
      {canEdit && <>
        <RoundButton icon="undo" label="Undo" disabled={!canUndo} onClick={onUndo} className="@max-[900px]/ed:order-2"/>
        <RoundButton icon="redo" label="Redo" disabled={!canRedo} onClick={onRedo} className="@max-[900px]/ed:order-2"/>
        <div className="relative @max-[900px]/ed:order-2"><Button variant="outline" disabled={saved} aria-disabled={saving} onClick={() => { if (!saving) onSave() }} className={cn(floating, 'rounded-full disabled:text-muted-foreground disabled:opacity-100 @max-[900px]/ed:px-3.25 [&_svg]:@max-[900px]/ed:hidden')}><Icon name="save"/>{saving ? 'Saving…' : saved ? 'Saved' : 'Save draft'}</Button>{!saved && kept && KEPT[kept.status] && <Kept {...kept}/>}</div>
        {canSend && <Button id="plan-send" aria-disabled={saving} onClick={() => { if (!saving) onSend() }} className="pointer-events-auto rounded-full @max-[900px]/ed:order-1 @max-[900px]/ed:px-3.25">Send{' '}<span className="-ml-1 @max-[900px]/ed:sr-only">for review</span></Button>}
      </>}
    </div>
  </header>
}
