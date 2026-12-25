import { Canvas, events } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { WiringTargetChooser } from '../detection-review/WiringTargetChooser.jsx'
import { RouteLines3D } from '../routing/RouteLines3D.jsx'
import { CanonicalScene } from './CanonicalScene.jsx'
import { DraftWiring3D } from './DraftWiring3D.jsx'
import { DrawingPlane3D } from './DrawingPlane3D.jsx'
import { PlacePlane3D } from './PlacePlane3D.jsx'
import { routeDeviceConnectors } from './routeDeviceConnectors.js'
import { selectionGesture } from './selectionGesture.js'
import { studioBounds } from './studioBounds.js'
import { StudioEnvironment } from './StudioEnvironment.jsx'
import { StudioQuality } from './StudioQuality.jsx'
import { ViewerCameraControls } from './ViewerCameraControls.jsx'
import { WiringTargetMarker3D } from './WiringTargetMarker3D.jsx'
import { keyboardRing } from '../detection-review/keyboardRing.js'

function studioEvents(state) {
  const isDevice=hit=>{
    for(let object=hit.object;object;object=object.parent)if(object.userData?.vedDeviceId)return true
    return false
  }
  // Products are deliberately visible through walls, so their hit order must
  // agree with that presentation. Keep depth order among the devices intact.
  return {...events(state),filter:hits=>hits.map((hit,index)=>({hit,index,device:isDevice(hit)}))
    .sort((a,b)=>Number(b.device)-Number(a.device) || a.index-b.index).map(item=>item.hit)}
}

const EVERYTHING = { architecture: true, devices: true, wiring: true, roof: false }, NOTHING = []

/** The plan in 3D: the picture, its light, its camera, and what can be picked, dragged or drawn in it.
 *  It has no buttons of its own; `children` lie over it. Without the handlers it only shows the plan.
 *  `signs` is the look of the editor: pale floors, and a sign on each device that is too far away to see.
 *  `fromTop` starts above the plan and keeps the camera where it is while the plan is being changed. */
export function StudioCanvas({ className, label = '3D viewer', children, controlsRef, onControlsReady, onAngle, onCreated, fromTop = false, lookAround = true,
  scene, products = {}, visibility = EVERYTHING, wallMode = 'full', wallTop = null, grid = false, technical = true, signs = false, lights = false, asks = null, route = null,
  routeSegments = NOTHING, inspectUnderground = false, navigationMode = 'select', presentations = {}, drawing = null, placing = null,
  selectedItems = NOTHING, selectedSymbolId = null, selectedWireId = null, selectedWallId = null, onSelectSymbol, onSelectWire, onSelectWall, onSelectRoom, onSelectNothing,
  onMoveSymbol, onMoveWirePoint, onFindWireDeviceSnap }) {
  const bounds = useMemo(() => studioBounds(scene), [scene]), [first] = useState(bounds), steady = fromTop ? first : bounds
  const ownControls = useRef(null), controls = controlsRef || ownControls
  const [dragging, setDragging] = useState(false), [pendingTarget, setPendingTarget] = useState(null)
  const handleDragging = useCallback(active => { setDragging(active); if (active) setPendingTarget(null) }, [])
  const drawingNow = Boolean(drawing?.enabled || placing), picking = navigationMode === 'select' && !drawingNow
  const target = pendingTarget && pendingTarget.scene === scene && pendingTarget.selectionId === selectedWireId && picking && onMoveWirePoint ? pendingTarget : null
  const [gesture] = useState(selectionGesture)
  useEffect(() => {
    const cancel = () => gesture.cancel(), escape = event => { if (event.key === 'Escape') cancel() }
    window.addEventListener('blur', cancel); window.addEventListener('keydown', escape)
    return () => { cancel(); window.removeEventListener('blur', cancel); window.removeEventListener('keydown', escape) }
  }, [gesture])
  const pick = select => select && picking ? (id, event) => { if (gesture.canSelect(event)) select(id, event) } : undefined
  const start = fromTop ? [bounds.target[0], bounds.target[1] + bounds.extent * 1.7, bounds.target[2] + .001] : [bounds.target[0] + bounds.extent, bounds.target[1] + bounds.extent * .85, bounds.target[2] + bounds.extent]
  return <section className={className} aria-label={label} data-viewer-3d {...keyboardRing} tabIndex={0}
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
    <Canvas events={studioEvents} shadows onCreated={state => { state.gl.localClippingEnabled = true; onCreated?.(state) }}
      onPointerMissed={onSelectNothing && picking ? event => { if (gesture.canSelect(event)) onSelectNothing() } : undefined}
      camera={{ position: start, fov: 42, near: .01, far: bounds.extent * 30 }}
      fallback={<div className="grid min-h-80 place-content-center rounded-xl border border-border bg-background p-8 text-center" role="status">The plan in 3D, with its walls, devices and wires. The 2D drawing shows the same plan.</div>}
      frameloop="demand" dpr={[1, 1.5]}>
      <color attach="background" args={[signs ? '#e9ecf0' : '#e9edef']}/>
      <StudioQuality/>
      <StudioEnvironment/>
      <hemisphereLight intensity={1.1} color="#f6f8ff" groundColor="#777e83" />
      <directionalLight castShadow position={[bounds.target[0]+bounds.extent*.4,bounds.target[1]+bounds.extent*1.5,bounds.target[2]+bounds.extent*.6]}
        target-position={bounds.target} intensity={2.1} color="#fff7eb" shadow-mapSize={[2048,2048]}
        shadow-camera-left={-bounds.extent} shadow-camera-right={bounds.extent} shadow-camera-top={bounds.extent} shadow-camera-bottom={-bounds.extent}
        shadow-camera-far={bounds.extent*5} shadow-normalBias={.015} shadow-bias={-.0001} />
      <directionalLight position={[-10, 8, -5]} intensity={.6} color="#e2eaf5" />
      {scene && <CanonicalScene scene={scene} bounds={bounds} products={products} wallMode={wallMode} wallTop={wallTop} showRoof={visibility.roof} signs={signs} asks={asks} lights={lights}
        showArchitecture={visibility.architecture} showDevices={visibility.devices} showWiring={visibility.wiring} selectedItems={selectedItems} selectedWallId={selectedWallId} selectedSymbolId={selectedSymbolId}
        onSelectSymbol={pick(onSelectSymbol)} onSelectWall={pick(onSelectWall)} onSelectRoom={pick(onSelectRoom)} onMoveSymbol={picking && selectedItems.length < 2 ? onMoveSymbol : undefined} onDraggingChange={handleDragging}/>}
      <RouteLines3D segments={visibility.wiring ? [...routeSegments, ...routeDeviceConnectors(scene, routeSegments)] : []} inspectUnderground={inspectUnderground}/>
      {scene?.previewOnly && visibility.wiring && <DraftWiring3D scene={scene} technical={technical} route={route} lineWidth={signs ? 2.3 : undefined} selectedWireIds={selectedItems.filter(item => item.kind === 'wiring').map(item => item.id)} selectedWireId={selectedWireId} onSelectWire={pick(onSelectWire)}
        onMoveWirePoint={picking && selectedItems.length < 2 ? onMoveWirePoint : undefined} onFindWireDeviceSnap={onFindWireDeviceSnap} onDraggingChange={handleDragging}
        onChooseWireTarget={(wireId, index, choices) => setPendingTarget({ scene, selectionId: selectedWireId, wireId, index, choices })}/>}
      {target?.highlighted?.displayPosition && <WiringTargetMarker3D position={target.highlighted.displayPosition}/>}
      {drawing?.enabled && <DrawingPlane3D scene={scene} drawing={drawing} tool={navigationMode}/>}
      {placing && <PlacePlane3D scene={scene} family={placing.family} onPlace={placing.onPlace}/>}
      {grid && <gridHelper position={[bounds.target[0], bounds.floor - .02, bounds.target[2]]} args={[bounds.extent * 2, 20, '#b1b9b9', '#dee1de']}/>}
      <ViewerCameraControls ref={controls} onReady={onControlsReady} onAngle={onAngle} target={steady.target} extent={steady.extent} box={fromTop ? bounds : null}
        enabled={!dragging && !target} leftOrbit={!drawingNow} freeFly={!drawingNow} lookAround={lookAround}/>
    </Canvas>
    {target && <WiringTargetChooser choices={target.choices} presentations={presentations}
      onPreview={highlighted => setPendingTarget(current => current ? { ...current, highlighted } : null)} onCancel={() => setPendingTarget(null)}
      onChoose={({ displayPosition, ...snap }) => {
        setPendingTarget(null)
        if (displayPosition) onMoveWirePoint?.(target.wireId, target.index, { x: snap.point.x * scene.sourceScale, y: snap.point.y * scene.sourceScale }, snap)
      }}/>}
  </section>
}
