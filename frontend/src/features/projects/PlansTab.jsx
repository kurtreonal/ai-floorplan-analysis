import { useEffect, useRef, useState } from 'react'
import { floorPlanLifecycle } from '../../api/floorPlanLifecycle.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Skeleton } from '../../components/ui/skeleton.jsx'
import { orderFloors, orderNamed } from '../../utils/listOrder.js'
import { CreateProjectFloorForm } from './CreateProjectFloorForm.jsx'
import { FloorPlanUploadForm } from './FloorPlanUploadForm.jsx'
import { ManualFloorPlanForm } from './ManualFloorPlanForm.jsx'
import { planName } from './planDetails.js'
import { PlanDetailsDialog, PlanLayoutDialog, PlanTrashDialog, RenameDialog } from './PlanDialogs.jsx'
import { PlanRow } from './PlanRow.jsx'

const TOOLS = [['upload', 'Upload a plan', 'upload'], ['floor', 'Add a floor', 'layers'], ['blank', 'Start a blank plan', 'edit']]

/** The plans that were moved to the trash. Loaded when it is opened, and again after each `change`. */
function PlanTrash({ projectId, floors, canEdit, onRestore, change }) {
  const [open, setOpen] = useState(false), [found, setFound] = useState(null)
  useEffect(() => {
    if (!open) return undefined
    const controller = new AbortController()
    floorPlanLifecycle(projectId, 'floor-plan-trash', { signal: controller.signal })
      .then(plans => { if (!controller.signal.aborted) setFound({ plans }) }).catch(failure => { if (!controller.signal.aborted) setFound({ error: failure.message }) })
    return () => controller.abort()
  }, [open, projectId, change])
  const plans = found?.plans?.filter(plan => plan.id !== change?.restored)
  return <details className="group" onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open) }}>
    <summary id="plan-trash" className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 font-semibold focus-visible:outline-3 focus-visible:outline-ring">Trash<Icon name="down" className="transition-transform duration-200 group-open:rotate-180"/></summary>
    {!found ? <p role="status" className="m-0 text-muted-foreground">Loading…</p> : found.error ? <p role="alert" className="m-0 text-destructive">{found.error}</p> : !plans.length ? <p className="m-0 text-muted-foreground">The trash is empty.</p>
      : <ul className="m-0 list-none p-0">{plans.map(plan => <li key={plan.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border py-2.5"><span className="min-w-0 flex-[1_1_240px] wrap-anywhere"><span className="font-semibold">{plan.original_filename}</span><span className="block text-[15px] text-muted-foreground">{floors.find(floor => floor.id === plan.project_floor_id)?.name}</span></span>{canEdit && <Button id={`plan-restore-${plan.id}`} variant="outline" onClick={() => onRestore(plan)}>Put it back</Button>}</li>)}</ul>}
  </details>
}

export function PlansTab({ project, planData, role, initialTool, onOpened, onChanged }) {
  const { floors, plans, state, error, reload, retry, addPlan, removePlan, addFloor } = planData
  const canEdit = role === 'DESIGNER'
  const [tool, setTool] = useState(canEdit ? initialTool || null : null), [chosen, setChosen] = useState(null)
  const [adding, setAdding] = useState(false), [notice, setNotice] = useState(null)
  const [act, setAct] = useState(null) // { what: rename | layout | details | trash | restore, plan | floor }
  const [change, setChange] = useState(null)
  const box = useRef(null), used = useRef(null)
  const ordered = orderFloors(floors)
  const floorId = floors.some(floor => String(floor.id) === String(chosen)) ? chosen : ordered[0]?.id
  const tools = TOOLS.filter(([id]) => id === 'floor' || (floors.length > 0 && (id === 'upload' || (project.blueprint_availability === 'unavailable' && project.intake_status === 'assigned'))))
  // A plan needs a floor, so the floor comes first. The form stays until every new floor is in.
  const shown = adding || (!floors.length && tool) ? 'floor' : tools.some(([id]) => id === tool) ? tool : null
  // The next step card asks for a form once; coming back to this tab later starts without it.
  useEffect(() => { if (initialTool) onOpened() }, [initialTool, onOpened])
  // Opening a form moves the keyboard into it.
  useEffect(() => { if (shown && state === 'ready') box.current?.querySelector('select,input')?.focus({ preventScroll: true }) }, [shown, state])
  // When it closes, done or not, the keyboard goes back to the button that opened it.
  useEffect(() => { if (!shown && used.current) document.getElementById(`plan-tool-${used.current}`)?.focus(); used.current = shown }, [shown])
  const changed = () => { reload(); onChanged() }
  function close() { setTool(null); setAdding(false) }
  const form = { projectId: project.id, floors: ordered, floorId, onFloorChange: setChosen, allowedLayouts: project.allowed_layout_types, onClose: close }

  if (state === 'loading') return <div role="status" className="flex flex-col gap-4"><span className="sr-only">Loading the floor plans…</span><Skeleton className="h-7 w-48"/><Skeleton className="h-14"/><Skeleton className="h-14"/></div>
  if (state === 'error') return <div className="flex flex-col items-start gap-3"><p role="alert" className="m-0">{error}</p><Button variant="outline" onClick={retry}>Try again</Button></div>
  return <div className="flex flex-col gap-7">
    {notice && <Alert variant="warning">{notice}</Alert>}
    {!floors.length && !shown && <Empty><EmptyTitle>No floors yet</EmptyTitle><EmptyDescription className="mb-0">{canEdit ? 'Add the first floor, then its plan.' : 'The designer adds the floors and their plans here.'}</EmptyDescription></Empty>}
    {ordered.map(floor => {
      const own = orderNamed(plans.filter(plan => String(plan.project_floor_id) === String(floor.id)), planName)
      return <section key={floor.id} aria-labelledby={`floor-${floor.id}`}>
        <div className="flex flex-wrap items-baseline gap-x-3 border-b border-border pb-2"><h2 id={`floor-${floor.id}`} className="m-0 text-[22px] leading-tight font-semibold tracking-[-.01em] wrap-anywhere">{floor.name}</h2>
          {canEdit && <Button id={`floor-rename-${floor.id}`} variant="ghost" size="sm" className="min-h-9 px-1.5 text-base underline underline-offset-3" aria-label={`Rename ${floor.name}`} onClick={() => setAct({ what: 'rename', floor })}>Rename</Button>}</div>
        {own.length ? <ul className="m-0 list-none p-0">{own.map(plan => <PlanRow key={plan.id} project={project} plan={plan} canEdit={canEdit} onChanged={changed} onAct={what => setAct({ what, plan })}/>)}</ul>
          : <p className="mt-3 mb-0 text-muted-foreground">No plan on this floor yet.</p>}
      </section>
    })}
    {canEdit && (shown ? <section ref={box} aria-label={TOOLS.find(([id]) => id === shown)[1]} className="max-w-[640px] animate-in rounded-xl border border-border p-6 duration-200 fade-in-0 slide-in-from-top-1.5 phone:p-4.5">
      <h2 className="mt-0 mb-4 text-[22px] leading-tight font-semibold tracking-[-.01em]">{TOOLS.find(([id]) => id === shown)[1]}</h2>
      {shown === 'upload' && <FloorPlanUploadForm {...form} onUnavailable={retry} onUploaded={(plan, notStarted) => { addPlan(plan); setNotice(notStarted ? 'The plan is saved, but the software could not start to read it. Use “Find the devices” beside it. Do not upload it again.' : null); setTool(null); onChanged() }}/>}
      {shown === 'floor' && <CreateProjectFloorForm projectId={project.id} existingCount={floors.length} onStart={() => setAdding(true)} onCreated={floor => { addFloor(floor); setChosen(floor.id) }} onDone={() => { setAdding(false); setTool(tool === 'floor' ? null : tool) }} onClose={close}/>}
      {shown === 'blank' && <ManualFloorPlanForm {...form}/>}
    </section> : <div className="flex flex-wrap gap-2.5">{tools.map(([id, label, icon]) => <Button key={id} id={`plan-tool-${id}`} variant="outline" onClick={() => { setNotice(null); setTool(id) }}><Icon name={icon}/>{label}</Button>)}</div>)}
    <PlanTrash projectId={project.id} floors={floors} canEdit={canEdit} change={change} onRestore={plan => setAct({ what: 'restore', plan })}/>
    {act?.what === 'rename' && <RenameDialog projectId={project.id} floor={act.floor} plan={act.plan} returnTo={act.floor ? `floor-rename-${act.floor.id}` : `plan-menu-${act.plan.id}`} onSaved={changed} onClose={() => setAct(null)}/>}
    {act?.what === 'layout' && <PlanLayoutDialog project={project} plan={act.plan} canEdit={canEdit} returnTo={`plan-menu-${act.plan.id}`} onSaved={changed} onClose={() => setAct(null)}/>}
    {act?.what === 'details' && <PlanDetailsDialog plan={act.plan} floorName={floors.find(floor => floor.id === act.plan.project_floor_id)?.name} returnTo={`plan-menu-${act.plan.id}`} onClose={() => setAct(null)}/>}
    {['trash', 'restore'].includes(act?.what) && <PlanTrashDialog projectId={project.id} plan={act.plan} restore={act.what === 'restore'} returnTo={[`plan-${act.what === 'restore' ? 'restore' : 'menu'}-${act.plan.id}`, 'plan-trash']} onDone={planId => { const restored = act.what === 'restore'; if (restored) reload(); else removePlan(planId); setChange({ restored: restored ? planId : null }); onChanged() }} onClose={() => setAct(null)}/>}
  </div>
}
