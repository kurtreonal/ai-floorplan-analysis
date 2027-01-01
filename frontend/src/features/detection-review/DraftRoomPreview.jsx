import { useCallback, useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { furniturePiece } from '../furniture/catalog.js'
import { sizeOf } from '../furniture/placing.js'
import { useUserPreferences } from '../settings/useUserPreferences.js'
import { devicePlacement } from '../viewer-3d/devicePlacement.js'
import { lookAtDevice } from '../viewer-3d/deviceView.js'
import { forShow, sampleNote, savePicture } from '../viewer-3d/savePicture.js'
import { studioProductRows } from '../viewer-3d/studioAssets.js'
import { studioBounds } from '../viewer-3d/studioBounds.js'
import { StudioCanvas } from '../viewer-3d/StudioCanvas.jsx'
import { useSpatialDrawing } from '../viewer-3d/useSpatialDrawing.js'
import { Viewer3DErrorBoundary } from '../viewer-3d/Viewer3DErrorBoundary.jsx'
import { deviceWallSnap } from './deviceWallSnap.js'
import { clampDevicePoint } from './devicePresentation.js'
import { buildPlanScene, roomShows, sizesEstimated } from './draftRoomScene.js'
import { BottomBar, HintButton } from './editor/BottomBar.jsx'
import { live } from './editor/planTodo.js'
import { scaleTask } from './editor/editorWords.js'
import { Pill, PillButton } from './editor/pills.jsx'
import { findWireEndpointSnap, findWireEndpointTargets } from './wirePathSnap.js'
import { WiringTargetChooser } from './WiringTargetChooser.jsx'
import { selectionItems } from './workspaceSelection.js'
import { LOW, TURN, turnWithKeys } from '../viewer-3d/viewKeys.js'
import { ringClass } from './keyboardRing.js'
import { isLamp, lampsFor, switchLamp } from '../viewer-3d/lamps.js'

const byTouch = () => Boolean(window.matchMedia?.('(pointer: coarse)').matches)

const INTO_ROOM = [.18, 1, .7]
const ARROWS = new Set(['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft']) // They move the piece that is in the hand.

/** The middle of one thing on the plan and how far the camera stands to see it with what is around it. */
function placeOf(scene, item) {
  if (!scene || !item) return null
  const unit = scene.unitsPerMeter
  if (item.kind === 'symbol') {
    const symbol = scene.symbols.find(value => value.id === item.id)
    return symbol ? { point: devicePlacement(symbol, scene, symbol.presentation?.family || 'unknown').position, distance: 8 * unit } : null
  }
  if (item.kind === 'opening') {
    const wall = scene.walls.find(value => value.openings?.some(opening => opening.id === item.id)), opening = wall?.openings.find(value => value.id === item.id)
    if (!wall) return null
    const at = (opening.from + opening.to) / 2 / Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y)
    return { point: [wall.start.x + (wall.end.x - wall.start.x) * at, wall.elevation + (opening.bottom + opening.top) / 2, wall.start.y + (wall.end.y - wall.start.y) * at], distance: 6 * unit }
  }
  if (item.kind === 'furniture') {
    const piece = scene.placedFurniture.find(value => value.id === item.id)
    return piece ? { point: [piece.center.x * scene.sourceScale, scene.elevation + sizeOf(piece)[2] / 2 * unit, piece.center.y * scene.sourceScale], distance: 7 * unit } : null
  }
  const list = { wiring: 'draftWires', wall: 'walls', room: 'rooms' }[item.kind], found = scene[list]?.find(value => value.id === item.id)
  if (!found) return null
  const bounds = studioBounds({ elevation: scene.elevation, [list]: [item.kind === 'wiring' ? { ...found, points: [...found.points, ...found.segments.flatMap(({ start, end }) => [start, end])] } : found] })
  return { point: bounds.target, distance: Math.max(2 * unit, bounds.extent) * 1.6 }
}

/** A wall without its doors and windows, for when they are hidden. */
const whole = wall => ({ ...wall, openings: undefined }), NONE = []

function leftOut({ devices, wires, rooms }) {
  const parts = [[devices, 'device', 'devices'], [wires, 'wire', 'wires'], [rooms, 'room', 'rooms']].filter(([count]) => count).map(([count, one, many]) => `${count} ${count === 1 ? one : many}`)
  if (!parts.length) return null
  const one = devices + wires + rooms === 1
  return { text: `${parts.join(' and ')} cannot be shown in 3D. Correct ${one ? 'it' : 'them'} in 2D first.` }
}

/** The plan in 3D: the same draft, cards and tools as on the flat plan. `controls` gets `leave()`, which
 *  takes the camera up to the flat plan and resolves when it is there, and `picture()`, which saves what shows. */
export function DraftRoomPreview({ controls, active, draft, layers, solid, onSolid, width, height, projectId, bom, productOverrides, notice, warning, asks, route, inside, onLeaveRoom, routingContext, presentations,
  selected, focusRequest = null, onSelect, onUpdateSymbol, onMoveWirePoint, onAddWire, onAddWall, placement, onPlaceDevice, newFurniture = null, furnitureTask = null, onAddFurniture, onUpdateFurniture, onTurnFurniture, onDeleteFurniture, navigationMode = 'select', onToolChange, editingSession = 0, onDrawingPendingChange,
  drawingWireMethod = 'unknown', drawingDisabled = false, onOpenScale, scalePanelOpen }) {
  const { preferences: { snapping } } = useUserPreferences()
  const view = useRef(null), renderer = useRef(null), grip = useRef(null), [ready, setReady] = useState(false), [angle, setAngle] = useState('side'), [touched, setTouched] = useState(false), [problem, setProblem] = useState(null), [switched, setSwitched] = useState(null)
  const measured = routingContext?.pixels_per_meter > 0
  const { scene, error, lost } = useMemo(() => {
    try {
      const rooms = draft.rooms.filter(live), shown = rooms.filter(room => roomShows(room, width, height))
      const built = buildPlanScene({ ...draft, rooms: shown, openings: draft.openings }, width, height, presentations, routingContext)
      return { lost: { devices: built.invalidSymbolCount, wires: built.invalidWiringCount, rooms: rooms.length - shown.length },
        scene: { ...built, roofRooms: built.rooms, rooms: layers.rooms === false ? built.rooms.map(room => ({ ...room, name: null })) : built.rooms, walls: layers.walls === false ? [] : layers.openings === false ? built.walls.map(whole) : built.walls,
          mountingWalls: layers.openings === false ? built.mountingWalls.map(whole) : built.mountingWalls,
          placedFurniture: layers.furniture === false ? NONE : built.placedFurniture, symbols: layers.symbols === false ? [] : built.symbols, draftWires: layers.wirings === false ? [] : built.draftWires } }
    } catch (failure) { return { error: failure } }
  }, [draft, layers, width, height, presentations, routingContext])
  const products = useMemo(() => {
    const rows = studioProductRows(bom)
    for (const [id, product] of Object.entries(productOverrides || {})) rows[id] = { ...rows[id], ...product }
    return rows
  }, [bom, productOverrides])
  const drawing = useSpatialDrawing({ tool: navigationMode, scene, draft, context: routingContext, presentations, method: drawingWireMethod, editingSession, onAddWire, onAddWall, onPendingChange: onDrawingPendingChange, onToolChange, snapping, disabled: drawingDisabled })

  const latest = useRef(scene), asked = useRef(focusRequest)
  useEffect(() => { latest.current = scene }, [scene])
  const handleReady = useCallback(state => setReady(state !== false), [])
  // Coming from the flat plan, the camera is above it and goes down to its usual place.
  useEffect(() => { if (active && ready) view.current?.overview(.9) }, [active, ready])
  useEffect(() => {
    if (active && !ready || asked.current === focusRequest) return
    asked.current = focusRequest
    const place = active && placeOf(latest.current, focusRequest)
    if (place) view.current?.near(place.point, place.distance)
  }, [active, ready, focusRequest])
  const room = inside && draft.rooms.find(item => item.id === inside.id && live(item))
  useEffect(() => {
    const plan = latest.current, target = active && ready && inside && plan?.rooms.find(item => item.id === inside.id)
    if (target) view.current?.look(studioBounds({ elevation: plan.elevation, rooms: [target] }), INTO_ROOM, .8)
  }, [active, ready, inside])
  const wholePlan = () => { setAngle('side'); onLeaveRoom?.(); view.current?.overview() }

  const task = onOpenScale ? scaleTask(routingContext) : null, estimated = sizesEstimated(routingContext)
  const furnished = Boolean(solid.furniture && scene?.furniture.length) && ['select', 'pan'].includes(navigationMode), own = scene?.placedFurniture.length > 0
  useImperativeHandle(controls, () => ({
    // A page in the background draws nothing, so do not wait for the camera longer than its way takes.
    leave: () => Promise.race([Promise.resolve(view.current?.top(.45)), new Promise(done => setTimeout(done, 700))]),
    async picture() {
      try { await savePicture(renderer.current, `Planning picture${estimated ? ' with estimated sizes' : ''}. ${forShow(furnished, own)} Not an approved electrical plan.`, `VED-plan-${projectId}.png`); setProblem(null) }
      catch { setProblem({ wrong: true, text: 'The picture could not be saved. Try again.' }) }
    },
  }), [estimated, furnished, own, projectId])

  const chosen = selected?.kind === 'symbol' ? draft.symbols.find(symbol => symbol.id === selected.id) : null, piece = selected?.kind === 'furniture' && draft.furniture?.find(item => item.id === selected.id) || null
  const step = navigationMode === 'move' && !chosen && !piece ? 'select' : navigationMode
  function moveDevice(point) {
    const wall = snapping ? deviceWallSnap(point, chosen, draft, presentations[chosen.id], .6 * scene.unitsPerMeter / scene.sourceScale) : null
    onUpdateSymbol({ ...chosen, center: wall?.point || point, ...(wall ? { mounting_wall_id: wall.wallId } : {}) })
    onToolChange?.('select')
  }
  // The lamp that is selected, or else the one that was switched last.
  const lampOf = id => active && id ? scene?.symbols.find(symbol => symbol.id === id && isLamp(symbol)) : null, lamp = (selected?.kind === 'symbol' && lampOf(selected.id)) || lampOf(switched)
  const stop = () => { drawing.clear(); onToolChange?.('select') }, begun = drawing.vertices.length > 0
  const furnitureTools = onUpdateFurniture && { walls: draft.walls, snapping, furniture: draft.furniture || NONE, width, height, onUpdate: onUpdateFurniture, onTurn: onTurnFurniture, onDelete: onDeleteFurniture }
  // The piece of furniture in the hand: a new one, or the chosen one that gets another place.
  const carried = !active || !furnitureTools || !measured ? null : step === 'furniture' ? !furnitureTask && newFurniture : step === 'move' && piece
  const placing = !active ? null : carried ? { piece: carried, grip, onPlace: place => { if (step === 'furniture') onAddFurniture({ ...carried, ...place }); else { onUpdateFurniture({ ...carried, ...place }); onToolChange?.('select') } } }
    : step === 'place-device' && placement && onPlaceDevice ? { family: placement.family, onPlace: onPlaceDevice }
      : step === 'move' && chosen && onUpdateSymbol ? { family: presentations[chosen.id]?.family, moves: chosen.id, onPlace: moveDevice } : null
  // Escape ends every tool, as on the flat plan. Walls and wires have their own keys. Who types, or closes a window on top, keeps the tool.
  const escape = useEffectEvent(event => { if (event.key === 'Escape' && !event.defaultPrevented && !event.target?.closest?.('input, textarea, select')) stop() }), stops = active && step !== 'select' && !drawing.active
  useEffect(() => {
    if (!stops) return undefined
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [stops])
  const empty = scene && !scene.symbols.length && !scene.walls.length && !scene.draftWires.length && !scene.rooms.length && !draft.furniture?.length
  const caution = warning || lost && leftOut(lost) || (empty ? { text: 'There is nothing on this plan yet. Draw a wall or add a device.' } : null)
  const words = drawing.active && drawing.reason ? drawing.reason : { 'place-device': placement ? `Click the floor to place: ${placement.name}.` : 'Choose a device first.', move: piece ? 'Click the new place for it.' : 'Drag the device, or click its new place. With Alt, it goes up or down its wall.',
    furniture: furnitureTask ? 'Furniture has its real size, so the plan needs its scale first.' : newFurniture ? `Click the floor to place: ${furniturePiece(newFurniture.kind)?.name}.` : 'Choose a piece first.',
    draw: begun ? 'Click where the wall ends.' : 'Click where the wall starts.', wire: drawing.vertices.length > 1 ? 'Click the next corner, or Done at the end.' : begun ? 'Click each corner, then the end.' : 'Click where the wire starts.' }[step]
  const hint = words ? { text: words, actions: <>
    {drawing.active && drawing.reason && !measured && task && <HintButton main onClick={() => onOpenScale(task.action)}>{task.label}</HintButton>}
    {step === 'wire' && drawing.vertices.length > 1 && <HintButton main onClick={drawing.finish}>Done</HintButton>}
    {step === 'furniture' && furnitureTask && onOpenScale && <HintButton main onClick={() => onOpenScale(furnitureTask.action)}>{furnitureTask.label}</HintButton>}
    {carried && <HintButton title="R" onClick={() => grip.current?.(90)}>Turn</HintButton>}
    <HintButton onClick={stop}>Stop</HintButton></> }
    : room ? { text: room.name ? `You are looking into ${room.name}.` : 'You are looking into one room.', actions: <HintButton onClick={wholePlan}>See the whole plan</HintButton> }
      : !touched && !selected && !notice && !problem && !caution ? { text: byTouch() ? 'Drag to turn the plan, or with two fingers to slide it. Tap a light to switch it, or another device to look at it.' : 'Drag to turn the plan, or with the right button to slide it. Click a light to switch it, or another device to look at it.' } : null

  if (error) return <div className="grid h-full place-content-center gap-3 p-6 text-center"><p role="alert" className="m-0 max-w-100">This plan cannot be shown in 3D yet. Check its walls and rooms in 2D first.</p></div>
  return <div className="absolute inset-0" onPointerDown={() => setTouched(true)} onWheel={() => setTouched(true)}
    onKeyDownCapture={event => { if (!(carried && ARROWS.has(event.key)) && turnWithKeys(event, view.current)) setTouched(true) }}>
    <Viewer3DErrorBoundary projectId={projectId} title="The 3D view is not available">
      <StudioCanvas fromTop closeUp lookAround={false} label="The plan in 3D" className={`absolute inset-0 touch-none ${ringClass}`}
        controlsRef={view} onControlsReady={handleReady} onAngle={setAngle} onCreated={state => { renderer.current = state }}
        scene={scene} products={products} visibility={{ architecture: true, devices: true, wiring: true, roof: solid.roof }} wallMode={solid.clearWalls ? 'xray' : 'full'} wallTop={solid.fullWalls || solid.clearWalls ? null : LOW * scene.unitsPerMeter}
        signs night={solid.night} lights={solid.lights} onSwitchLight={onSolid && (id => { setSwitched(id); onSolid({ ...solid, lights: switchLamp(solid.lights, id) }) })} furniture={furnished ? scene.furniture : NONE} onSlow={onSolid && (() => { onSolid({ ...solid, furniture: false }); setProblem({ text: 'The sample furniture was turned off to keep the view smooth. You can turn it on again in Layers.' }) })}
        asks={asks} route={route} presentations={presentations} navigationMode={active ? step : 'select'} drawing={active ? drawing : null} placing={placing}
        selectedItems={selectionItems(selected)} selectedSymbolId={selected?.kind === 'symbol' ? selected.id : null} selectedWireId={selected?.kind === 'wiring' ? selected.id : null} selectedWallId={selected?.kind === 'wall' ? selected.id : null}
        furnitureTools={furnitureTools} selectedFurnitureId={piece?.id} onSelectFurniture={(id, event) => onSelect({ kind: 'furniture', id }, event)}
        onSelectSymbol={(id, event) => onSelect({ kind: 'symbol', id }, event)} onSelectWire={(id, event) => onSelect({ kind: 'wiring', id }, event)} onSelectWall={(id, event) => onSelect({ kind: 'wall', id }, event)}
        onSelectOpening={(id, event) => onSelect({ kind: 'opening', id }, event)}
        onSelectRoom={(id, event) => onSelect({ kind: 'room', id }, event)} onSelectNothing={() => onSelect(null)}
        onMoveSymbol={onUpdateSymbol && ((id, point) => {
          const symbol = draft.symbols.find(item => item.id === id), center = clampDevicePoint({ x: point.x / scene.sourceScale, y: point.y / scene.sourceScale }, width, height)
          if (!symbol || !center) return
          onUpdateSymbol({ ...symbol, center, ...('mountingWallId' in point ? { mounting_wall_id: point.mountingWallId || null } : {}),
            ...(Number.isFinite(point.mountingHeight) ? { mounting_height_meters: point.mountingHeight, mounting_reference: 'device_center', mounting_height_source: 'designer' } : {}) })
          onSelect({ kind: 'symbol', id })
          onToolChange?.('select')
        })}
        onAskMove={onUpdateSymbol && onToolChange && (id => { onSelect({ kind: 'symbol', id }); onToolChange('move') })}
        onMoveWirePoint={onMoveWirePoint && ((id, index, point, snap) => {
          if (snap) onMoveWirePoint(id, index, snap.point, snap)
          else onMoveWirePoint(id, index, { x: point.x / scene.sourceScale, y: point.y / scene.sourceScale })
        })}
        onFindWireDeviceSnap={(id, index, point, distanceToSymbol, threshold, distanceToPath, allTargets = false) =>
          snapping ? (allTargets ? findWireEndpointTargets : findWireEndpointSnap)(point, id, index, draft, presentations, threshold, distanceToSymbol, distanceToPath) : allTargets ? [] : null}/>
    </Viewer3DErrorBoundary>
    {drawing.choices && <WiringTargetChooser choices={drawing.choices} presentations={presentations} onPreview={drawing.preview} onChoose={drawing.choose} onCancel={drawing.cancelChoice}/>}
    <BottomBar notice={problem || (drawing.error ? { wrong: true, text: drawing.error } : notice)} hint={hint} warning={caution} note={furnished && sampleNote(own)}>
      <Pill label="Zoom"><PillButton icon="minus" label="Zoom out" onClick={() => view.current?.zoom(1 / 1.3)}/><PillButton icon="plus" label="Zoom in" onClick={() => view.current?.zoom(1.3)}/><PillButton label="Reset view" onClick={wholePlan}>Reset view</PillButton></Pill>
      <Pill label="Side of the plan" className="@max-[480px]/ed:order-1"><PillButton icon="rotate-left" label="Turn left" onClick={() => view.current?.turn(-TURN)}/><PillButton icon="rotate-right" label="Turn right" onClick={() => view.current?.turn(TURN)}/>
        <PillButton label="Perspective" aria-pressed={angle === 'side'} onClick={wholePlan}>Perspective</PillButton><PillButton label="Top view" aria-pressed={angle === 'top'} onClick={() => { setAngle('top'); view.current?.top() }}>Top view</PillButton></Pill>
      {onSolid && <Pill label="Light">
        {lamp && <PillButton label="Zoom to the light" onClick={() => lookAtDevice(view.current, scene, lamp)}>Zoom</PillButton>}
        <PillButton label="Night" aria-pressed={Boolean(solid.night)} onClick={() => onSolid({ ...solid, night: !solid.night, lights: lampsFor(solid.lights, !solid.night) })}>Night</PillButton></Pill>}
      {task && <Pill label="Scale"><PillButton label={task.label} data-scale-button aria-haspopup="dialog" aria-expanded={scalePanelOpen} onClick={() => onOpenScale(task.action)}>{task.label}</PillButton></Pill>}
    </BottomBar>
  </div>
}
