import { Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PagePart } from '../../components/PagePart.jsx'
import { Button } from '../../components/ui/button.jsx'
import { PageLoading } from '../../components/ui/loading.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { lazyPart } from '../../lib/lazyPart.js'
import { cn } from '../../lib/utils.js'
import { Viewer3DErrorBoundary } from '../viewer-3d/Viewer3DErrorBoundary.jsx'
import { layoutName, planOf } from './clientPlan.js'

const PlanCanvas = lazyPart(() => import('../detection-review/PlanCanvas.jsx'), 'PlanCanvas')
const Solid = lazyPart(() => import('../viewer-3d/PlanView3D.jsx'), 'PlanView3D')
const LAYERS = { source: false, walls: true, openings: true, rooms: false, symbols: true, wirings: true, dimensions: false, names: false }
const BOX = 'max-h-[78dvh] w-full rounded-lg border border-border'
/** The box has the shape of the plan, within reason, in 2D and in 3D. */
const shape = plan => ({ aspectRatio: Math.min(Math.max(plan.shape || 1.25, 1), 1.9) })
// The drawing takes the size of its box; the box scrolls when it is twice as large.

function Drawing({ layout, plan, large, flags }) {
  const box = useRef(null)
  useLayoutEffect(() => {
    const view = box.current // Start in the middle of the larger drawing.
    view.scrollLeft = (view.scrollWidth - view.clientWidth) / 2; view.scrollTop = (view.scrollHeight - view.clientHeight) / 2
  }, [large])
  return <div ref={box} style={shape(plan)} tabIndex={0} role="region" aria-label="Drawing of the plan" className={cn(BOX, 'overflow-auto overscroll-contain bg-white focus-visible:outline-3 focus-visible:outline-ring')}>
    <div className={cn('pointer-events-none', large ? 'size-[200%]' : 'size-full')}><PagePart label="Opening the plan…" className="min-h-full"><PlanCanvas readOnlyPresentation active={false} tool="select" width={layout.width} height={layout.height} draft={plan.draft} layers={LAYERS} presentations={plan.presentations} passages={plan.passages} flags={flags} furnitureScale={layout.sizes?.pixels_per_meter}/></PagePart></div>
  </div>
}

/** What the marks on the drawing are, and how many. With `lines`, one under the other. */
export function DeviceKey({ devices, passages = [], lines = false }) {
  const row = lines ? 'flex items-center gap-3.5 border-b border-border py-1.75 text-base' : 'flex items-center gap-2'
  return <ul aria-label="Marks on the drawing" className={lines ? 'mt-1 mb-0 list-none p-0' : 'm-0 flex list-none flex-wrap gap-x-6 gap-y-2 p-0 text-[15px]'}>{devices.map(({ name, artwork: image, mark, count }) => <li key={name} className={row}>{image ? <img src={image} alt="" className="size-7 rounded-sm bg-white object-contain p-0.5"/> : <span aria-hidden="true" className="grid size-7 place-items-center rounded-sm border border-dashed border-[#af5837] bg-white text-[#af5837]">{mark}</span>}<span>{name}, {count}</span></li>)}
    {[...new Set(passages.map(({ floor }) => floor))].map(floor => <li key={floor} className={row}><span aria-hidden="true" className="grid size-7 place-items-center rounded-sm bg-white"><span className="grid size-4.5 place-items-center rounded-full border-2 border-[#c94e28]"><span className="size-1.75 rounded-full bg-[#c94e28]"/></span></span><span>Wires go on to {floor}</span></li>)}</ul>
}

/** A plan in 2D and 3D: the approved one for a Client, or the one an Admin reviews. `children` stands beside
 *  the title. `flags` puts a number beside some devices, by their id. */
export function ClientPlan({ publication, title = 'The plan', flags, marks = true, problem = 'This saved plan can’t be shown here. Ask VED for a new version.', children }) {
  const { layouts, legend_artwork: artwork, project } = publication
  const [picked, setPicked] = useState(null), [view, setView] = useState('2d'), [large, setLarge] = useState(false)
  const layout = layouts.find(item => item.id === picked) || layouts[0]
  const plan = useMemo(() => layout && planOf(layout, artwork), [layout, artwork])
  const flat = Boolean(plan?.draft) && view === '2d'
  return <section aria-labelledby="plan-title" className="flex min-w-0 flex-col gap-3.5">
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-2.5"><div className="flex flex-wrap items-center gap-x-4 gap-y-1"><h2 id="plan-title" className="m-0 text-[22px] leading-tight font-semibold tracking-[-.01em]">{title}</h2>{children}</div>
      <div className="flex gap-2.5">{flat && plan.scene && <Button variant="outline" aria-pressed={large} onClick={() => setLarge(value => !value)}>{large ? 'Zoom out' : 'Zoom in'}</Button>}
      {plan?.draft && plan.scene && <div role="group" aria-label="View" className="flex overflow-hidden rounded-md border border-input">{[['2d', '2D'], ['3d', '3D']].map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className="min-h-10.5 min-w-14 cursor-pointer border-0 bg-background px-4 font-semibold text-foreground transition-colors duration-150 hover:bg-accent focus-visible:-outline-offset-3 focus-visible:outline-3 focus-visible:outline-ring aria-pressed:on-ink aria-pressed:bg-secondary aria-pressed:text-secondary-foreground">{label}</button>)}</div>}</div></div>
    {layouts.length > 1 && <NativeSelect aria-label="Floor plan" value={layout.id} onChange={event => setPicked(layouts.find(item => String(item.id) === event.target.value).id)} className="max-w-110">{layouts.map(item => <option key={item.id} value={item.id}>{layoutName(item)}</option>)}</NativeSelect>}
    {!plan?.scene ? <p className="m-0">{problem}</p>
      : <Viewer3DErrorBoundary projectId={project.id}><div key={`${layout.id}-${flat}`} className="animate-in duration-200 fade-in-0">
        {flat ? <Drawing layout={layout} plan={plan} large={large} flags={flags}/> : <Suspense fallback={<div style={shape(plan)} className={BOX}><PageLoading label="Building the 3D view…" className="min-h-full"/></div>}><Solid scene={plan.scene} presentations={plan.presentations} name={project.name} estimated={plan.estimated} shape={shape(plan)}/></Suspense>}
      </div></Viewer3DErrorBoundary>}
    {marks && plan?.devices.length > 0 && <DeviceKey devices={plan.devices} passages={plan.passages}/>}
    <p className="m-0 leading-normal text-muted-foreground">{layouts.length === 1 ? `${layoutName(layout)}. ` : ''}The plan and its cost are for planning and estimating. This is not a permit drawing.{flat && plan.draft.furniture?.length > 0 && ' The furniture is only for show and is not in the cost.'}</p>
  </section>
}
