import { useEffect, useMemo, useRef, useState } from 'react'
import { useUserPreferences } from '../settings/useUserPreferences.js'
import {wiringCheck} from './wiringCheck.js'
import { Circle, Group, Image as KonvaImage, Layer, Line, Rect, Stage, Text } from 'react-konva'

import { drawingBounds, fitCanvas, focusCanvasItem } from './detectionCanvasGeometry.js'
import { LegendDeviceGlyph } from './LegendDeviceGlyph.jsx'
import { DeviceFlag, DeviceQuestion, DeviceQuestionMark } from './DeviceFlag.jsx'
import { BottomBar, HintButton } from './editor/BottomBar.jsx'
import { scaleTask } from './editor/editorWords.js'
import { Pill, PillButton } from './editor/pills.jsx'
import {isSelected,selectionItems} from './workspaceSelection.js'
import {wirePlanMeasure} from './wireLength.js'
import { CanvasMeasurements } from './CanvasMeasurements.jsx'
import {roomMeasurements,roomMeasurementLabels} from './roomMeasurements.js'
import { RulerOverlay, RulerControls } from './InteractiveRuler.jsx'
import { rulerPoint } from './rulerPoint.js'
import {sheetGeometry} from './sheetGeometry.js'
import { wiringAppearance, WIRING_COLORS } from './wiringAppearance.js'
import { snapWiringPoint } from './wireDrawing.js'
import { findDeviceWireSnap } from './deviceConnections.js'
import { findWireEndpointSnap, findWireEndpointTargets } from './wirePathSnap.js'
import { WiringTargetChooser } from './WiringTargetChooser.jsx'
import { wiringTargetLabel } from './wiringTargetLabel.js'
import { appendDrawingVertex } from './connectedWiring.js'
import { connectedWireIds } from './wireJunctions.js'
import { clampDevicePoint } from './devicePresentation.js'
import { deviceWallSnap } from './deviceWallSnap.js'
import { drawingRegionFromPoints } from './drawingRegion.js'
import {buildWallTopology} from '../../geometry/wallTopology.js'
import { wallPointerTarget } from './wallDrawing.js'
import { doorIntoRoom, placeOpening } from '../../geometry/openings.js'
import { OpeningGhost, OpeningMarks } from './OpeningMarks.jsx'
import { CanvasLabel } from './CanvasLabel.jsx'
import { keyboardRing, ringClass } from './keyboardRing.js'
import { WALL_APPEARANCE as wallStyle } from './wallAppearance.js'
import { wallMeasurements, formatWallMeasure } from './wallMeasurements.js'
import {
  constrainPoint,
  findSnapPoint,
  wallMidpoint,
} from './wallEditorUtils.js'

function roomPoints(boundary) {
  return boundary.flatMap((point) => [point.x, point.y])
}

// The squared paper behind the plan: a thin line every 10 pixels and a stronger one every 50.
const GRID_PAPER = { backgroundColor: '#fafbfc', backgroundImage: 'linear-gradient(#aab8c655 1px, transparent 1px), linear-gradient(90deg, #aab8c655 1px, transparent 1px), linear-gradient(#c8d1db66 1px, transparent 1px), linear-gradient(90deg, #c8d1db66 1px, transparent 1px)', backgroundSize: '50px 50px, 50px 50px, 10px 10px, 10px 10px' }

/** The place for the length of a wall: above it, or to the right of an upright one. */
function besideWall({ start, end }, middle, text, scale) {
  const turn = start.x <= end.x ? 1 : -1, length = Math.hypot(end.x - start.x, end.y - start.y) || 1
  const across = turn * (end.y - start.y) / length, up = -turn * (end.x - start.x) / length
  return { x: middle.x + across * (14 + text.length * 4) / scale, y: middle.y + up * 18 / scale }
}

export function DemoInterpretationCanvas({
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
  route = null,
  notice = null,
  warning = null,
  onAddRoom,
}) {
  const containerRef = useRef(null)
  const { preferences } = useUserPreferences()
  const stageRef = useRef(null)
  const multiple=selectionItems(selected).length>1
  const [containerSize, setContainerSize] = useState({ width: 900, height: 600 })
  const paperFrame=sheetGeometry(width,height,sheetContext,sheetModel?.values)
  const contentFrame=useMemo(()=>readOnlyPresentation ? drawingBounds(draft,width,height) : {x:0,y:0,width,height},[readOnlyPresentation,draft,width,height])
  const defaultFit = (() => {
    if (!width || !height || !containerSize.width || !containerSize.height) {
      return { scale: 1, x: 0, y: 0 }
    }
    // The editor keeps room for its floating tools; a drawing to look at fills its box.
    const [left, top, sides, ends] = readOnlyPresentation ? [28, 28, 56, 56] : containerSize.width <= 900 ? [16, 132, 32, 300] : containerSize.width <= 1290 ? [84, 136, 168, 214] : [84, 86, 168, 164]
    const availableWidth = Math.max(64,containerSize.width-sides)
    const availableHeight = Math.max(64,containerSize.height-ends)
    const frame=readOnlyPresentation ? contentFrame:paperFrame
    const fit = fitCanvas(frame.width, frame.height, availableWidth, availableHeight)
    const initialX = Math.round(left+(availableWidth-fit.width)/2-frame.x*fit.scale)
    const initialY = Math.round(top+(availableHeight-fit.height)/2-frame.y*fit.scale)
    return { scale: fit.scale, x: initialX, y: initialY }
  })()

  const [userTransform, setUserTransform] = useState(null)
  const stageTransform = userTransform || defaultFit
  const stageNow = useRef(stageTransform)
  useEffect(() => { stageNow.current = stageTransform })
  const focusedRequest = useRef(null)
  useEffect(() => {
    if (!active || !focusRequest || focusedRequest.current === focusRequest) return
    const frame = requestAnimationFrame(() => {
      const container = containerRef.current
      if (!container) return
      const bounds = container.getBoundingClientRect()
      let right = containerSize.width - 40
      // Keep the item in the part of the drawing that no card covers.
      const card = container.closest('.plan-editor')?.querySelector('[data-editor-card]')?.getBoundingClientRect()
      if (card && card.left > bounds.left + 200 && card.left < bounds.right) right = Math.min(right, card.left - bounds.left - 24)
      const transform = focusCanvasItem(draft, focusRequest, { x: 72, y: 92,
        width: Math.max(64, right - 72), height: Math.max(64, containerSize.height - 160) }, stageNow.current)
      if (transform) focusedRequest.current = focusRequest
      if (transform && transform !== stageNow.current) setUserTransform(transform)
    })
    return () => cancelAnimationFrame(frame)
  }, [active, focusRequest, draft, containerSize.width, containerSize.height])
  const [rulerState,setRulerState] = useState(null)
  const rulerRegion=sheetContext.measurement_binding?.region || {x:0,y:0,width:1,height:1}
  const ruler = rulerState?.image===image ? rulerState : {
    image, points:savedRuler ? [savedRuler.start,savedRuler.end] : [0.2,0.8].map(t=>({x:width*(rulerRegion.x+rulerRegion.width*t),y:height*(rulerRegion.y+rulerRegion.height*.5)})),
    lengthMeters:String(savedRuler?.length_meters ?? 1),
  }
  const thicknessOf=w=>scaleMeters>0&&w.thickness_meters ? w.thickness_meters*scaleMeters : w.estimated_thickness_pixels||w.thickness_pixels||12
  const openings=draft.openings||[]
  const wallFootprints=useMemo(()=>new Map(buildWallTopology(draft.walls.map(w=>({...w,
    thickness:scaleMeters>0&&w.thickness_meters ? w.thickness_meters*scaleMeters : w.estimated_thickness_pixels||w.thickness_pixels||12}))).walls.map(w=>[w.id,w])),[draft.walls,scaleMeters])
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
  const [hoveredWall, setHoveredWall] = useState(null)
  const wallLabels=useMemo(()=>wallMeasurements(draft.walls,w=>scaleMeters>0&&w.thickness_meters ? w.thickness_meters*scaleMeters : w.estimated_thickness_pixels??12),[draft.walls,scaleMeters])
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
  const panGesture = useRef(null)
  const [rightPanning, setRightPanning] = useState(false)
  const movingWalls = tool === 'select'
  const chosen = selected?.kind === 'symbol' && !multiple ? draft.symbols.find(symbol => symbol.id === selected.id) : null
  const pointing = ['place-device', 'draw', 'opening', 'wire', 'room', 'region', 'ruler'].includes(tool) || tool === 'move' && Boolean(chosen)

  // Measure container dimensions
  useEffect(() => {
    const element = containerRef.current
    if (!element) return undefined
    const update = () => {
      const w = Math.max(1, element.clientWidth || 900)
      const h = Math.max(1, element.clientHeight || 600)
      setContainerSize({ width: w, height: h })
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Keyboard handlers: Escape to cancel drawing, Delete/Backspace to delete wall, Shift constraint, Space to pan
  useEffect(() => {
    if (!active) return
    function handleKeyDown(event) {
      if (event.key === 'Escape' && activeWireTarget) {
        event.preventDefault()
        setPendingWireTarget(null)
        return
      }
      if (tool==='wire' && ['Enter','Escape','Backspace'].includes(event.key)) {
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName) || event.target?.isContentEditable) return
        event.preventDefault()
        if (event.key==='Backspace') {setWireSession({session:editingSession,vertices:wireVertices.slice(0,-1)});onDrawingPendingChange?.(wireVertices.length>1)}
        else {
          if (wireVertices.length>=2 && onAddWire?.(wireVertices.map(v=>v.point),wireVertices)===false) return
          setWireSession(null)
          onDrawingPendingChange?.(false)
          if(event.key==='Escape')onToolChange?.('select')
        }
        return
      }
      if(event.key==='Escape'&&tool==='draw') {
        setDrawingAnchor(null);onToolChange?.('select');return
      }
      if (event.key === 'Escape' && tool === 'place-device') {
        setPlacementPointer(null)
        onToolChange?.('select')
        return
      }
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName)) return
      if (event.key === 'Shift') setIsShiftHeld(true)
      if (event.code === 'Space') { event.preventDefault(); setIsSpaceHeld(true) }
      if (event.key === 'Escape') {
        if (wireDrag.current) {
          const drag = wireDrag.current
          drag.cancelled = true
          drag.target.stopDrag?.()
          drag.target.position(drag.point)
          setWireDeviceSnap(null)
          return
        }
        if (regionAnchor) {
          setRegionStart(null)
        } else if (drawingStart) {
          setDrawingAnchor(null)
          if (tool === 'draw') onToolChange?.('select')
        } else if (tool !== 'select') {
          setPlacementPointer(null)
          setDeviceSnap(null)
          onToolChange?.('select')
        } else {
          onSelect?.(null)
        }
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectionItems(selected).length>1) return
        if (tool === 'region' || tool === 'ruler') return
        if (selected?.kind === 'wall' && onDeleteWall) {
          event.preventDefault()
          onDeleteWall(selected.id)
        } else if (selected?.kind === 'symbol' && onDeleteSymbol) {
          event.preventDefault()
          onDeleteSymbol(selected.id)
        } else if (selected?.kind === 'opening' && onDeleteOpening) {
          event.preventDefault()
          onDeleteOpening(selected.id)
        }
      }
    }
    function handleKeyUp(event) {
      if (event.key === 'Shift') setIsShiftHeld(false)
      if (event.code === 'Space') setIsSpaceHeld(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [active,drawingStart, regionAnchor, tool, selected, onSelect, onDeleteWall, onDeleteSymbol, onDeleteOpening, onToolChange, wireVertices, editingSession,onAddWire,onDrawingPendingChange,activeWireTarget])

  // Map pointer to source-image pixels via stage inverse transform
  function getSourcePoint(stage) {
    if (!stage) return null
    const pointer = stage.getPointerPosition()
    if (!pointer) return null
    const transform = stage.getAbsoluteTransform().copy().invert()
    const p = transform.point(pointer)
    if (['place-device','draw','wire'].includes(tool) && (p.x < 0 || p.y < 0 || p.x > width || p.y > height)) return null
    return {
      x: Math.max(0, Math.min(width, p.x)),
      y: Math.max(0, Math.min(height, p.y)),
    }
  }

  // Zoom with mouse wheel centered on pointer
  function handleWheel(event) {
    // A drawing to look at is part of a page that scrolls, so there the wheel zooms only with Ctrl.
    if (readOnlyPresentation && !event.evt.ctrlKey && !event.evt.metaKey) return
    event.evt.preventDefault()
    const stage = stageRef.current
    if (!stage) return
    const pointer = stage.getPointerPosition()
    if (!pointer) return

    const oldScale = stageTransform.scale
    const zoomFactor = event.evt.deltaY < 0 ? 1.1 : 0.909
    const newScale = Math.min(8, Math.max(0.1, oldScale * zoomFactor))

    const newX = pointer.x - (pointer.x - stageTransform.x) * (newScale / oldScale)
    const newY = pointer.y - (pointer.y - stageTransform.y) * (newScale / oldScale)

    setUserTransform({ scale: newScale, x: newX, y: newY })
  }

  // Fit to screen helper (resets user transform back to default fit)
  const handleFit = () => setUserTransform(null)
  // Zoom by step helper (+ or -)
  const handleZoomStep = (factor) => {
    const center = { x: containerSize.width / 2, y: containerSize.height / 2 }
    const oldScale = stageTransform.scale
    const newScale = Math.min(8, Math.max(0.1, oldScale * factor))
    const newX = center.x - (center.x - stageTransform.x) * (newScale / oldScale)
    const newY = center.y - (center.y - stageTransform.y) * (newScale / oldScale)
    setUserTransform({ scale: newScale, x: newX, y: newY })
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
    if (['place-device', 'move', 'opening'].includes(tool)) setPlacementPointer(point)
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
    if (tool === 'move') { dropDevice(chosen, clicked); setPlacementPointer(null); onToolChange?.('select'); return }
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
  function handlePlanKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.target !== event.currentTarget) return
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (arrow && pointing) {
      const { scale, x, y } = stageTransform, from = mark ? mousePos : { x: (containerSize.width / 2 - x) / scale, y: (containerSize.height / 2 - y) / scale }, step = 10 / scale
      const next = { x: Math.max(0, Math.min(width, from.x + arrow[0] * step)), y: Math.max(0, Math.min(height, from.y + arrow[1] * step)) }
      setMousePos(next); setMark(true)
      if (['place-device', 'move', 'opening'].includes(tool)) setPlacementPointer(next)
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
    region: next ? 'Click the opposite corner.' : 'Click one corner of the plan to measure.', ruler: next ? 'Click the second point.' : rulerState?.image === image ? 'Click again to measure something else.' : 'Click the first point.', move: chosen && 'Click the new place for the device.' }[tool]
  const hint = step ? { text: step } : null
  const ghost = tool === 'place-device' ? placementPresentation : tool === 'move' && chosen ? presentations[chosen.id] : null // goes along with the pointer
  const task = onOpenScale ? scaleTask({ ...sheetContext, pixels_per_meter: scaleMeters }) : null

  return (
    <section className={readOnlyPresentation ? 'size-full' : 'absolute inset-0'} aria-label="Floor plan">
      <div
        ref={containerRef}
        className={readOnlyPresentation ? 'grid size-full place-items-center overflow-hidden bg-white' : `absolute inset-0 overflow-hidden ${ringClass}`}
        style={readOnlyPresentation ? { cursor: cursorStyle } : { cursor: cursorStyle, ...GRID_PAPER }}
        {...(readOnlyPresentation ? {} : { ...keyboardRing, tabIndex: 0, role: 'group', 'aria-label': 'The plan. Choose a tool, then use the arrow keys and Enter.', onKeyDown: handlePlanKey })}
        onContextMenu={event => event.preventDefault()}
        onPointerDownCapture={event => {
          if (event.button !== 2) return
          event.preventDefault(); event.stopPropagation()
          event.currentTarget.setPointerCapture(event.pointerId)
          panGesture.current = {x:event.clientX, y:event.clientY, transform:stageTransform}
          setRightPanning(true)
        }}
        onPointerMoveCapture={event => {
          if (!panGesture.current) return
          event.preventDefault(); event.stopPropagation()
          const {x,y,transform} = panGesture.current
          setUserTransform({...transform, x:transform.x+event.clientX-x, y:transform.y+event.clientY-y})
        }}
        onPointerUpCapture={event => {
          if (!panGesture.current) return
          event.preventDefault(); event.stopPropagation()
          panGesture.current = null; setRightPanning(false)
          event.currentTarget.releasePointerCapture(event.pointerId)
        }}
        onPointerCancel={() => { panGesture.current = null; setRightPanning(false) }}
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
          {/* Complete source sheet and overlays share the viewport transform. */}
          <Layer listening={false}>
            {!readOnlyPresentation && <Rect name="source-paper-sheet" x={paperFrame.x} y={paperFrame.y} width={paperFrame.width} height={paperFrame.height}
              fill="#ffffff" stroke="#c7cdd4" strokeWidth={1/stageTransform.scale}
              shadowColor="#182736" shadowOpacity={.12} shadowBlur={10/stageTransform.scale} shadowOffsetY={3/stageTransform.scale}/>}
            {!readOnlyPresentation && paperFrame.width * stageTransform.scale > 480 && <CanvasLabel x={paperFrame.x} y={paperFrame.y} up={24} scale={stageTransform.scale} text={paperFrame.label} color="#586574"/>}
            {layers.source && image && (
              <KonvaImage
                name="blueprint-image"
                image={image}
                width={width}
                height={height}
                opacity={blueprintOpacity}
              />
            )}
            {!readOnlyPresentation && <Rect x={0} y={0} width={width} height={height} stroke="#e3e7ec" strokeWidth={1/stageTransform.scale}/>}
          </Layer>

          {/* Rooms Layer */}
          <Layer>
            {layers.rooms && draft.rooms.filter(room => room.disposition !== 'rejected').map((room) => (
              <Line
                key={room.id}
                points={roomPoints(room.boundary)}
                closed
                fill="rgba(109,40,217,0.04)"
                listening={movingWalls && !isSpaceHeld}
                stroke={selected?.kind === 'room' && selected?.id === room.id ? '#2563eb' : '#a99fd4'}
                strokeWidth={selected?.kind === 'room' && selected?.id === room.id ? 4 / stageTransform.scale : 1 / stageTransform.scale}
                dash={room.disposition === 'rejected' ? [6 / stageTransform.scale, 4 / stageTransform.scale] : undefined}
                onClick={(e) => {
                  e.cancelBubble = true
                  onSelect?.({ kind: 'room', id: room.id })
                }}
                onTap={(e) => {
                  e.cancelBubble = true
                  onSelect?.({ kind: 'room', id: room.id })
                }}
              />
            ))}
          </Layer>

          <Layer listening={false}>
            {layers.rooms && draft.rooms.filter(room=>room.disposition!=='rejected').map(room=>{
              const measurement=roomMeasurements(room.boundary,scaleMeters)
              if(!measurement)return null
              const labels=roomMeasurementLabels(measurement,wallUnit),isSelected=selected?.kind==='room' && selected.id===room.id
              return <Group key={`room-measures-${room.id}`} name={`room-measurements-${room.id}`}>
                {[[room.name || 'Room', -20, 15, 'bold', '#0f2030'], [`${labels.area}${readOnlyPresentation && measurement.rectangular && labels.dimensions && !isSelected ? `\n${labels.dimensions}` : ''}`, 0, 14, 'normal', '#586574']].map(([text, down, size, weight, color]) => <Text key={down} x={measurement.center.x-90/stageTransform.scale} y={measurement.center.y+down/stageTransform.scale} width={180/stageTransform.scale} align="center" text={text} fontSize={size/stageTransform.scale} fontStyle={weight} fontFamily="IBM Plex Sans, sans-serif" lineHeight={1.35} fill={color} stroke="#ffffff" strokeWidth={4/stageTransform.scale} fillAfterStrokeEnabled/>)}
                {isSelected && room.boundary.map((a,i)=>{const b=room.boundary[(i+1)%room.boundary.length];const side={x:(a.x+b.x)/2,y:(a.y+b.y)/2},inward=Math.atan2(measurement.center.y-side.y,measurement.center.x-side.x);return <CanvasLabel key={i} x={side.x+Math.cos(inward)*26/stageTransform.scale} y={side.y+Math.sin(inward)*20/stageTransform.scale} up={8} centered scale={stageTransform.scale} text={formatWallMeasure(Math.hypot(b.x-a.x,b.y-a.y),scaleMeters,wallUnit)}/>})}
              </Group>
            })}
          </Layer>

          {/* Walls Layer */}
          <Layer>
            {layers.walls && draft.walls.filter(wall => wall.disposition !== 'rejected').map((wall) => {
              const wallSelected = isSelected(selected,'wall',wall.id)
              const isRejected = wall.disposition === 'rejected'
              const length = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y)
              const label=wallLabels.get(wall.id)
              const mid = label?.center || wallMidpoint(wall.start, wall.end)
              const dimText = formatWallMeasure(label?.length??length,scaleMeters,wallUnit)
              const highlighted=wallSelected||hoveredWall===wall.id

              return (
                <Group
                  key={wall.id}
                  draggable={Boolean(onUpdateWall) && !multiple && !isShiftHeld && movingWalls && wallSelected && !isSpaceHeld}
                  onMouseEnter={()=>setHoveredWall(wall.id)}
                  onMouseLeave={()=>setHoveredWall(null)}
                  onDragEnd={(e) => {
                    e.cancelBubble = true
                    let dx = e.target.x()
                    let dy = e.target.y()
                    if(preferences.snapping&&!e.evt?.altKey) {
                      const raw={x:wall.start.x+dx,y:wall.start.y+dy}
                      const target=wallPointerTarget(raw,draft.walls,{scale:stageTransform.scale,excludeWallId:wall.id})
                      if(target.snapped){dx=target.point.x-wall.start.x;dy=target.point.y-wall.start.y}
                    }
                    e.target.position({ x: 0, y: 0 })
                    if (onUpdateWall) {
                      onUpdateWall({
                        ...wall,
                        start: {
                          x: wall.start.x + dx,
                          y: wall.start.y + dy,
                        },
                        end: {
                          x: wall.end.x + dx,
                          y: wall.end.y + dy,
                        },
                      },{detach:Boolean(e.evt?.altKey)})
                    }
                  }}
                  onClick={(e) => {
                    e.cancelBubble = true
                    if (tool === 'delete') {
                      onDeleteWall?.(wall.id)
                    } else {
                      onSelect?.({ kind: 'wall', id: wall.id },e)
                    }
                  }}
                  onTap={(e) => {
                    e.cancelBubble = true
                    if (tool === 'delete') {
                      onDeleteWall?.(wall.id)
                    } else {
                      onSelect?.({ kind: 'wall', id: wall.id },e)
                    }
                  }}
                >
                  {!isRejected && layers.wallFootprints && <>
                    {(wallFootprints.get(wall.id)?.footprints||[]).map((poly,i)=><Line key={`body-${i}`}
                      points={roomPoints(poly)} closed fill={highlighted?wallStyle.active:wallStyle.normal}
                      strokeWidth={0} hitStrokeWidth={12/stageTransform.scale} />)}
                    {(wallFootprints.get(wall.id)?.boundary||[]).map((edge,i)=><Line key={`edge-${i}`}
                      points={roomPoints(edge)} stroke={highlighted?wallStyle.active:wallStyle.edge}
                      strokeWidth={1/stageTransform.scale} listening={false} />)}
                  </>}
                  {!isRejected && !layers.wallFootprints && tool === 'draw' &&
                    (wallFootprints.get(wall.id)?.boundary||[]).map((edge,i)=><Line key={`outline-${i}`}
                      points={roomPoints(edge)} stroke={highlighted?wallStyle.active:wallStyle.edge}
                      strokeWidth={wallStyle.edgeWidth/stageTransform.scale} listening={false} />)}

                  {/* Inner Centerline */}
                  <Line
                    points={[wall.start.x, wall.start.y, wall.end.x, wall.end.y]}
                    name={`wall-centerline-${wall.id}`}
                    stroke={isRejected||highlighted&&tool==='delete' ? wallStyle.delete : highlighted ? wallStyle.active : wallStyle.normal}
                    strokeWidth={(highlighted ? wallStyle.activeWidth : wallStyle.width) / stageTransform.scale}
                    hitStrokeWidth={12 / stageTransform.scale}
                    lineCap="butt"
                    dash={isRejected ? [4 / stageTransform.scale, 4 / stageTransform.scale] : []}
                  />

                  {/* Measurements belong to the selected wall, not the editing tool. */}
                  {!isRejected && wallSelected && (
                    <CanvasLabel name={`wall-description-${wall.id}`} {...besideWall(wall,mid,dimText,stageTransform.scale)} up={8} centered scale={stageTransform.scale} text={dimText}/>
                  )}
                </Group>
              )
            })}
            {layers.openings !== false && <OpeningMarks openings={openings} walls={draft.walls} thicknessOf={thicknessOf} scale={stageTransform.scale} pixelsPerMeter={scaleMeters} unit={wallUnit}
              selected={selected} single={!multiple} ready={movingWalls && !isSpaceHeld && !readOnlyPresentation} onSelect={onSelect} onUpdate={onUpdateOpening}/>}
          </Layer>

          {/* Wall Endpoint Handles Layer (when a wall is selected in Move mode) */}
          <Layer>
            {layers.walls && !multiple && selected?.kind === 'wall' && draft.walls
              .filter((wall) => wall.id === selected.id && wall.disposition !== 'rejected')
              .map((wall) => (
                <Group key={`handles-${wall.id}`}>
                  {/* Start Point Handle */}
                  <Circle
                    x={wall.start.x}
                    y={wall.start.y}
                    radius={7 / stageTransform.scale}
                    fill={wallStyle.active}
                    stroke="#ffffff"
                    strokeWidth={2 / stageTransform.scale}
                    draggable={Boolean(onUpdateWall) && movingWalls && !isSpaceHeld}
                    onDragMove={(e) => {
                      e.cancelBubble = true
                      const stage = stageRef.current
                      const point = getSourcePoint(stage)
                      if (!point) return
                      const next = wallPointerTarget(point,draft.walls,{scale:stageTransform.scale,anchor:wall.end,excludeWallId:wall.id,shift:isShiftHeld}).point
                      e.target.position(next)
                    }}
                    onDragEnd={(e) => {
                      e.cancelBubble = true
                      const stage = stageRef.current
                      const point = getSourcePoint(stage)
                      if (!point || !onUpdateWall) return
                      let next = wallPointerTarget(point,draft.walls,{scale:stageTransform.scale,anchor:wall.end,excludeWallId:wall.id,shift:isShiftHeld}).point
                      if (isShiftHeld) {
                        next = constrainPoint(wall.end, next, true)
                      }
                      e.target.position(next)
                      onUpdateWall({ ...wall, start: next },{detach:Boolean(e.evt?.altKey)})
                    }}
                  />

                  {/* End Point Handle */}
                  <Circle
                    x={wall.end.x}
                    y={wall.end.y}
                    radius={7 / stageTransform.scale}
                    fill={wallStyle.active}
                    stroke="#ffffff"
                    strokeWidth={2 / stageTransform.scale}
                    draggable={Boolean(onUpdateWall) && movingWalls && !isSpaceHeld}
                    onDragMove={(e) => {
                      e.cancelBubble = true
                      const stage = stageRef.current
                      const point = getSourcePoint(stage)
                      if (!point) return
                      const next = wallPointerTarget(point,draft.walls,{scale:stageTransform.scale,anchor:wall.start,excludeWallId:wall.id,shift:isShiftHeld}).point
                      e.target.position(next)
                    }}
                    onDragEnd={(e) => {
                      e.cancelBubble = true
                      const stage = stageRef.current
                      const point = getSourcePoint(stage)
                      if (!point || !onUpdateWall) return
                      let next = wallPointerTarget(point,draft.walls,{scale:stageTransform.scale,anchor:wall.start,excludeWallId:wall.id,shift:isShiftHeld}).point
                      if (isShiftHeld) {
                        next = constrainPoint(wall.start, next, true)
                      }
                      e.target.position(next)
                      onUpdateWall({ ...wall, end: next },{detach:Boolean(e.evt?.altKey)})
                    }}
                  />
                </Group>
              ))}
          </Layer>

          {/* Drawing Wall Live Preview Layer */}
          <Layer listening={false}>
            {tool==='draw' && snap.guides?.map((guide,index)=><Line key={`alignment-${index}`}
              points={roomPoints([guide.from,effectivePoint])} stroke={wallStyle.active}
              dash={[4/stageTransform.scale,4/stageTransform.scale]} strokeWidth={1/stageTransform.scale} />)}
            {tool === 'draw' && drawingStart && (
              <Group>
                {/* Live Wall Preview */}
                <Line
                  points={[drawingStart.x, drawingStart.y, effectivePoint.x, effectivePoint.y]}
                  stroke={wallStyle.active}
                  strokeWidth={wallStyle.activeWidth / stageTransform.scale}
                  lineCap="butt"
                />
                <Line
                  points={[drawingStart.x, drawingStart.y, effectivePoint.x, effectivePoint.y]}
                  stroke={wallStyle.active}
                  strokeWidth={wallStyle.activeWidth / stageTransform.scale}
                />
                {/* Start Point Dot */}
                <Circle
                  x={drawingStart.x}
                  y={drawingStart.y}
                  radius={wallStyle.cornerRadius / stageTransform.scale}
                  fill={wallStyle.active}
                  stroke="#ffffff"
                  strokeWidth={2 / stageTransform.scale}
                />
                {/* Dimension label on live wall */}
                {Math.hypot(effectivePoint.x - drawingStart.x, effectivePoint.y - drawingStart.y) > 15 && (
                  <CanvasLabel x={(drawingStart.x + effectivePoint.x) / 2} y={(drawingStart.y + effectivePoint.y) / 2} up={26} centered scale={stageTransform.scale}
                    text={`${formatWallMeasure(
                      Math.hypot(effectivePoint.x - drawingStart.x, effectivePoint.y - drawingStart.y),
                      scaleMeters,
                      wallUnit,
                    )}`}/>
                )}
              </Group>
            )}

            {/* Snapping Indicator Circle */}
            {(tool === 'draw' || tool === 'move') && snap.snapped && (
              <Circle
                x={snap.x}
                y={snap.y}
                radius={wallStyle.cornerRadius / stageTransform.scale}
                stroke={wallStyle.active}
                strokeWidth={2.5 / stageTransform.scale}
                fill={wallStyle.active}
              />
            )}
          </Layer>

          {/* Wiring sits above room fills so its click targets remain reachable. */}
          <Layer listening={false}>
            {checkWiring && sourceSegments.map(s=><Line key={s.id} points={roomPoints(s.points)} stroke="#6b7280" strokeWidth={2/stageTransform.scale} dash={[5/stageTransform.scale,4/stageTransform.scale]} />)}
          </Layer>
          <Layer listening={tool === 'select' && !isSpaceHeld}>
            {(layers.wirings || checkWiring) && (draft.wirings || []).filter((wire) => wire.disposition !== 'rejected' && !wire.suppression_reason).map((wire) => (
              <Group key={wire.id} listening={tool === 'select' && !isSpaceHeld}>
              <Line points={roomPoints(wire.points)} stroke="#fffdf8" strokeWidth={5 / stageTransform.scale} opacity={.8} listening={false} lineCap="round" lineJoin="round" />
              <Line name={`observed-wiring-${wire.id}`} points={roomPoints(wire.points)}
                stroke={isSelected(selected,'wiring',wire.id) ? WIRING_COLORS.selected : selectedNetwork.has(wire.id) ? WIRING_COLORS.connected : wiringAppearance(wire).color}
                strokeWidth={(isSelected(selected,'wiring',wire.id) ? 3.2 : 1.8) / stageTransform.scale}
                hitStrokeWidth={12 / stageTransform.scale}
                lineCap="round" lineJoin="round"
                onClick={(event) => { event.cancelBubble = true; onSelect?.({ kind: 'wiring', id: wire.id },event) }}
                onTap={(event) => { event.cancelBubble = true; onSelect?.({ kind: 'wiring', id: wire.id },event) }}
                dash={wiringAppearance(wire).dash?.map(value => value / stageTransform.scale)} />
              </Group>
            ))}
            {checkWiring && wiringCheck(draft.wirings || [],sourceSegments,draft.symbols,presentations).flatMap(({wire,open})=>open.map(i=><Circle key={`${wire.id}:${i}:open`} x={wire.points[i].x} y={wire.points[i].y} radius={6/stageTransform.scale} stroke="#c94c25" strokeWidth={2/stageTransform.scale} listening={false}/>))}
            {layers.wirings && [...new Map((draft.wirings || []).filter(w=>w.disposition!=='rejected' && !w.suppression_reason)
              .flatMap(w=>(w.junction_attachments || []).map(a=>[a.junction_id,w.points[a.point_index]]))).entries()].map(([id,point])=>
              <Circle key={id} name={`wire-junction-${id}`} x={point.x} y={point.y} radius={3.5/stageTransform.scale}
                fill="#2563eb" stroke="white" strokeWidth={1/stageTransform.scale} listening={false} />)}
          </Layer>

          {/* Symbols Layer */}
          <Layer>
            {layers.symbols && draft.symbols.filter((symbol) => symbol.disposition !== 'rejected').sort((a,b) => Number(a.id===selected?.id)-Number(b.id===selected?.id)).map((symbol) => (
              <Group
                key={symbol.id}
                name={`device-${symbol.id}`}
                x={symbol.center.x}
                y={symbol.center.y}
                draggable={Boolean(onUpdateSymbol) && !multiple && !isShiftHeld && tool === 'select' && !isSpaceHeld}
                onDragStart={(event) => { event.cancelBubble = true; onSelect?.({ kind: 'symbol', id: symbol.id },event) }}
                onDragMove={(event) => {
                  const point = {x: event.target.x(), y: event.target.y()}
                  const target = preferences.snapping ? deviceWallSnap(point, symbol, draft, presentations[symbol.id], 28 / stageTransform.scale) : null
                  setDeviceSnap(target || (preferences.snapping ? findDeviceWireSnap(point, symbol.id, draft.wirings, 12 / stageTransform.scale) : null))
                }}
                onDragEnd={(event) => {
                  event.cancelBubble = true
                  event.target.position(dropDevice(symbol, { x: event.target.x(), y: event.target.y() }))
                  setDeviceSnap(null)
                }}
                onClick={(e) => {
                  e.cancelBubble = true
                  onSelect?.({ kind: 'symbol', id: symbol.id },e)
                }}
                onTap={(e) => {
                  e.cancelBubble = true
                  onSelect?.({ kind: 'symbol', id: symbol.id },e)
                }}
              >
                <Circle name={`device-hit-${symbol.id}`} radius={18 / stageTransform.scale} fill="transparent" />
                {isSelected(selected,'symbol',symbol.id) && !asks?.has(symbol.id) && <Circle radius={18 / stageTransform.scale}
                  fill="#e3edff" stroke="#2563eb" strokeWidth={1.8 / stageTransform.scale} listening={false} />}
                {asks?.has(symbol.id) && <DeviceQuestion scale={stageTransform.scale} selected={isSelected(selected,'symbol',symbol.id)}/>}
                <LegendDeviceGlyph legendId={presentations[symbol.id]?.legendId} family={presentations[symbol.id]?.family || 'unknown'}
                  artworkSrc={presentations[symbol.id]?.artworkSrc} mark={presentations[symbol.id]?.mark} sourceImage={image} sourceBounds={presentations[symbol.id]?.detectionBounds}
                  label={presentations[symbol.id]?.label} color={isSelected(selected,'symbol',symbol.id) ? '#2563eb' : '#af5837'} scale={stageTransform.scale} />
                {asks?.has(symbol.id) && <DeviceQuestionMark scale={stageTransform.scale}/>}
                {flags?.[symbol.id] && <DeviceFlag number={flags[symbol.id]} scale={stageTransform.scale}/>}
                {(layers.names !== false || (selected?.id === symbol.id && !multiple)) && <CanvasLabel x={0} y={0} right={16} up={-9} scale={stageTransform.scale} text={presentations[symbol.id]?.label || 'No type yet'}/>}
              </Group>
            ))}
          </Layer>

          {/* The points of the chosen wire and of the wires joined to it */}
          <Layer listening={tool === 'select' && !isSpaceHeld}>
            {layers.wirings && !multiple && selected?.kind === 'wiring' && (draft.wirings || []).filter(wire => selectedNetwork.has(wire.id)).flatMap(wire => wire.points.map((point,index) => (
              <Circle key={`${wire.id}:${index}`} name={wire.id===selected?.id ? `wiring-point-${index}` : `wiring-point-${wire.id}-${index}`} x={point.x} y={point.y} radius={(wire.id===selected?.id && selected.repairPointIndex===index?9:5) / stageTransform.scale}
                fill={wire.id===selected?.id && selected.repairPointIndex===index?'#f59d42':wire.id===selected?.id ? WIRING_COLORS.selected : WIRING_COLORS.connected} stroke={wire.id===selected?.id && selected.repairPointIndex===index?'#c94c25':'white'} strokeWidth={(wire.id===selected?.id && selected.repairPointIndex===index?3:1) / stageTransform.scale}
                hitStrokeWidth={18 / stageTransform.scale} draggable={Boolean(onMoveWirePoint) && tool === 'select' && !isSpaceHeld}
                onMouseDown={event => { event.cancelBubble = true }}
                onTouchStart={event => { event.cancelBubble = true }}
                onClick={(event) => { event.cancelBubble = true }}
                onDragStart={(event) => { event.cancelBubble = true; setPendingWireTarget(null); wireDrag.current = {target: event.target, point, cancelled: false} }}
                onDragMove={(event) => {
                  if (wireDrag.current?.cancelled) return
                  const next = {x: event.target.x(), y: event.target.y()}
                  const target = preferences.snapping ? findWireEndpointSnap(next, wire.id, index, draft, presentations, snapThreshold) : null
                  setWireDeviceSnap(target)
                  if (target) event.target.position(target.point)
                }}
                onDragEnd={(event) => {
                  const cancelled = wireDrag.current?.cancelled
                  wireDrag.current = null
                  setWireDeviceSnap(null)
                  const next = { x: event.target.x(), y: event.target.y() }
                  const choices = cancelled || !preferences.snapping ? [] : findWireEndpointTargets(next, wire.id, index, draft, presentations, snapThreshold)
                  event.target.position(point)
                  if (cancelled) return
                  if (choices.length > 1) {
                    setPendingWireTarget({draft,session:editingSession,tool,wireId:wire.id,selectionId:selected?.id,index,choices})
                    return
                  }
                  const target = choices[0]
                  if (target) onMoveWirePoint?.(wire.id,index,target.point,target)
                  else onMoveWirePoint?.(wire.id,index,next)
                }} />
            )))}
          </Layer>
          <Layer listening={false}>{route?.steps.map((step,index)=><Line key={`route-${index}`} name="device-route" points={roomPoints(step.points)} stroke={WIRING_COLORS.connected} strokeWidth={4/stageTransform.scale} lineCap="round" lineJoin="round"/>)}{layers.wirings && (draft.wirings || []).filter(wire=>wire.disposition!=='rejected' && !wire.suppression_reason && isSelected(selected,'wiring',wire.id)).map(wire=>{
            const measure=wirePlanMeasure(wire,scaleMeters)
            return measure && <Group key={wire.id} x={measure.point.x} y={measure.point.y}><Rect x={-(measure.label.length*4+10)/stageTransform.scale} y={-34/stageTransform.scale} width={(measure.label.length*8+20)/stageTransform.scale} height={27/stageTransform.scale} cornerRadius={4/stageTransform.scale} fill="#fff4ed" stroke="#e65e2c" strokeWidth={1/stageTransform.scale}/><CanvasLabel x={0} y={0} up={28} centered scale={stageTransform.scale} text={measure.label} color="#8c2e13"/></Group>
          })}</Layer>
          {/* Room Handles (when room selected) */}
          <Layer>
            {layers.rooms && selected?.kind === 'room' && onUpdateRoom && draft.rooms
              .filter((room) => room.id === selected.id && room.disposition !== 'rejected' && tool !== 'pan' && !isSpaceHeld)
              .flatMap((room) => room.boundary.map((point, index) => (
                <Circle
                  key={`${room.id}-handle-${index}`}
                  x={point.x}
                  y={point.y}
                  radius={7 / stageTransform.scale}
                  fill="#ffffff"
                  stroke="#7c3aed"
                  strokeWidth={2 / stageTransform.scale}
                  draggable
                  onDragEnd={(event) => {
                    const next = {
                      x: Math.max(0, Math.min(width, Math.round(event.target.x()))),
                      y: Math.max(0, Math.min(height, Math.round(event.target.y()))),
                    }
                    event.target.position(next)
                    onUpdateRoom({
                      ...room,
                      boundary: room.boundary.map((item, i) => i === index ? next : item),
                    })
                  }}
                />
              )))}
          </Layer>
          {/* Top hit surface prevents ROI selection from changing review items. */}
          <Layer listening={false}>
            {tool==='wire' && wireVertices.length>1 && <Line name="wire-committed-preview" points={roomPoints(wireVertices.map(v=>v.point))}
              stroke="#ff7a45" strokeWidth={2/stageTransform.scale} lineCap="round" lineJoin="round" />}
            {layers.dimensions && <CanvasMeasurements walls={draft.walls} scale={stageTransform.scale} pixelsPerMeter={scaleMeters} unit={wallUnit} />}
          </Layer>
          <Layer>
            {wireSnapPreview && <Group listening={false}>
              <Circle name="wire-device-magnet" x={wireSnapPreview.point.x} y={wireSnapPreview.point.y}
                radius={12 / stageTransform.scale} stroke="#13816c" fill="#13816c20" strokeWidth={2 / stageTransform.scale} />
              <CanvasLabel name="wire-target-label" x={wireSnapPreview.point.x} y={wireSnapPreview.point.y} right={16} up={22} scale={stageTransform.scale} color="#116c5c"
                text={`${activeWireTarget ? 'Choose' : 'Let go to connect'}: ${wiringTargetLabel(wireSnapPreview,presentations)}`}/>
            </Group>}
            {tool === 'place-device' && <Rect name="device-place-hit" x={0} y={0} width={width} height={height}
              fill="rgba(0,0,0,0.001)" onMouseLeave={() => setPlacementPointer(null)} />}
            {ghost && placementPointer && <Group name="device-placement-preview"
              x={placementPointer.x} y={placementPointer.y} opacity={.7} listening={false}>
              <LegendDeviceGlyph legendId={ghost.legendId} artworkSrc={ghost.artworkSrc} mark={ghost.mark} color="#13816c" scale={stageTransform.scale} />
            </Group>}
            {tool === 'select' && deviceSnap && <Group listening={false}>
              <Circle name="device-wire-snap-preview" x={deviceSnap.point.x} y={deviceSnap.point.y}
                radius={10 / stageTransform.scale} stroke="#13816c" strokeWidth={2 / stageTransform.scale} />
              <CanvasLabel x={deviceSnap.point.x} y={deviceSnap.point.y} right={14} up={22} scale={stageTransform.scale} color="#116c5c"
                text={deviceSnap.kind === 'wall' ? 'Let go to put it on the wall' : 'Let go to join the end of the wire'}/>
            </Group>}
            {tool === 'draw' && <Rect name="wall-draw-hit" x={0} y={0} width={width} height={height}
              fill="rgba(0,0,0,0.001)" />}
            {tool === 'wire' && <Rect name="wiring-draw-hit" x={0} y={0} width={width} height={height}
              fill="rgba(0,0,0,0.001)" />}
            {tool === 'wire' && drawingStart && <Line name="wiring-draw-preview"
              points={[drawingStart.x, drawingStart.y, effectivePoint.x, effectivePoint.y]}
              listening={false} stroke={wiringAppearance({ installation_method: drawingWireMethod }).color}
              strokeWidth={2 / stageTransform.scale}
              dash={drawingWireMethod === 'concealed_under_floor' ? [8 / stageTransform.scale, 5 / stageTransform.scale] : undefined} />}
            {tool === 'wire' && snap.snapped && <>
              <Circle name="wiring-magnet" x={snap.x} y={snap.y} radius={8 / stageTransform.scale}
                stroke="#13816c" fill="#13816c20" strokeWidth={2 / stageTransform.scale} listening={false} />
              <CanvasLabel x={snap.x} y={snap.y} right={12} up={22} scale={stageTransform.scale} color="#116c5c" text={snap.kind === 'device' ? 'On the device' : 'On the wire'}/>
            </>}
            {tool === 'wire' && snap.ambiguous && <CanvasLabel x={mousePos.x} y={mousePos.y} right={12} up={22} scale={stageTransform.scale} color="#9a3d1e" text="Several wires meet here. Click along the one you mean."/>}
            {tool === 'opening' && placementPointer && <OpeningGhost place={openingPlace} point={placementPointer} thickness={openingPlace ? thicknessOf(draft.walls.find(wall => wall.id === openingPlace.wallId)) : 0} scale={stageTransform.scale} pixelsPerMeter={scaleMeters} unit={wallUnit}/>}
            {['room', 'move', 'opening'].includes(tool) && <Rect name={`${tool}-hit`} x={0} y={0} width={width} height={height} fill="rgba(0,0,0,0.001)"/>}
            {tool === 'room' && regionAnchor && (() => {
              const size = { width: Math.abs(effectivePoint.x - regionAnchor.x), height: Math.abs(effectivePoint.y - regionAnchor.y) }, corner = { x: Math.min(effectivePoint.x, regionAnchor.x), y: Math.min(effectivePoint.y, regionAnchor.y) }
              return <><Rect name="room-draw-preview" {...corner} {...size} listening={false} fill="rgba(37,99,235,0.08)" stroke="#2563eb" strokeWidth={2 / stageTransform.scale} dash={[7 / stageTransform.scale, 5 / stageTransform.scale]}/>
                <CanvasLabel name="room-draw-size" x={corner.x} y={corner.y} right={8} up={-8} scale={stageTransform.scale} text={`${formatWallMeasure(size.width, scaleMeters, wallUnit)} × ${formatWallMeasure(size.height, scaleMeters, wallUnit)}`}/></>
            })()}
            {mark && pointing && <Group name="keyboard-mark" {...effectivePoint} listening={false}>{[[-14, 0, 14, 0], [0, -14, 0, 14]].map(line => <Line key={line.join()} points={line.map(value => value / stageTransform.scale)} stroke="#c94e28" strokeWidth={2 / stageTransform.scale}/>)}<Circle radius={7 / stageTransform.scale} stroke="#c94e28" strokeWidth={2 / stageTransform.scale}/></Group>}
            {tool === 'region' && <Rect name="drawing-region-hit" x={0} y={0} width={width} height={height}
              fill="rgba(0,0,0,0.001)" />}
            {(analysisRegion || (tool === 'region' && regionAnchor)) && (() => {
              const region = tool === 'region' && regionAnchor
                ? drawingRegionFromPoints(regionAnchor, mousePos, width, height) : analysisRegion
              return region && <Rect name="drawing-region-outline" {...region} listening={false}
                stroke="#0284c7" strokeWidth={2 / stageTransform.scale}
                fill="rgba(2,132,199,0.08)" dash={[8 / stageTransform.scale, 5 / stageTransform.scale]} />
            })()}
          </Layer>
          {tool==='ruler' && <Layer>
            <Rect x={0} y={0} width={width} height={height} fill="rgba(0,0,0,0.001)"/>
            {(rulerState?.image===image || savedRuler) && <RulerOverlay points={ruler.points} pixelsPerMeter={scaleMeters} scale={stageTransform.scale} width={width} height={height}
              disabled={rulerStatus?.status==='saving'} measuring={Boolean(regionAnchor)} place={measureAt} onChange={points=>setRulerState({...ruler,points})}/>}
          </Layer>}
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
        <HintButton onClick={stopTool}>Stop</HintButton>
      </> }}>
        <Pill label="Zoom"><PillButton icon="minus" label="Zoom out" onClick={() => handleZoomStep(0.833)}/><PillButton icon="plus" label="Zoom in" onClick={() => handleZoomStep(1.2)}/><PillButton label="Fit the drawing" onClick={handleFit}>Fit</PillButton><span className="min-w-12 pr-2.5 text-center text-[15px] text-muted-foreground tabular-nums @max-[900px]/ed:hidden">{Math.round(stageTransform.scale * 100)}%</span></Pill>
        {task && <Pill label="Scale"><PillButton label={task.label} data-scale-button aria-haspopup="dialog" aria-expanded={scalePanelOpen} onClick={() => onOpenScale(task.action)}>{task.label}</PillButton></Pill>}
      </BottomBar>}
    </section>
  )
}
