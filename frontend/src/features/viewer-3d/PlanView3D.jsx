import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '../../lib/utils.js'
import { Pill, PillButton } from '../detection-review/editor/pills.jsx'
import { ringClass } from '../detection-review/keyboardRing.js'
import { lookAtDevice } from './deviceView.js'
import { isLamp, lampsFor, LAMPS_OFF, LAMPS_ON, switchLamp } from './lamps.js'
import { forShow, savePicture } from './savePicture.js'
import { StudioCanvas } from './StudioCanvas.jsx'
import { LOW, TURN, turnWithKeys } from './viewKeys.js'

const NONE = []
/** A saved plan in 3D, only to look at: for a Client, and for the Admin who reviews it. It looks like the 3D view of
 *  the editor, and it stays light in the dark theme. On a phone the buttons are under the plan, not on it. */
export function PlanView3D({ scene, presentations, name, estimated = false, shape }) {
  const box = useRef(null), view = useRef(null), renderer = useRef(null)
  const [ready, setReady] = useState(false), [top, setTop] = useState(false), [fullWalls, setFullWalls] = useState(false), [large, setLarge] = useState(false), [failed, setFailed] = useState(false)
  // Only for looking: none of this is saved.
  const [night, setNight] = useState(true), [lights, setLights] = useState(LAMPS_ON), [switched, setSwitched] = useState(null)
  // Sample furniture goes when it makes the view slow. The furniture of the plan itself stays.
  const [furniture, setFurniture] = useState(true), [slow, setSlow] = useState(false), { furniture: samples = NONE, placedFurniture: own = NONE } = scene ?? {}
  const furnished = furniture && !slow && samples.length > 0, placed = furniture && own.length > 0, plan = useMemo(() => furniture || !own.length ? scene : { ...scene, placedFurniture: NONE }, [scene, own, furniture])
  const lamps = (scene?.symbols ?? []).filter(isLamp), lamp = lamps.find(symbol => symbol.id === switched), everyLamp = lights.all && !lights.except.length
  const switchLight = id => { setSwitched(id); setLights(current => switchLamp(current, id)) }
  const handleReady = useCallback(state => setReady(state !== false), [])
  // The camera starts above the plan, like the drawing, and goes down to its usual place.
  useEffect(() => { if (ready) view.current?.overview(.9) }, [ready])
  useEffect(() => {
    const change = () => setLarge(document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])
  async function save() {
    try { await savePicture(renderer.current, `${name}. Planning picture${estimated ? ' with estimated sizes' : ''}. ${forShow(furnished, placed)} Not an approved electrical plan.`, 'VED-plan.png'); setFailed(false) } catch { setFailed(true) }
  }
  return <>
    <div ref={box} data-theme="light" className={cn('relative w-full overflow-hidden rounded-lg border border-border bg-[#e9edf2] text-foreground', large && 'flex flex-col rounded-none border-0')} onKeyDownCapture={event => turnWithKeys(event, view.current)}>
      <div style={large ? undefined : shape} className={cn('relative w-full', large ? 'min-h-0 flex-1' : 'max-h-[78dvh]')}>
        <StudioCanvas fromTop closeUp lookAround={false} label="The plan in 3D" className={`absolute inset-0 touch-none ${ringClass}`} controlsRef={view} onControlsReady={handleReady} onCreated={state => { renderer.current = state }}
          scene={plan} presentations={presentations} signs night={night} lights={lights} onSwitchLight={switchLight} furniture={furnished ? samples : NONE} onSlow={() => setSlow(true)} wallTop={fullWalls ? null : LOW * (scene.unitsPerMeter ?? 1)}/>
      </div>
      <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex flex-wrap gap-2 phone:static phone:px-2.5 phone:pt-2.5">
        <Pill label="Zoom"><PillButton icon="minus" label="Zoom out" onClick={() => view.current?.zoom(1 / 1.3)}/><PillButton icon="plus" label="Zoom in" onClick={() => view.current?.zoom(1.3)}/></Pill>
        <Pill label="What shows"><PillButton label="Full height walls" aria-pressed={fullWalls} onClick={() => setFullWalls(!fullWalls)}>Full height walls</PillButton>
          {samples.length + own.length > 0 && <PillButton label={own.length ? 'Furniture' : 'Sample furniture'} aria-pressed={furnished || placed} onClick={() => { setFurniture(!(furnished || placed)); setSlow(false) }}>Furniture</PillButton>}</Pill>
        <Pill label="Light"><PillButton label="Night" aria-pressed={night} onClick={() => { setNight(!night); setLights(lampsFor(lights, !night)) }}>Night</PillButton>
          {lamps.length > 0 && <PillButton label="All lights" aria-pressed={everyLamp} onClick={() => setLights(everyLamp ? LAMPS_OFF : LAMPS_ON)}>All lights</PillButton>}
          {lamp && <PillButton label="Zoom to the light" onClick={() => lookAtDevice(view.current, scene, lamp)}>Zoom</PillButton>}</Pill>
        <Pill label="Side of the plan"><PillButton icon="rotate-left" label="Turn left" onClick={() => view.current?.turn(-TURN)}/><PillButton icon="rotate-right" label="Turn right" onClick={() => view.current?.turn(TURN)}/>
          <PillButton label="Reset view" onClick={() => { setTop(false); view.current?.overview() }}>Reset view</PillButton><PillButton label="Top view" aria-pressed={top} onClick={() => { setTop(!top); if (top) view.current?.overview(); else view.current?.top() }}>Top view</PillButton></Pill>
      </div>
      <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex justify-end phone:static phone:justify-start phone:px-2.5 phone:pt-2 phone:pb-2.5">
        <Pill label="Picture"><PillButton label="Save as a picture" onClick={save}>Save as a picture</PillButton>
          {document.fullscreenEnabled && <PillButton label={large ? 'Leave full screen' : 'Full screen'} onClick={() => { if (large) document.exitFullscreen(); else box.current.requestFullscreen().catch(() => {}) }}>{large ? 'Leave full screen' : 'Full screen'}</PillButton>}</Pill>
      </div>
    </div>
    {failed && <p role="alert" className="mt-2 mb-0 text-destructive">The picture could not be saved. Try again.</p>}
    <p className="mt-2 mb-0 text-[15px] text-muted-foreground">Drag to turn it, or drag with the right button to move it sideways. Scroll, or pinch with two fingers, to come closer. Click a light to switch it. Click another device to look at it, and click beside it to go back. {forShow(furnished, placed)}{slow && ` The ${own.length ? 'sample ' : ''}furniture was turned off to keep the view smooth.`}{estimated && ' The sizes in this view are estimates.'}</p>
  </>
}
