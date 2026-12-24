// The sample house as a flat plan and in 3D, with the devices the visitor has left or changed.
// A drawing keeps its own paper and ink colors in every theme, so these are not theme names.
import { memo } from 'react'
import { cn } from '../../lib/utils.js'
import { House, Lamp, WallDevice } from './HouseArt.jsx'
import { HOUSE, HOUSE_VIEW, LIGHTS, PLAN, PLAN_WALLS, ROOMS, devicePoint, houseRun, litRooms, planPoint, planRun, roomName } from './house.js'

const INK = '#151515', PAPER = '#FFFFFF', WIRE = '#C96A00', GRAY = '#5F5B52'
const percent = (value, total) => `${((value / total) * 100).toFixed(2)}%`

/** An electrical symbol on the plan, drawn around 0,0. */
export function PlanSymbol({ kind }) {
  if (kind === 'switch') return <><circle r="12" fill={PAPER}/><text y="8" textAnchor="middle" fontSize="24" fontWeight="700" fill={INK}>S</text></>
  if (kind === 'panel') return <><rect x="-17" y="-9" width="34" height="18" fill={PAPER} stroke={INK} strokeWidth="2"/><path d="M-17 9L17 -9V9Z" fill={INK}/></>
  return <g fill={PAPER} stroke={INK} strokeWidth="2"><circle r="12"/><path d={kind === 'outlet' ? 'M-4 -15V15M4 -15V15' : 'M-8.4 -8.4L8.4 8.4M-8.4 8.4L8.4 -8.4'}/></g>
}

export function SymbolIcon({ kind, className }) {
  return <svg viewBox="-20 -20 40 40" aria-hidden="true" className={className}><PlanSymbol kind={kind}/></svg>
}

const Walls = memo(function Walls() {
  return PLAN_WALLS.map(({ kind, from, to, swing }, index) => <g key={index} fill="none" stroke={INK}>
    <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} strokeWidth={{ wall: HOUSE.wall * PLAN.scale, window: 1.5, door: 2 }[kind]}/>
    {swing && <path d={swing} strokeWidth="1.2"/>}
  </g>)
})

function Dimensions() {
  const [left, top] = planPoint(0, 0), [right, bottom] = planPoint(HOUSE.width, HOUSE.depth)
  const middle = [(left + right) / 2, (top + bottom) / 2]
  return <g fontSize="15" textAnchor="middle">
    <path d={`M${left} 26H${right}M${left} 18V40M${right} 18V40M26 ${top}V${bottom}M18 ${top}H40M18 ${bottom}H40`} stroke={GRAY} strokeWidth="1.2"/>
    <rect x={middle[0] - 26} y="14" width="52" height="24" fill={PAPER}/><text x={middle[0]} y="31" fill={GRAY}>{HOUSE.width} m</text>
    <rect x="10" y={middle[1] - 14} width="34" height="28" fill={PAPER}/><text x="26" y={middle[1] + 5} fill={GRAY}>{HOUSE.depth} m</text>
  </g>
}

function RoomNames({ short = false }) {
  return ROOMS.map(({ id, name, area, label, shortLabel }) => {
    const [x, y] = planPoint(...(short ? shortLabel.slice(1) : label))
    return short
      ? <text key={id} x={x} y={y} textAnchor="middle" fontSize="29" fontWeight="600" fill={INK}>{shortLabel[0]}</text>
      : <g key={id} textAnchor="middle" fill={INK}><text x={x} y={y} fontSize="16" fontWeight="600">{name}</text><text x={x} y={y + 18} fontSize="14" fill={GRAY}>{area.toFixed(1)} m²</text></g>
  })
}

/** The flat plan, with the wiring to `wired` and the symbols of `devices`. Labels: short ones on a phone (auto), full or none. */
export function SamplePlan({ label, wired = [], devices = [], labels = 'auto' }) {
  return <svg viewBox={`0 0 ${PLAN.width} ${PLAN.height}`} role="img" aria-label={label} className="absolute inset-0 size-full">
    <Walls/>
    {labels !== 'none' && <g className={labels === 'auto' ? 'max-[900px]:hidden' : undefined}><Dimensions/><RoomNames/></g>}
    {labels === 'auto' && <g className="min-[900px]:hidden"><RoomNames short/></g>}
    <PlanWires devices={wired.filter((device) => device.kind !== 'panel')}/>
    {devices.map(({ id, kind, x, y }) => <g key={id} transform={`translate(${planPoint(x, y)})`}><PlanSymbol kind={kind}/></g>)}
  </svg>
}

/** Every wire draws itself once, from the panel to its device. */
function PlanWires({ devices }) {
  const runs = devices.map((device) => ({ id: device.id, ...planRun(device) })), longest = Math.max(...runs.map((run) => run.length))
  return <g fill="none" stroke={WIRE} strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
    {runs.map(({ id, path, length }) => <path key={id} d={path} className="draw-line" style={{ '--length': length, animationDuration: `${(0.9 * length) / longest}s` }}/>)}
  </g>
}

/** The same house in 3D. Its lights are buttons. */
export function SampleHouse({ label, devices, lit, onLight }) {
  const wall = devices.filter((device) => device.kind !== 'light')
  return <>
    <svg viewBox={`${HOUSE_VIEW.x} ${HOUSE_VIEW.y} ${HOUSE_VIEW.width} ${HOUSE_VIEW.height}`} role="img" aria-label={label} className="absolute inset-0 size-full">
      <House lit={litRooms(lit, devices)}/>
      <g fill="none" stroke={WIRE} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">{devices.filter((device) => device.kind !== 'panel').map((device) => <path key={device.id} d={houseRun(device).path}/>)}</g>
      {wall.map((device) => <g key={device.id} transform={`translate(${devicePoint(device)})`}><g className="scale-[1.25] max-[900px]:scale-[1.9]"><WallDevice kind={device.kind}/></g></g>)}
    </svg>
    <LampButtons view={HOUSE_VIEW} lights={devices.filter((device) => device.kind === 'light')} lit={lit} onLight={onLight}/>
  </>
}

export function LampButtons({ view, lights = LIGHTS, lit, onLight }) {
  return lights.map((light) => {
    const [x, y] = devicePoint(light), on = lit.has(light.room)
    return <button key={light.id} type="button" aria-pressed={on} aria-label={`Light in the ${roomName(light.room)}`} onClick={() => onLight(light.room)}
      style={{ left: percent(x - view.x, view.width), top: percent(y - view.y, view.height) }}
      className="group/lamp absolute grid size-11 -translate-1/2 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 focus-visible:outline-3 focus-visible:outline-ring">
      <svg viewBox="-20 -14 40 28" aria-hidden="true" className="w-[max(5.1cqw,22px)] transition-transform duration-150 group-hover/lamp:scale-112"><Lamp on={on}/></svg>
    </button>
  })
}

/** A device on the plan that can be picked. The ones to check are orange. */
export function DeviceButton({ device, asks, picked, near, delay, onPick }) {
  const [x, y] = planPoint(device.x, device.y)
  return <button type="button" aria-label={`Check the ${device.kind} in the ${roomName(device.room)}`} aria-current={picked || undefined} onClick={onPick}
    style={{ left: percent(x, PLAN.width), top: percent(y, PLAN.height), animationDelay: `${delay}ms` }}
    className={cn('absolute grid size-11 -translate-1/2 animate-in cursor-pointer place-items-center rounded-lg border-0 bg-transparent p-0 duration-200 fill-mode-backwards fade-in-0 zoom-in-40 hover:bg-primary/20 focus-visible:outline-3 focus-visible:outline-ring',
      (asks || picked) && 'bg-warning-soft ring-3 ring-inset hover:bg-warning-soft', picked ? 'ring-foreground' : asks && 'ring-primary',
      !asks && !near && 'max-[900px]:pointer-events-none')}>
    <SymbolIcon kind={device.kind} className={near ? 'w-[max(4.8cqw,36px)] min-[900px]:w-[4.8cqw]' : 'w-[max(4.8cqw,19px)] max-[900px]:w-[max(6.4cqw,19px)]'}/>
  </button>
}
