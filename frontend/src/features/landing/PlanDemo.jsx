import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/button.jsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs.jsx'
import { cn } from '../../lib/utils.js'
import { House3D } from './House3D.jsx'
import { DevicePhoto, DeviceButton, SamplePlan, SymbolIcon } from './SampleArt.jsx'
import { PLAN, planPoint, roomName } from './house.js'
import { NAMES, STEPS, withArticle } from './samplePlan.js'

const NEXT = { plan: 'Find the devices', devices: 'Check the devices', check: 'Draw the wiring', wiring: 'See it in 3D' }
const COUNTS = [['outlet', 'Outlets'], ['switch', 'Switches'], ['light', 'Lights'], ['panel', 'Panel']]

function words(step, { devices, unsure }) {
  const left = unsure.length
  return {
    plan: ['A plain floor plan', 'You send it as a PDF, JPG or PNG. VED keeps your original file as it is.'],
    devices: [`${devices.length} devices found`, left ? `The software marks what it recognizes. It is unsure about the ${left} in orange.` : 'Every device is confirmed.'],
    check: [left ? `${left} ${left === 1 ? 'device needs' : 'devices need'} an answer` : 'All devices are checked', left ? 'In a real project the designer does this part.' : 'Next, the wiring. You can still change or undo an answer.'],
    wiring: ['Wiring along the ceiling and walls', 'Wires follow the ceiling, then drop down the wall to each outlet and switch. The length includes every drop.'],
    view3d: ['The same plan in 3D', 'Your corrections are here too. Drag the house to turn it, select a light to switch it, or look at a device up close. The furniture is only for show.'],
  }[step]
}

/** The sample plan: five steps, from a plain drawing to the wired house in 3D. */
export function PlanDemo({ state, sample, onChange, lit, onLight }) {
  const { step } = state, [focus, setFocus] = useState(null)
  const act = (action) => { setFocus(null); onChange(action) }
  return <Tabs value={step} onValueChange={(next) => act({ type: 'step', step: next })}>
    <TabsList variant="pill" aria-label="Steps of the sample plan" className="mb-2">
      {STEPS.map(([id, name]) => <TabsTrigger key={id} variant="pill" value={id}>{name}</TabsTrigger>)}
    </TabsList>
    <TabsContent value={step} className="animate-none">
      <div className="grid overflow-hidden rounded-lg border border-input bg-background min-[900px]:grid-cols-[minmax(0,1fr)_340px]">
        <div className={cn('transition-colors duration-500', step === 'view3d' ? 'bg-secondary' : 'px-2.5 pt-3.5 pb-5')}><Stage step={step} sample={sample} onChange={act} lit={lit} onLight={onLight} focus={focus} onFocus={setFocus}/></div>
        <Panel state={state} sample={sample} onChange={act} focus={focus} onFocus={setFocus}/>
      </div>
    </TabsContent>
  </Tabs>
}

// On a phone the check step moves in on the device that needs an answer.
const NEAR = { size: 2.15, center: 23.3, most: 53.5 }
const nearTo = (value, total) => -Math.min(NEAR.most, Math.max(0, (value / total) * 100 - NEAR.center))

/** The flat plan and the house share one box. Going to 3D, the plan becomes the floor and the walls rise from it. */
function Stage({ step, sample, onChange, lit, onLight, focus, onFocus }) {
  const solid = step === 'view3d', near = step === 'check', [risen, setRisen] = useState(false)
  const [x, y] = planPoint(sample.picked.x, sample.picked.y), covered = solid && risen
  if (!solid && risen) setRisen(false)
  return <div className="relative aspect-[832/620] overflow-hidden">
    {solid && <House3D start="plan" angle={0.75} label="The sample house in 3D" devices={sample.devices} lit={lit} onLight={onLight} focus={focus} onFocus={onFocus} onReady={() => setRisen(true)} className="absolute inset-0"/>}
    <div data-testid="flat-plan" inert={solid} style={{ '--near': `translate(${nearTo(x, PLAN.width).toFixed(2)}%, ${nearTo(y, PLAN.height).toFixed(2)}%)` }}
      className={cn('@container absolute top-0 left-0 aspect-[832/620] w-full bg-background', covered ? 'opacity-0 transition-opacity duration-500' : 'transition-none', near && 'max-[900px]:w-[215%] max-[900px]:transform-(--near)')}>
      <SamplePlan label="Sample floor plan, 11 by 8 meters" labels={near ? 'full' : 'auto'} wired={step === 'wiring' || solid ? sample.devices : []}/>
      {step !== 'plan' && sample.devices.map((device, index) => <DeviceButton key={device.id} device={device} near={near} delay={index * 22}
        asks={sample.unsure.some(({ id }) => id === device.id)} picked={near && device.id === sample.picked.id} onPick={() => onChange({ type: 'pick', id: device.id })}/>)}
    </div>
  </div>
}

/** One device of each kind to look at up close in the 3D view. */
function LookCloser({ devices, focus, onFocus }) {
  return <div role="group" aria-label="Look at a device up close" className="grid grid-cols-2 gap-2">{COUNTS.map(([kind]) => {
    const device = devices.find((one) => one.kind === kind && one.room === 'living') ?? devices.find((one) => one.kind === kind)
    if (!device) return null
    const on = devices.find(({ id }) => id === focus)?.kind === kind
    return <button key={kind} type="button" aria-pressed={on} onClick={() => onFocus(on ? null : device.id)}
      className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-input bg-background px-2 pt-2.5 pb-2 font-medium transition-colors duration-150 hover:bg-accent focus-visible:outline-3 focus-visible:outline-ring aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary">
      <DevicePhoto kind={kind} className="h-20"/>{NAMES[kind]}
    </button>
  })}</div>
}

function Panel({ state, sample, onChange, focus, onFocus }) {
  const { step } = state, { counts, meters, said } = sample
  const [title, text] = words(step, sample)
  const heading = useRef(null), acted = useRef(false)
  const act = (action) => { acted.current = true; onChange(action) }
  // A pressed button can disappear with its question. Keep the keyboard in this panel.
  useEffect(() => {
    if (acted.current && document.activeElement === document.body) heading.current.focus({ preventScroll: true })
    acted.current = false
  }, [state])
  return <div className="flex flex-col gap-4.5 border-border bg-muted px-6 py-6.5 max-[900px]:border-t max-[900px]:px-5 min-[900px]:border-l">
    <div key={step} aria-live="polite" className="animate-in duration-200 fade-in-0">
      <h3 ref={heading} tabIndex={-1} className="text-[23px] leading-[1.15] font-semibold outline-none">{title}</h3>
      <p className="mt-2 mb-0">{text}</p>
    </div>
    {step === 'check' && <Question picked={sample.picked} onAnswer={(kind) => act({ type: 'answer', kind })}/>}
    {step === 'check' && said && <p role="status" className="-my-1.5 flex flex-wrap items-center gap-x-3">{said}<Button variant="ghost" className="px-1 underline underline-offset-3" onClick={() => act({ type: 'undo' })}>Undo</Button></p>}
    {step === 'view3d' && <LookCloser devices={sample.devices} focus={focus} onFocus={onFocus}/>}
    {step !== 'plan' && step !== 'view3d' && <dl className="m-0 border-t border-border pt-2.5">
      {COUNTS.map(([kind, name]) => <div key={kind} className="flex items-center gap-2.5 py-1.75">
        <dt className="flex flex-1 items-center gap-2.5"><SymbolIcon kind={kind} className="size-7.5 shrink-0"/>{name}</dt><dd className="m-0 font-semibold tabular-nums">{counts[kind]}</dd>
      </div>)}
      {step !== 'devices' && <div className="mt-1.5 flex gap-2.5 border-t border-border py-2.5"><dt className="flex-1">Wiring length</dt><dd className="m-0 font-semibold tabular-nums">{meters} m</dd></div>}
    </dl>}
    <div className="mt-auto flex flex-col gap-2">
      {NEXT[step] && <Button variant="secondary" onClick={() => act({ type: 'next' })}>{NEXT[step]}</Button>}
      {(step === 'view3d' || state.history.length > 0) && <Button variant="ghost" onClick={() => act({ type: 'restart' })}>Start again</Button>}
    </div>
  </div>
}

/** One device, and the answers a designer can give about it. */
function Question({ picked: { kind, found, room, sure, checked }, onAnswer }) {
  const other = kind === 'outlet' ? 'switch' : 'outlet'
  const note = !kind ? 'It no longer counts.' : !checked ? `The software is ${sure}% sure.` : kind === found ? 'You confirmed this one.' : `You changed this to ${withArticle(kind)}.`
  return <div className="rounded-lg border border-input bg-background p-4">
    <p className="m-0 text-lg leading-snug font-semibold">{kind ? `${NAMES[kind]}, ${roomName(room)}` : `Removed from the ${roomName(room)}`}</p>
    <p className="m-0 text-muted-foreground">{note}</p>
    {kind && kind !== 'panel' && <div className="mt-3.5 flex flex-col gap-2">
      {!checked && <Button variant="secondary" onClick={() => onAnswer(kind)}>Yes, it is {withArticle(kind)}</Button>}
      <div className="flex gap-2 *:flex-1 *:px-2">
        {kind !== 'light' && <Button variant="outline" onClick={() => onAnswer(other)}>It is {withArticle(other)}</Button>}
        <Button variant="outline" onClick={() => onAnswer(null)}>Remove it</Button>
      </div>
    </div>}
  </div>
}
