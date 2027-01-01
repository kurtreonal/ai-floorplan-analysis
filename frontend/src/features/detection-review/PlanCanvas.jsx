import { useMemo, useRef, useState } from 'react'
import { Stage } from 'react-konva'

import { doorIntoRoom, placeOpening } from '../../geometry/openings.js'
import { furniturePiece } from '../furniture/catalog.js'
import { placeOf, WALL_PULL } from '../furniture/placing.js'
import { useFurnitureHand, useTurnKey } from '../furniture/useFurnitureHand.js'
import { useUserPreferences } from '../settings/useUserPreferences.js'
import { DeviceLayer } from './canvas/DeviceLayer.jsx'
import { FurnitureLayer } from './canvas/FurnitureLayer.jsx'
import { PaperLayer } from './canvas/PaperLayer.jsx'
import { RoomAreas, RoomHandles } from './canvas/RoomLayers.jsx'
import { ToolLayers } from './canvas/ToolLayers.jsx'
import { useCanvasKeys } from './canvas/useCanvasKeys.js'
import { useCanvasView } from './canvas/useCanvasView.js'
import { WallHandles, WallLayer, WallPreview } from './canvas/WallLayers.jsx'
import { FloorPassages, WireLayer, WirePoints } from './canvas/WireLayers.jsx'
import { appendDrawingVertex } from './connectedWiring.js'
import { findDeviceWireSnap } from './deviceConnections.js'
import { clampDevicePoint } from './devicePresentation.js'
import { deviceWallSnap } from './deviceWallSnap.js'
import { drawingRegionFromPoints } from './drawingRegion.js'
import { BottomBar, HintButton } from './editor/BottomBar.jsx'
import { scaleTask } from './editor/editorWords.js'
import { Pill, PillButton } from './editor/pills.jsx'
import { RulerControls } from './InteractiveRuler.jsx'
import { keyboardRing, ringClass } from './keyboardRing.js'
import { rulerPoint } from './rulerPoint.js'
import { constrainPoint, findSnapPoint } from './wallEditorUtils.js'
import { wallPointerTarget } from './wallDrawing.js'
import { snapWiringPoint } from './wireDrawing.js'
import { connectedWireIds } from './wireJunctions.js'
import { WiringTargetChooser } from './WiringTargetChooser.jsx'
import { selectionItems } from './workspaceSelection.js'

const NONE = []
// The squared paper behind the plan: a thin line every 10 pixels and a stronger one every 50.
const GRID_PAPER = { backgroundColor: '#fafbfc', backgroundImage: 'linear-gradient(#aab8c655 1px, transparent 1px), linear-gradient(90deg, #aab8c655 1px, transparent 1px), linear-gradient(#c8d1db66 1px, transparent 1px), linear-gradient(90deg, #c8d1db66 1px, transparent 1px)', backgroundSize: '50px 50px, 50px 50px, 10px 10px, 10px 10px' }

export function PlanCanvas({
  active = true,
  image,
  width,
  height,
  draft,
  selected,
  focusRequest = null,
  onSelect,
  layers = { source: true, rooms: false, walls: true, symbols: false },
  tool = 'select',
  onToolChange,
  onAddWall,
  onAddWire,
  onDrawingPendingChange,
  onPointerChange,
  drawingWireMethod = 'unknown',
  onMoveWirePoint,
  editingSession = 0,
  onUpdateWall,
  onDeleteWall,
  onUpdateRoom,
  newOpening = null,
  onAddOpening,
  onUpdateOpening,
  onDeleteOpening,
  newFurniture = null,
  furnitureScale = null,
  furnitureTask = null,
  onAddFurniture,
  onUpdateFurniture,
  onTurnFurniture,
  onDeleteFurniture,
  onUpdateSymbol,
  onPlaceDevice,
  placementPresentation = null,
  onDeleteSymbol,
  presentations = {},
  scaleMeters = null,
  sheetModel,
  sheetContext = {},
  onOpenScale,
  scalePanelOpen = false,
  savedRuler,
  rulerStatus,
  onApplyRuler,
  canSaveRuler = false,
  wallUnit = 'm',
  blueprintOpacity = 1.0,
  analysisRegion = null,
  onAnalysisRegionChange,
  checkWiring = false,
  sourceSegments = [],
  readOnlyPresentation = false,
  flags = null,
  asks = null,
  route = null, passages,
  notice = null,
  warning = null,
  onAddRoom,
}) {
  const { preferences } = useUserPreferences()
  const multiple=selectionItems(selected).length>1
  const {
    containerRef, stageRef, containerSize, paperFrame, stageTransform, setUserTransform, handleWheel, handleFit,
    handleZoomStep, rightPanning, panHandlers,
  } = useCanvasView({ active, draft, width, height, sheetContext, sheetModel, focusRequest, readOnlyPresentation })
  const scale = stageTransform.scale
  const [rulerState,setRulerState] = useState(null)
  const rulerRegion=sheetContext.measurement_binding?.region || {x:0,y:0,width:1,height:1}
  const ruler = rulerState?.image===image ? rulerState : {
    image, points:savedRuler ? [savedRuler.start,savedRuler.end] : [0.2,0.8].map(t=>({x:width*(rulerRegion.x+rulerRegion.width*t),y:height*(rulerRegion.y+rulerRegion.height*.5)})),
    lengthMeters:String(savedRuler?.length_meters ?? 1),
  }
  const thicknessOf=w=>scaleMeters>0&&w.thickness_meters ? w.thickness_meters*scaleMeters : w.estimated_thickness_pixels||w.thickness_pixels||12
  const openings=draft.openings||[]
  const [drawingAnchor, setDrawingAnchor] = useState(null)
  const [wireSession,setWireSession] = useState(null)
  function setWireDrawingSession(next) {
    setWireSession(next)
    onDrawingPendingChange?.(Boolean(next?.vertices?.length))
  }
  const wireVertices = useMemo(()=>wireSession?.session === editingSession ? wireSession.vertices : [],[wireSession,editingSession])
  const wiringSelection = useMemo(()=>{
    if(selected?.kind!=='wiring')return {ids:new Set(),error:null}
    try{return {ids:connectedWireIds(draft,selected.id),error:null}}
    catch{return {ids:new Set([selected.id]),error:'Some saved wire joins disagree. Only this path is highlighted. Review its start/end connections and wire joins.'}}
  },[draft,selected])
  const selectedNetwork=wiringSelection.ids
  const drawingStart = tool==='wire' ? wireVertices.at(-1)?.point : drawingAnchor?.tool === tool && drawingAnchor.session === editingSession ? drawingAnchor.point : null
  // The first corner of a room or of the plan area, or the first point of a distance.
  const [regionStart, setRegionStart] = useState(null)
  const regionAnchor = regionStart?.tool === tool && regionStart.session === editingSession ? regionStart.point : null
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 })
  const [isShiftHeld, setIsShiftHeld] = useState(false)
  const [isSpaceHeld, setIsSpaceHeld] = useState(false)
  const [mark, setMark] = useState(false) // the arrow keys moved the point, not the mouse
  const [placementPointer, setPlacementPointer] = useState(null)
  const [deviceSnap, setDeviceSnap] = useState(null)
  const [wireDeviceSnap, setWireDeviceSnap] = useState(null)
  const [pendingWireTarget, setPendingWireTarget] = useState(null)
  const activeWireTarget = pendingWireTarget?.draft === draft && pendingWireTarget.session === editingSession
    && pendingWireTarget.tool === tool && pendingWireTarget.selectionId === selected?.id ? pendingWireTarget : null
  const wireSnapPreview = activeWireTarget?.highlighted || wireDeviceSnap
  const wireDrag = useRef(null)
  const drawingGesture=useRef(null)
  const movingWalls = tool === 'select'
  const chosen = selected?.kind === 'symbol' && !multiple ? draft.symbols.find(symbol => symbol.id === selected.id) : null
  // Furniture has its real size, so it is there only when the plan has a scale.
  const meter = furnitureScale > 0 ? furnitureScale : null, furniture = draft.furniture || NONE, chosenPiece = selected?.kind === 'furniture' ? furniture.find(item => item.id === selected.id) || null : null
  const movedPiece = tool === 'move' ? chosenPiece : null, carried = !meter ? null : tool === 'furniture' ? !furnitureTask && newFurniture : movedPiece
  const hand = useFurnitureHand(carried || null, { walls: preferences.snapping ? draft.walls : NONE, others: movedPiece ? furniture.filter(item => item !== movedPiece) : furniture, scale: meter, reach: WALL_PULL / scale })
  const grip = useRef(null) // the piece that is being dragged: { turn, stop }
  const pointing = ['place-device', 'draw', 'opening', 'wire', 'room', 'region', 'ruler', 'furniture'].includes(tool) || tool === 'move' && Boolean(chosen || movedPiece)

  useTurnKey(active && Boolean(onUpdateFurniture), by => {
    if (grip.current) grip.current.turn(by)
    else if (carried) hand.turn(by)
    else if (tool === 'select' && chosenPiece) onTurnFurniture?.(by)
    else return false
    return true
  })

  useCanvasKeys({
    active, activeWireTarget, setPendingWireTarget, tool, setWireSession, editingSession, wireVertices,
    onDrawingPendingChange, onAddWire, onToolChange, setDrawingAnchor, setPlacementPointer, setIsShiftHeld,
    setIsSpaceHeld, wireDrag, setWireDeviceSnap, regionAnchor, setRegionStart, drawingStart, setDeviceSnap,
    onSelect, selected, onDeleteWall, onDeleteSymbol, onDeleteOpening, onDeleteFurniture, grip,
  })

  // Map pointer to source-image pixels via stage inverse transform
  function getSourcePoint(stage) {
    if (!stage) return null
    const pointer = stage.getPointerPosition()
    if (!pointer) return null
    const transform = stage.getAbsoluteTransform().copy().invert()
    const p = transform.point(pointer)
    if (['place-device','draw','wire','furniture'].includes(tool) && (p.x < 0 || p.y < 0 || p.x > width || p.y > height)) return null
    return {
      x: Math.max(0, Math.min(width, p.x)),
      y: Math.max(0, Math.min(height, p.y)),
    }
  }

  // Snap candidate calculation
  const snapThreshold = 22 / stageTransform.scale
  const snap = useMemo(() => {
    if (!preferences.snapping) return { x: mousePos.x, y: mousePos.y, snapped: false }
    if (tool === 'wire') return snapWiringPoint(isShiftHeld && drawingStart
      ? constrainPoint(drawingStart,mousePos,true) : mousePos,draft,presentations,snapThreshold)
    if (!['draw', 'move', 'room'].includes(tool)) return { x: 0, y: 0, snapped: false }
    if(tool!=='draw')return findSnapPoint(mousePos,draft.walls,{threshold:10/stageTransform.scale,
      excludeWallId:selected?.kind==='wall'?selected.id:null})
    const target=wallPointerTarget(mousePos,draft.walls,{scale:stageTransform.scale,anchor:drawingStart,shift:isShiftHeld})
    return {...target.point,snapped:target.snapped,guides:target.guides}
  }, [mousePos, draft, presentations, snapThreshold, tool, selected, isShiftHeld, drawingStart,stageTransform.scale,preferences.snapping])

  // Current effective point (with snap and shift constraint)
  const effectivePoint = useMemo(() => {
    if (snap.snapped) return { x: snap.x, y: snap.y }
    if (isShiftHeld && drawingStart) {
      return constrainPoint(drawingStart, mousePos, true)
    }
    return mousePos
  }, [snap, isShiftHeld, drawingStart, mousePos])

  /** Where an end of the ruler goes: on a wall corner, a wall or the middle of a device nearby. Shift keeps it straight. */
  const measureAt = (point, from = regionAnchor) => rulerPoint(point, { from, straight: isShiftHeld,
    walls: preferences.snapping ? draft?.walls : [], devices: preferences.snapping ? draft?.symbols : [], reach: 10 / stageTransform.scale })

  // Mouse move on stage
  function handleMouseMove(event) {
    const stage = event?.target?.getStage?.() ?? stageRef.current
    const pointer=stage?.getPointerPosition()
    if(pointer&&drawingGesture.current?.down&&Math.hypot(pointer.x-drawingGesture.current.start.x,pointer.y-drawingGesture.current.start.y)>3) drawingGesture.current.moved=true
    const point = getSourcePoint(stage)
    if (point) { setMousePos(point); setMark(false) }
    if (point && tool === 'ruler') {
      // Holding the button down from one point to the other measures too.
      const held = drawingGesture.current, start = !regionAnchor && held?.down && held.moved && held.measure ? measureAt(held.measure) : null
      if (start) setRegionStart({ point: start, tool, session: editingSession })
      if (start || regionAnchor) setRulerState({ ...ruler, points: [start || regionAnchor, measureAt(point, start || regionAnchor)] })
    }
    onPointerChange?.(pointer && point && pointer.x>=0 && pointer.y>=0
      && point.x>0 && point.y>0 && point.x<width && point.y<height ? point : null)
    aim(point)
  }

  /** Shows what would be placed at a point. */
  function aim(point) {
    if (['place-device', 'move', 'opening', 'furniture'].includes(tool)) setPlacementPointer(point)
    if (point && carried) hand.moveTo(point)
  }

  /** Where the new door or window would go for a point: on the nearest wall, as wide as usual. */
  function openingAt(point) {
    const place = point && scaleMeters > 0 && newOpening ? placeOpening(point, newOpening.width * scaleMeters, { walls: draft.walls, openings, reach: 40 / stageTransform.scale }) : null
    return place?.points ? { ...place, opening: doorIntoRoom({ kind: newOpening.kind, points: place.points }, draft.rooms || []) } : place
  }

  /** Puts a device where it was dropped: on the wall beside it, or on a wire it touches. */
  function dropDevice(symbol, point) {
    const center = clampDevicePoint(point, width, height)
    if (!center) return symbol.center
    const wall = preferences.snapping ? deviceWallSnap(center, symbol, draft, presentations[symbol.id], 28 / stageTransform.scale) : null
    const wire = !wall && preferences.snapping ? findDeviceWireSnap(center, symbol.id, draft.wirings, 12 / stageTransform.scale) : null
    return onUpdateSymbol?.({ ...symbol, center: wall?.point || center, ...(wall ? { mounting_wall_id: wall.wallId } : {}) }, wire) === false ? symbol.center : wire?.point || center
  }

  /** What the tool in use does at a point of the plan, for a click and for Enter at the mark alike. */
  function act(clicked) {
    if (tool === 'move') {
      if (movedPiece) { if (carried) onUpdateFurniture?.({ ...movedPiece, ...placeOf(hand.at(clicked), width, height) }); setMark(false) } else dropDevice(chosen, clicked)
      setPlacementPointer(null); onToolChange?.('select'); return
    }
    if (tool === 'furniture') {
      if (carried) { onAddFurniture?.({ ...newFurniture, ...placeOf(hand.at(clicked), width, height) }); setPlacementPointer(null) }
      return
    }
    if (tool === 'opening') {
      const place = openingAt(clicked)
      if (place?.points) { onAddOpening?.(place.opening); setPlacementPointer(null) }
      return
    }
    if (tool === 'place-device') {
      if (placementPresentation) { onPlaceDevice?.(clicked); setPlacementPointer(null) }
      return
    }
    if (['room', 'region', 'ruler'].includes(tool)) {
      const near = tool === 'room' && preferences.snapping ? findSnapPoint(clicked, draft.walls, { threshold: 10 / stageTransform.scale }) : tool === 'ruler' ? measureAt(clicked) : clicked, corner = { x: near.x, y: near.y }
      if (tool === 'ruler') setRulerState({ ...ruler, points: [regionAnchor || corner, corner] })
      if (!regionAnchor) { setRegionStart({ point: corner, tool, session: editingSession }); return }
      if (tool === 'room') { if (Math.min(Math.abs(corner.x - regionAnchor.x), Math.abs(corner.y - regionAnchor.y)) < 5 / stageTransform.scale) return; onAddRoom?.(regionAnchor, corner) }
      if (tool === 'region') { const region = drawingRegionFromPoints(regionAnchor, corner, width, height); if (region) onAnalysisRegionChange?.(region) }
      setRegionStart(null)
      return
    }
    const target=tool==='draw'&&preferences.snapping?wallPointerTarget(clicked,draft.walls,{scale:stageTransform.scale,anchor:drawingStart,shift:isShiftHeld}):null
    const clickedSnap = !preferences.snapping ? null : target ? {...target.point,snapped:target.snapped} : snapWiringPoint(isShiftHeld && drawingStart ? constrainPoint(drawingStart,clicked,true) : clicked,
      draft,presentations,snapThreshold)
    if(tool==='wire' && clickedSnap?.ambiguous)return
    const endpoint = clickedSnap?.snapped ? { x: clickedSnap.x, y: clickedSnap.y }
      : isShiftHeld && drawingStart ? constrainPoint(drawingStart, clicked, true) : clicked
    if (tool==='wire') {
      setWireDrawingSession({session:editingSession,vertices:appendDrawingVertex(wireVertices,endpoint,clickedSnap)})
      return
    }
    if (!drawingStart) {
      setDrawingAnchor({ tool, session: editingSession, point: endpoint })
    } else {
      const length = Math.hypot(endpoint.x - drawingStart.x, endpoint.y - drawingStart.y)
      if (length >= 2/stageTransform.scale && onAddWall) {
        const committed=onAddWall({
          start: drawingStart,
          end: endpoint,
          // Reference's 10 cm is a configurable manual-design default, not
          // inferred scale. Uncalibrated pages retain source-pixel thickness.
          estimated_thickness_pixels: scaleMeters>0 ? .1*scaleMeters : 12,
          ...(scaleMeters>0 ? {thickness_meters:.1} : {}),
        })
        if(committed===false)return
        const joined=findSnapPoint(endpoint,draft.walls,{threshold:1e-6}).snapped
        if(joined){setDrawingAnchor(null);onToolChange?.('select');return}
      }
      if (length >= 2/stageTransform.scale) setDrawingAnchor({ tool, session: editingSession, point: endpoint })
    }
  }

  // Stage click: the tool in use, or nothing chosen any more.
  function handleStageClick(event) {
    if (event.evt?.button != null && event.evt.button !== 0) return
    if (['draw', 'wire'].includes(tool) && drawingGesture.current?.moved) { drawingGesture.current = null; return }
    if (pointing) {
      const point = !isSpaceHeld && getSourcePoint(event.target.getStage())
      if (point) act(point)
      return
    }
    if (event.target === stageRef.current || event.target.name() === 'blueprint-image') onSelect?.(null)
  }

  // The plan by keyboard: the arrows move a mark and Enter uses the tool there. Without a tool they move the plan.
  // The mark starts in the middle of what is in view, and at the piece of furniture that is moved.
  function handlePlanKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.target !== event.currentTarget) return
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (arrow && pointing) {
      const { scale, x, y } = stageTransform, from = mark ? mousePos : movedPiece?.center ?? { x: (containerSize.width / 2 - x) / scale, y: (containerSize.height / 2 - y) / scale }, step = 10 / scale
      const next = { x: Math.max(0, Math.min(width, from.x + arrow[0] * step)), y: Math.max(0, Math.min(height, from.y + arrow[1] * step)) }
      setMousePos(next); setMark(true)
      aim(next)
      if (tool === 'ruler' && regionAnchor) setRulerState({ ...ruler, points: [regionAnchor, measureAt(next)] })
    } else if (arrow) setUserTransform({ ...stageTransform, x: stageTransform.x - arrow[0] * 60, y: stageTransform.y - arrow[1] * 60 })
    else if (event.key === '+' || event.key === '=') handleZoomStep(1.2)
    else if (event.key === '-') handleZoomStep(0.833)
    else if (event.key === 'Enter' && pointing && mark) {
      const last = wireVertices.at(-1)?.point
      if (last && Math.hypot(last.x - effectivePoint.x, last.y - effectivePoint.y) < 1) return // a second Enter at the same place ends the wire
      event.stopPropagation(); act(mousePos)
    } else return
    event.preventDefault()
  }

  // Cursor style based on active tool and mode
  const cursorStyle = useMemo(() => {
    if (rightPanning) return 'grabbing'
    if (isSpaceHeld || tool === 'pan') return 'grab'
    return pointing ? 'crosshair' : 'default'
  }, [isSpaceHeld, tool, rightPanning, pointing])

  function stopTool() { setRegionStart(null); setDrawingAnchor(null); setWireDrawingSession(null); setPlacementPointer(null); setDeviceSnap(null); setMark(false); onToolChange?.('select') }
  function finishWire() { if (onAddWire?.(wireVertices.map(vertex => vertex.point), wireVertices) !== false) { setWireDrawingSession(null); setMark(false) } }
  const next = ['draw', 'wire'].includes(tool) ? Boolean(drawingStart) : Boolean(regionAnchor)
  const openingPlace = tool === 'opening' ? openingAt(placementPointer) : null
  const step = { opening: !(scaleMeters > 0) ? 'Set the scale of the plan first, so it gets its real size.' : `Click a wall to add a ${newOpening?.kind || 'door'}.`, 'place-device': placementPresentation ? `Click the plan to place: ${placementPresentation.name}.` : 'Choose a device first.', draw: next ? 'Click where the wall ends.' : 'Click where the wall starts.', wire: wireVertices.length > 1 ? 'Click the next corner, or Done at the end.' : next ? 'Click each corner, then the end.' : 'Click where the wire starts.', room: next ? 'Click the opposite corner.' : 'Click one corner of the room.',
    region: next ? 'Click the opposite corner.' : 'Click one corner of the plan to measure.', ruler: next ? 'Click the second point.' : rulerState?.image === image ? 'Click again to measure something else.' : 'Click the first point.', move: movedPiece ? 'Click the new place for it.' : chosen && 'Click the new place for the device.',
    furniture: furnitureTask ? 'Furniture has its real size, so the plan needs its scale first.' : newFurniture ? `Click the plan to place: ${furniturePiece(newFurniture.kind)?.name}.` : 'Choose a piece first.' }[tool]
  const hint = step ? { text: step } : null
  const ghost = tool === 'place-device' ? placementPresentation : tool === 'move' && chosen ? presentations[chosen.id] : null // goes along with the pointer
  const task = onOpenScale ? scaleTask({ ...sheetContext, pixels_per_meter: scaleMeters }) : null

  return (
    <section className={readOnlyPresentation ? 'size-full' : 'absolute inset-0'} aria-label="Floor plan">
      <div
        ref={containerRef}
        className={readOnlyPresentation ? 'grid size-full place-items-center overflow-hidden bg-white' : `absolute inset-0 overflow-hidden ${ringClass}`}
        style={readOnlyPresentation ? { cursor: cursorStyle } : { cursor: cursorStyle, ...GRID_PAPER }}
        {...(readOnlyPresentation ? {} : { ...keyboardRing, 'data-plan': '', tabIndex: 0, role: 'group', 'aria-label': 'The plan. Choose a tool, then use the arrow keys and Enter.', onKeyDown: handlePlanKey })}
        {...panHandlers}
      >
        <Stage
          ref={stageRef}
          width={containerSize.width}
          height={containerSize.height}
          x={stageTransform.x}
          y={stageTransform.y}
          scaleX={stageTransform.scale}
          scaleY={stageTransform.scale}
          draggable={isSpaceHeld || tool === 'pan'}
          onWheel={handleWheel}
          onMouseMove={handleMouseMove}
          onMouseLeave={()=>onPointerChange?.(null)}
          onMouseDown={event=>{const p=event.target.getStage().getPointerPosition();drawingGesture.current=p?{start:p,down:true,moved:false,measure:tool==='ruler'&&!isSpaceHeld&&!event.evt?.button?getSourcePoint(event.target.getStage()):null}:null}}
          onMouseUp={()=>{if(drawingGesture.current)drawingGesture.current.down=false}}
          onTouchMove={handleMouseMove}
          onClick={handleStageClick}
          onTap={handleStageClick}
          onDragEnd={(e) => {
            if (e.target === stageRef.current) {
              setUserTransform({ scale: stageTransform.scale, x: e.target.x(), y: e.target.y() })
            }
          }}
        >
          <PaperLayer readOnlyPresentation={readOnlyPresentation} paperFrame={paperFrame} width={width} height={height} scale={scale} layers={layers}
            image={image} blueprintOpacity={blueprintOpacity}/>
          <RoomAreas layers={layers} draft={draft} movingWalls={movingWalls} isSpaceHeld={isSpaceHeld} selected={selected} scale={scale} onSelect={onSelect}
            scaleMeters={scaleMeters} wallUnit={wallUnit} readOnlyPresentation={readOnlyPresentation}>
            {meter && layers.furniture !== false && furniture.length > 0 && <FurnitureLayer furniture={furniture} walls={draft.walls} meter={meter} scale={scale} width={width} height={height} chosenId={multiple ? null : chosenPiece?.id}
              movingId={movedPiece?.id} ready={movingWalls && !isSpaceHeld && !readOnlyPresentation} snapping={preferences.snapping} gripRef={grip} onSelect={onSelect} onUpdate={onUpdateFurniture}/>}
          </RoomAreas>
          <WallLayer layers={layers} draft={draft} selected={selected} scaleMeters={scaleMeters} wallUnit={wallUnit} onUpdateWall={onUpdateWall}
            multiple={multiple} isShiftHeld={isShiftHeld} movingWalls={movingWalls} isSpaceHeld={isSpaceHeld} preferences={preferences} scale={scale} tool={tool}
            onDeleteWall={onDeleteWall} onSelect={onSelect} openings={openings} thicknessOf={thicknessOf} readOnlyPresentation={readOnlyPresentation}
            onUpdateOpening={onUpdateOpening}/>
          <WallHandles layers={layers} multiple={multiple} selected={selected} draft={draft} scale={scale} onUpdateWall={onUpdateWall} movingWalls={movingWalls}
            isSpaceHeld={isSpaceHeld} stageRef={stageRef} getSourcePoint={getSourcePoint} isShiftHeld={isShiftHeld}/>
          <WallPreview tool={tool} snap={snap} effectivePoint={effectivePoint} scale={scale} drawingStart={drawingStart} scaleMeters={scaleMeters}
            wallUnit={wallUnit}/>
          <WireLayer checkWiring={checkWiring} sourceSegments={sourceSegments} scale={scale} tool={tool} isSpaceHeld={isSpaceHeld} layers={layers} draft={draft}
            selected={selected} selectedNetwork={selectedNetwork} onSelect={onSelect} presentations={presentations} scaleMeters={scaleMeters} route={route}/>
          <DeviceLayer layers={layers} draft={draft} selected={selected} onUpdateSymbol={onUpdateSymbol} multiple={multiple} isShiftHeld={isShiftHeld}
            tool={tool} isSpaceHeld={isSpaceHeld} onSelect={onSelect} preferences={preferences} presentations={presentations} scale={scale}
            setDeviceSnap={setDeviceSnap} dropDevice={dropDevice} asks={asks} image={image} flags={flags}/>
          {passages?.length > 0 && <FloorPassages passages={passages} layers={layers} draft={draft} scale={scale} width={width} height={height}/>}
          <WirePoints tool={tool} isSpaceHeld={isSpaceHeld} layers={layers} multiple={multiple} selected={selected} draft={draft}
            selectedNetwork={selectedNetwork} scale={scale} onMoveWirePoint={onMoveWirePoint} setPendingWireTarget={setPendingWireTarget} wireDrag={wireDrag}
            preferences={preferences} presentations={presentations} snapThreshold={snapThreshold} setWireDeviceSnap={setWireDeviceSnap}
            editingSession={editingSession} route={route} scaleMeters={scaleMeters}/>
          <RoomHandles layers={layers} selected={selected} onUpdateRoom={onUpdateRoom} draft={draft} tool={tool} isSpaceHeld={isSpaceHeld} scale={scale}
            width={width} height={height}/>
          <ToolLayers tool={tool} wireVertices={wireVertices} scale={scale} layers={layers} draft={draft} scaleMeters={scaleMeters} wallUnit={wallUnit}
            wireSnapPreview={wireSnapPreview} activeWireTarget={activeWireTarget} presentations={presentations} width={width} height={height}
            setPlacementPointer={setPlacementPointer} ghost={ghost} hand={carried ? hand.hand : null} meter={meter} placementPointer={placementPointer} mark={mark} deviceSnap={deviceSnap} snap={snap}
            drawingStart={drawingStart} effectivePoint={effectivePoint} drawingWireMethod={drawingWireMethod} mousePos={mousePos} openingPlace={openingPlace}
            thicknessOf={thicknessOf} regionAnchor={regionAnchor} pointing={pointing} analysisRegion={analysisRegion} ruler={ruler} rulerState={rulerState}
            image={image} savedRuler={savedRuler} rulerStatus={rulerStatus} measureAt={measureAt} setRulerState={setRulerState}/>
        </Stage>
        {tool==='ruler' && <RulerControls points={ruler.points} measured={rulerState?.image === image || Boolean(savedRuler)} lengthMeters={ruler.lengthMeters} context={sheetContext}
          onLengthChange={lengthMeters=>setRulerState({...ruler,lengthMeters})} onApply={onApplyRuler} canSave={canSaveRuler && !sheetContext.multiple_scale_views}
          status={rulerStatus} onClose={()=>onToolChange?.('select')}/>}

        {activeWireTarget && <WiringTargetChooser choices={activeWireTarget.choices} presentations={presentations}
          onPreview={highlighted => setPendingWireTarget(current => current ? {...current,highlighted} : null)}
          onCancel={() => setPendingWireTarget(null)} onChoose={target => {
            setPendingWireTarget(null)
            onMoveWirePoint?.(activeWireTarget.wireId,activeWireTarget.index,target.point,target)
          }} />}

      </div>
      {!readOnlyPresentation && <BottomBar notice={notice} warning={warning} hint={hint && { ...hint, actions: <>
        {tool === 'wire' && wireVertices.length > 1 && <HintButton main onClick={finishWire}>Done</HintButton>}
        {tool === 'furniture' && furnitureTask && onOpenScale && <HintButton main onClick={() => onOpenScale(furnitureTask.action)}>{furnitureTask.label}</HintButton>}
        {carried && <HintButton title="R" onClick={() => hand.turn(90)}>Turn</HintButton>}
        <HintButton onClick={stopTool}>Stop</HintButton>
      </> }}>
        <Pill label="Zoom"><PillButton icon="minus" label="Zoom out" onClick={() => handleZoomStep(0.833)}/><PillButton icon="plus" label="Zoom in" onClick={() => handleZoomStep(1.2)}/><PillButton label="Fit the drawing" onClick={handleFit}>Fit</PillButton><span className="min-w-12 pr-2.5 text-center text-[15px] text-muted-foreground tabular-nums @max-[900px]/ed:hidden">{Math.round(stageTransform.scale * 100)}%</span></Pill>
        {task && <Pill label="Scale"><PillButton label={task.label} data-scale-button aria-haspopup="dialog" aria-expanded={scalePanelOpen} onClick={() => onOpenScale(task.action)}>{task.label}</PillButton></Pill>}
      </BottomBar>}
    </section>
  )
}