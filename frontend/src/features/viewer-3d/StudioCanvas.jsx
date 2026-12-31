import { Canvas, events } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { deviceFamily } from '../detection-review/devicePresentation.js'
import { WiringTargetChooser } from '../detection-review/WiringTargetChooser.jsx'
import { RouteLines3D } from '../routing/RouteLines3D.jsx'
import { CanonicalScene } from './CanonicalScene.jsx'
import { DeviceMenu3D } from './DeviceMenu3D.jsx'
import { devicePlacement } from './devicePlacement.js'
import { lookAtDevice } from './deviceView.js'
import { DraftWiring3D } from './DraftWiring3D.jsx'
import { DrawingPlane3D } from './DrawingPlane3D.jsx'
import { CarriedFurniture3D, PlacedFurniture3D } from './PlacedFurniture3D.jsx'
import { PlacePlane3D } from './PlacePlane3D.jsx'
import { routeDeviceConnectors } from './routeDeviceConnectors.js'
import { isLamp, isLit } from './lamps.js'
import { LampButtons, LampMark } from './LampButtons.jsx'
import { selectionGesture } from './selectionGesture.js'
import { studioBounds } from './studioBounds.js'
import { StudioEnvironment } from './StudioEnvironment.jsx'
import { Lamps3D, StudioLight } from './StudioLight.jsx'
import { StudioQuality } from './StudioQuality.jsx'
import { ViewerCameraControls } from './ViewerCameraControls.jsx'
import { WiringTargetMarker3D } from './WiringTargetMarker3D.jsx'
import { keyboardRing } from '../detection-review/keyboardRing.js'

function studioEvents(state) {
  const onTop=hit=>{
    for(let object=hit.object;object;object=object.parent) {
      if(object.userData?.vedHandle)return 2
      if(object.userData?.vedDeviceId)return 1
    }
    return 0
  }
  // Products and the knob that turns furniture are deliberately visible through walls, so their hit order
  // must agree with that presentation. Keep depth order among the devices intact.
  return {...events(state),filter:hits=>hits.map((hit,index)=>({hit,index,top:onTop(hit)}))
    .sort((a,b)=>b.top-a.top || a.index-b.index).map(item=>item.hit)}
}

const EVERYTHING = { architecture: true, devices: true, wiring: true, roof: false }, NOTHING = []
const HOLD = 550 // milliseconds a finger stays on a device before its menu opens
const placed = (symbol, scene) => devicePlacement(symbol, scene, symbol.presentation?.family || deviceFamily(symbol.classification?.name))
const several = event => Boolean(event?.shiftKey || event?.ctrlKey || event?.metaKey)

/** The plan in 3D: the picture, its light, its camera, and what can be picked, dragged or drawn in it.
 *  It has no buttons of its own; `children` lie over it. Without the handlers it only shows the plan.
 *  `signs` is the look of the editor: a sign on each device that is too far away to see. With `wallTop` too, the walls are
 *  solid up to there and make room for the view above it, as on the landing page.
 *  `closeUp` is how a plan is looked at: a click on a device flies to it, a short right click opens its menu,
 *  and a click beside everything or Escape flies back. With `onSwitchLight`, a click on a lamp switches it instead. Only the device in `placing.moves` can be dragged.
 *  `night` shows the plan at night. `lights` says which lamps are on (see lamps.js).
 *  `furniture` is the sample furniture to show. It goes away while something is placed, moved or drawn; `onSlow` hears that it makes the view too slow.
 *  The furniture of the plan itself is in `scene.placedFurniture`. `furnitureTools` is what changing it needs (see PlacedFurniture3D),
 *  and `placing.piece` is the piece of it that is in the hand.
 *  `fromTop` starts above the plan and keeps the camera where it is while the plan is being changed. */
export function StudioCanvas({ className, label = '3D viewer', children, controlsRef, onControlsReady, onAngle, onCreated, fromTop = false, lookAround = true, closeUp = false,
  scene, products = {}, visibility = EVERYTHING, wallMode = 'full', wallTop = null, grid = false, technical = true, signs = false, night = false, lights = null, onSwitchLight, furniture = NOTHING, furnitureTools = null, onSlow, asks = null, route = null,
  routeSegments = NOTHING, inspectUnderground = false, navigationMode = 'select', presentations = {}, drawing = null, placing = null,
  selectedItems = NOTHING, selectedSymbolId = null, selectedWireId = null, selectedWallId = null, selectedFurnitureId = null, onSelectSymbol, onSelectWire, onSelectWall, onSelectRoom, onSelectOpening, onSelectFurniture, onSelectNothing,
  onMoveSymbol, onAskMove, onMoveWirePoint, onFindWireDeviceSnap }) {
  const bounds = useMemo(() => studioBounds(scene), [scene]), [first] = useState(bounds), steady = fromTop ? first : bounds
  const ownControls = useRef(null), controls = controlsRef || ownControls
  const [dragging, setDragging] = useState(false), [lifted, setLifted] = useState(null), [pendingTarget, setPendingTarget] = useState(null)
  const handleDragging = useCallback((active, piece = null) => { setDragging(active); setLifted(active ? piece : null); if (active) setPendingTarget(null) }, [])
  const drawingNow = Boolean(drawing?.enabled || placing), pieces = drawingNow || dragging && !lifted ? NOTHING : furniture, inHand = placing?.piece?.id ?? lifted, picking = navigationMode === 'select' && !drawingNow
  const target = pendingTarget && pendingTarget.scene === scene && pendingTarget.selectionId === selectedWireId && picking && onMoveWirePoint ? pendingTarget : null
  const [gesture] = useState(selectionGesture), section = useRef(null), hold = useRef(null), [menu, setMenu] = useState(null)
  const looks = closeUp && picking, moves = placing?.moves ?? null, mark = useRef(null), [lampAt, setLampAt] = useState(null)
  const lamps = useMemo(() => visibility.devices ? (scene?.symbols ?? NOTHING).filter(isLamp) : NOTHING, [scene, visibility.devices])
  useEffect(() => {
    const cancel = () => gesture.cancel(), escape = event => {
      if (event.key !== 'Escape') return
      cancel()
      if (looks && !event.defaultPrevented && section.current?.contains(document.activeElement)) controls.current?.back?.()
    }
    window.addEventListener('blur', cancel); window.addEventListener('keydown', escape)
    return () => { cancel(); window.removeEventListener('blur', cancel); window.removeEventListener('keydown', escape) }
  }, [gesture, looks, controls])
  useEffect(() => () => clearTimeout(hold.current), [])
  // Close to a device, its wall and floor fill the picture: a click there leaves the device, as a click on nothing does.
  const pick = select => select && picking ? (id, event) => {
    if (!gesture.canSelect(event)) return
    if (looks && !several(event) && controls.current?.back?.()) onSelectNothing?.()
    else select(id, event)
  } : undefined
  function visit(id) {
    const symbol = scene?.symbols.find(item => item.id === id)
    if (!symbol) return
    lookAtDevice(controls.current, scene, symbol)
  }
  function selectSymbol(id, event) {
    if (!gesture.canSelect(event)) return
    onSelectSymbol?.(id, event)
    if (!looks || several(event)) return
    if (onSwitchLight && lamps.some(lamp => lamp.id === id)) onSwitchLight(id)
    else visit(id)
  }
  function openMenu(id, event) {
    const edge = section.current.getBoundingClientRect()
    setMenu({ id, x: event.clientX - edge.left, y: event.clientY - edge.top })
  }
  function press(id, event) {
    clearTimeout(hold.current)
    if (event.pointerType !== 'touch') return
    const { clientX, clientY } = event
    hold.current = setTimeout(() => { if (gesture.held()) { gesture.cancel(); openMenu(id, { clientX, clientY }) } }, HOLD)
  }
  function closeMenu(byKey) { setMenu(null); if (byKey) section.current?.focus({ preventScroll: true }) }
  const unit = scene?.unitsPerMeter ?? 1, atLamp = looks && lampAt && lamps.find(lamp => lamp.id === lampAt)
  const lit = useMemo(() => lamps.filter(({ id }) => isLit(lights, id)).map(symbol => ({ id: symbol.id, position: placed(symbol, scene).position })), [scene, lights, lamps])
  const shape = useMemo(() => ({ scene, wallMode, wallTop }), [scene, wallMode, wallTop])
  const asked = menu && looks && scene?.symbols.find(item => item.id === menu.id)
  const start = fromTop ? [bounds.target[0], bounds.target[1] + bounds.extent * 1.7, bounds.target[2] + .001] : [bounds.target[0] + bounds.extent, bounds.target[1] + bounds.extent * .85, bounds.target[2] + bounds.extent]
  return <section ref={section} className={className} aria-label={label} data-viewer-3d {...keyboardRing} tabIndex={0}
    onPointerDownCapture={event => {
      if (event.target.closest?.('input,textarea,select,button')) return
      event.currentTarget.focus({ preventScroll: true }); gesture.down(event)
    }}
    onPointerMoveCapture={event => gesture.move(event)}
    onPointerUpCapture={event => {
      const edge = event.currentTarget.querySelector('canvas')?.getBoundingClientRect()
      gesture.up(event, !edge || event.clientX >= edge.left && event.clientX <= edge.right && event.clientY >= edge.top && event.clientY <= edge.bottom)
    }}
    onPointerCancelCapture={() => gesture.cancel()} onLostPointerCapture={event => gesture.lost(event)}>
    {children}
    <Canvas events={studioEvents} shadows="percentage" onCreated={state => { state.gl.localClippingEnabled = true; onCreated?.(state) }}
      onPointerMissed={picking && (onSelectNothing || looks) ? event => { if (!gesture.canSelect(event)) return; onSelectNothing?.(); if (looks) controls.current?.back?.() } : undefined}
      camera={{ position: start, fov: 42, near: .01, far: bounds.extent * 30 }}
      fallback={<div className="grid min-h-80 place-content-center rounded-xl border border-border bg-background p-8 text-center" role="status">The plan in 3D, with its walls, devices and wires. The 2D drawing shows the same plan.</div>}
      frameloop="demand" dpr={[1, 1.5]}>
      <StudioQuality onSlow={pieces.length ? onSlow : undefined}/>
      <StudioEnvironment/>
      <StudioLight night={night} bounds={bounds} shape={shape} unit={unit}/>
      <Lamps3D lamps={lit} shape={shape} night={night} unit={unit} floor={bounds.floor}/>
      {scene && <CanonicalScene scene={scene} bounds={bounds} products={products} wallMode={wallMode} wallTop={wallTop} showRoof={visibility.roof} signs={signs} asks={asks} night={night} lights={lights} furniture={pieces} liftedId={inHand}
        showArchitecture={visibility.architecture} showDevices={visibility.devices} showWiring={visibility.wiring} selectedItems={selectedItems} selectedWallId={selectedWallId} selectedSymbolId={selectedSymbolId}
        onSelectSymbol={picking && (onSelectSymbol || looks) ? selectSymbol : undefined} onSelectWall={pick(onSelectWall)} onSelectRoom={pick(onSelectRoom)} onSelectOpening={pick(onSelectOpening)} onMoveSymbol={moves ? onMoveSymbol : undefined} movingId={moves}
        onPressSymbol={looks ? press : undefined} onSymbolMenu={looks ? (id, event) => { if (gesture.canAsk()) openMenu(id, event) } : undefined} onDraggingChange={handleDragging}/>}
      {scene?.placedFurniture?.length > 0 && <PlacedFurniture3D scene={scene} chosenId={selectedFurnitureId} liftedId={placing?.piece?.id} tools={picking ? furnitureTools : null} onSelect={pick(onSelectFurniture)} onDraggingChange={handleDragging}/>}
      <RouteLines3D segments={visibility.wiring ? [...routeSegments, ...routeDeviceConnectors(scene, routeSegments)] : []} inspectUnderground={inspectUnderground}/>
      {scene?.previewOnly && visibility.wiring && <DraftWiring3D scene={scene} technical={technical} route={route} selectedWireIds={selectedItems.filter(item => item.kind === 'wiring').map(item => item.id)} selectedWireId={selectedWireId} onSelectWire={pick(onSelectWire)}
        onMoveWirePoint={picking && selectedItems.length < 2 ? onMoveWirePoint : undefined} onFindWireDeviceSnap={onFindWireDeviceSnap} onDraggingChange={handleDragging}
        onChooseWireTarget={(wireId, index, choices) => setPendingTarget({ scene, selectionId: selectedWireId, wireId, index, choices })}/>}
      {target?.highlighted?.displayPosition && <WiringTargetMarker3D position={target.highlighted.displayPosition}/>}
      {atLamp && <LampMark position={placed(atLamp, scene).position} onPlace={(x, y) => { if (mark.current) mark.current.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)` }}/>}
      {drawing?.enabled && <DrawingPlane3D scene={scene} drawing={drawing} tool={navigationMode}/>}
      {placing && (placing.piece ? <CarriedFurniture3D scene={scene} piece={placing.piece} tools={furnitureTools} grip={placing.grip} onPlace={placing.onPlace} onStop={placing.onStop}/>
        : <PlacePlane3D scene={scene} family={placing.family} moves={moves} onPlace={placing.onPlace}/>)}
      {grid && <gridHelper position={[bounds.target[0], bounds.floor - .02, bounds.target[2]]} args={[bounds.extent * 2, 20, '#b1b9b9', '#dee1de']}/>}
      <ViewerCameraControls ref={controls} onReady={onControlsReady} onAngle={onAngle} target={steady.target} extent={steady.extent} box={fromTop ? bounds : null}
        enabled={!dragging && !target} leftOrbit={!drawingNow || Boolean(moves)} freeFly={!drawingNow} lookAround={lookAround} closeUp={closeUp} unit={unit}/>
    </Canvas>
    {looks && onSwitchLight && lamps.length > 0 && <LampButtons lamps={lamps} rooms={scene.rooms ?? NOTHING} lights={lights} onSwitch={id => { onSelectSymbol?.(id); onSwitchLight(id) }} onLook={setLampAt}/>}
    {atLamp && <div ref={mark} aria-hidden="true" className="pointer-events-none absolute top-0 left-0 size-11 rounded-full border-3 border-primary bg-transparent shadow-[0_0_0_2px_#151515]"/>}
    {asked && <DeviceMenu3D x={menu.x} y={menu.y} name={asked.presentation?.label || asked.classification?.name || 'Device'} onClose={closeMenu} items={[
      { label: 'Look closer', onChoose: () => visit(asked.id) },
      ...(onAskMove ? [{ label: 'Move', onChoose: () => onAskMove(asked.id) }] : []),
      { label: 'Whole plan', onChoose: () => controls.current?.overview?.() },
    ]}/>}
    {target && <WiringTargetChooser choices={target.choices} presentations={presentations}
      onPreview={highlighted => setPendingTarget(current => current ? { ...current, highlighted } : null)} onCancel={() => setPendingTarget(null)}
      onChoose={({ displayPosition, ...snap }) => {
        setPendingTarget(null)
        if (displayPosition) onMoveWirePoint?.(target.wireId, target.index, { x: snap.point.x * scene.sourceScale, y: snap.point.y * scene.sourceScale }, snap)
      }}/>}
  </section>
}
