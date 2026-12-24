// The sample house, drawn from house.js. A drawing keeps its own paper and ink colors, so these
// are not theme names; only the orange comes from the theme.
import { memo } from 'react'
import { DEVICES, HOUSE_FLOORS, HOUSE_SHADOW, HOUSE_WALLS, LIGHTS, devicePoint, houseRun } from './house.js'

const INK = '#151515', PAPER = '#FFFFFF'
const WALL = { top: '#FFFFFF', left: '#E3DAC6', right: '#C9BEA6' }
const FADE = 'transition-[fill,opacity] duration-200'

const Walls = memo(function Walls() {
  return HOUSE_WALLS.map(({ side, points }, index) => <polygon key={index} points={points} fill={WALL[side]} stroke={WALL[side]} strokeWidth=".7"/>)
})

/** Floors, lamp light and walls. `lit` holds the ids of the rooms with the light on. */
export function House({ lit, shadow = '#EDE8DB' }) {
  return <>
    <polygon points={HOUSE_SHADOW} fill={shadow}/>
    {HOUSE_FLOORS.map(({ id, points }) => <polygon key={id} points={points} fill={lit.has(id) ? '#FFF1CF' : '#DDD3BD'} className={FADE}/>)}
    {HOUSE_FLOORS.map(({ id, pool }) => <ellipse key={id} {...pool} fill="#FFDF94" opacity={lit.has(id) ? 1 : 0} className={FADE}/>)}
    <Walls/>
  </>
}

export function Lamp({ on, ...props }) {
  return <ellipse rx="17" ry="10.5" fill={on ? '#FFD257' : PAPER} stroke={INK} strokeWidth="2.4" className={FADE} {...props}/>
}

/** An outlet, switch or panel on the wall, drawn around 0,0. */
export function WallDevice({ kind }) {
  if (kind === 'panel') return <><rect x="-9" y="-13" width="18" height="26" rx="2" fill={INK}/><path d="M-4 -6H4M-4 0H4" stroke={PAPER} strokeWidth="2"/></>
  if (kind === 'outlet') return <><rect x="-7" y="-7" width="14" height="14" rx="3" fill={PAPER} stroke={INK} strokeWidth="2"/><path d="M-2.4 -2.5V2.5M2.4 -2.5V2.5" stroke={INK} strokeWidth="1.6"/></>
  return <><rect x="-5" y="-8" width="10" height="16" rx="2.5" fill={PAPER} stroke={INK} strokeWidth="2"/><path d="M0 -3V0" stroke={INK} strokeWidth="2"/></>
}

const RUNS = DEVICES.filter((device) => device.kind !== 'panel').map((device) => ({ id: device.id, ...houseRun(device) }))
const LONGEST = Math.max(...RUNS.map((run) => run.length))

/** The house on VED's orange D, with its wiring and devices. `draw` lets the wires draw themselves once. */
export function HousePicture({ lit, draw = false, lamps = true, ...props }) {
  return <svg viewBox="-20 -16 820 660" {...props}>
    <path d="M0 0H300A300 300 0 0 1 300 600H0Z" transform="translate(150 -6) scale(1.06)" className="fill-primary"/>
    <House lit={lit} shadow="#D47800"/>
    <g fill="none" stroke={INK} strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round">
      {RUNS.map(({ id, path, length }) => <path key={id} d={path} className={draw ? 'draw-line' : undefined}
        style={draw ? { '--length': length, animationDuration: `${(0.75 * length) / LONGEST}s`, animationDelay: '.2s' } : undefined}/>)}
    </g>
    {DEVICES.filter((device) => device.kind !== 'light').map((device) => <g key={device.id} transform={`translate(${devicePoint(device).map((n) => n.toFixed(1)).join(' ')})`}><WallDevice kind={device.kind}/></g>)}
    {lamps && LIGHTS.map((light) => { const [cx, cy] = devicePoint(light); return <Lamp key={light.id} on={lit.has(light.room)} cx={cx} cy={cy}/> })}
  </svg>
}
