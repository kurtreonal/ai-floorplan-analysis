import { Component, Suspense, lazy, useEffect, useRef, useState } from 'react'
import picture from '../../assets/house-night.webp'
import { Button } from '../../components/ui/button.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { cn } from '../../lib/utils.js'
import { roomName } from './house.js'

const HouseCanvas = lazy(() => import('./HouseCanvas.jsx'))

/** False without a graphics card for WebGL 2, or when the visitor asked to save data. */
function canShow3D() {
  if (!window.WebGL2RenderingContext || navigator.connection?.saveData) return false
  const context = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })
  context?.getExtension?.('WEBGL_lose_context')?.loseContext()
  return Boolean(context)
}

// If the 3D view cannot load or start, the picture stays.
class Guard extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onFail() }
  render() { return this.state.failed ? null : this.props.children }
}

/** A picture of the sample house, for the first moment and for browsers without 3D. */
export function HousePicture({ className, alt = '' }) {
  return <img src={picture} alt={alt} width="1400" height="1000" className={cn('size-full object-contain', className)}/>
}

/**
 * The sample house in 3D. Drag it to turn it. Every light is also a button.
 * start: 'dark' (its lights and wiring come on), 'plan' (it rises from the flat plan) or 'done'.
 * idle: wait until the page has finished loading. onFocus: lets a device be seen up close.
 */
export function House3D({ label, devices, lit, onLight, start = 'done', angle = 2.35, focus = null, onFocus, onReady, idle = false, className }) {
  const [able, setAble] = useState(() => idle || canShow3D()), [begun, setBegun] = useState(!idle), [ready, setReady] = useState(false), [spin, setSpin] = useState(null)
  const pins = useRef(new Map())
  useEffect(() => { if (!able) onReady?.() }, [able]) // eslint-disable-line react-hooks/exhaustive-deps -- said once
  useEffect(() => {
    if (begun) return undefined
    const begin = () => { setAble(canShow3D()); setBegun(true) }
    if (!window.requestIdleCallback) { const timer = setTimeout(begin, 500); return () => clearTimeout(timer) }
    const wait = window.requestIdleCallback(begin, { timeout: 2000 })
    return () => window.cancelIdleCallback(wait)
  }, [begun])
  const shown = able && ready
  const turn = (way) => setSpin((last) => ({ way, count: (last?.count ?? 0) + 1 }))
  return <div className={cn('group/house on-ink relative overflow-hidden bg-secondary text-secondary-foreground', className)}>
    {(start !== 'plan' || !able) && <HousePicture alt={label} className={cn('absolute inset-0 transition-opacity duration-700', shown && 'opacity-0')}/>}
    {able && begun && <div className={cn('absolute inset-0 cursor-grab transition-opacity duration-700 active:cursor-grabbing', !shown && 'opacity-0')}>
      <Guard onFail={() => setAble(false)}><Suspense fallback={null}>
        <HouseCanvas devices={devices} lit={lit} start={start} angle={angle} focus={focus} spin={spin} pins={pins} onPick={onFocus} onReady={() => { setReady(true); onReady?.() }}/>
      </Suspense></Guard>
    </div>}
    {able && <div className={cn(!shown && 'invisible')}>
      <div className={cn('pointer-events-none absolute inset-0', focus && 'invisible')}>{devices.filter((device) => device.kind === 'light').map(({ room }) => <button key={room} type="button"
        ref={(button) => { if (button) pins.current.set(room, button); else pins.current.delete(room) }}
        aria-pressed={lit.has(room)} aria-label={`Light in the ${roomName(room)}`} onClick={() => onLight(room)}
        className="pointer-events-auto absolute top-0 left-0 grid size-11 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 after:size-7 after:rounded-full after:border-[1.5px] after:border-current after:opacity-45 after:transition-[opacity,scale] after:duration-150 hover:after:scale-125 hover:after:opacity-100 focus-visible:outline-3 focus-visible:outline-current"/>)}</div>
      <div className="absolute right-3 bottom-3 flex gap-1.5">
        {focus ? <Button variant="outline" className={ON_NIGHT} onClick={() => onFocus(null)}>Whole house</Button>
          : [[1, 'rotate-left', 'Turn the house left'], [-1, 'rotate-right', 'Turn the house right']].map(([way, icon, name]) => <Button key={icon} variant="outline" size="icon" className={ON_NIGHT} aria-label={name} onClick={() => turn(way)}><Icon name={icon} className="size-5.5"/></Button>)}
      </div>
    </div>}
    {!able && !idle && <p className="absolute inset-x-0 bottom-0 m-0 bg-secondary/85 px-4 py-2.5 text-[15px]">This browser cannot show the 3D view, so this is a picture of the sample house.</p>}
  </div>
}
const ON_NIGHT = 'border-secondary-foreground/35 bg-secondary/75 text-secondary-foreground hover:bg-secondary-foreground hover:text-secondary'
