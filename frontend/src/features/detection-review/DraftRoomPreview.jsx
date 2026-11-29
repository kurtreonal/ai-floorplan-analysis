import {selectionItems} from './workspaceSelection.js'
import { useMemo, useRef,useEffect,useCallback } from 'react'
import { Viewer3DCanvas } from '../viewer-3d/Viewer3DCanvas.jsx'
import { Viewer3DErrorBoundary } from '../viewer-3d/Viewer3DErrorBoundary.jsx'
import { buildDraftRoomScene } from './draftRoomScene.js'
import { Button } from '../../components/ui/button.jsx'
import { Settings2 } from 'lucide-react'
import './planInformation.css'
import { clampDevicePoint } from './devicePresentation.js'
import { findWireEndpointSnap, findWireEndpointTargets } from './wirePathSnap.js'
import { useUserPreferences } from '../settings/useUserPreferences.js'
import { useSpatialDrawing } from '../viewer-3d/useSpatialDrawing.js'
import {devicePlacement} from '../viewer-3d/devicePlacement.js'
import {studioBounds} from '../viewer-3d/studioBounds.js'

function itemFocus(scene, target, product = false) {
  if (!scene || !target) return null
  const unit = scene.unitsPerMeter ?? 1
  if (target.kind !== 'symbol') {
    const collection = { wiring: 'draftWires', wall: 'walls', room: 'rooms' }[target.kind]
    const item = scene[collection]?.find(value => value.id === target.id)
    if (!item) return null
    if (product && target.kind === 'wiring') return { point: item.points[0], distance: 3 * unit }
    const framed = target.kind === 'wiring' ? { ...item, points: [...item.points, ...item.segments.flatMap(segment => [segment.start, segment.end])] } : item
    const bounds = studioBounds({ [collection]: [framed] })
    return { point: bounds.target, distance: Math.max(unit, bounds.extent) * 1.4 }
  }
  const symbol = scene.symbols.find(value => value.id === target.id)
  if (!symbol) return null
  const family = symbol.presentation?.family || 'unknown'
  const placement = devicePlacement(symbol, scene, family)
  const normal = [Math.sin(placement.rotation), Math.cos(placement.rotation)]
  return { point: placement.position, distance: (['linear-light', 'troffer'].includes(family) ? 2 : family === 'panel' ? 1.4 : product ? .75 : .85) * unit,
    approach: placement.mount === 'wall' ? [normal[0] * 1.1 + normal[1] * .18, .18, normal[1] * 1.1 - normal[0] * .18] : placement.mount === 'ceiling' ? [.8, -.7, .8] : [1, .8, 1] }
}

export function DraftRoomPreview({ draft, layers, width, height, projectId, presentations, selected, focusRequest = null, onSelect, onUpdateSymbol, onMoveWirePoint, navigationMode, routingContext, visibleRoomId = null,bom,productOverrides,onShowcaseChange,onEditProduct,productEditorOpen,onInspectItem,productEditTarget,
  onAddWire,onAddWall,onDrawingPendingChange,onToolChange,onOpenMeasurements,editingSession=0,setupRevision=0,drawingWireMethod='unknown',drawingDisabled=false }) {
  const { preferences } = useUserPreferences()
  const controlsRef = useRef(null)
  const viewportRef = useRef(null)
  const wallHeight=routingContext?.ceiling_height_meters ?? 3
  const longSideMeters=40 // Legacy preview framing only; never a scale input.
  const confirmedScale=routingContext?.pixels_per_meter
  const measuredLength=Number.isFinite(confirmedScale)&&confirmedScale>0 ? Math.max(width,height)/confirmedScale : null
  const result = useMemo(() => {
    try {
      const scene = buildDraftRoomScene({...draft, rooms:draft.rooms.filter(room => layers.rooms && room.id === visibleRoomId)}, width, height, wallHeight * 10 / (measuredLength??longSideMeters), presentations,
        { longSideMeters, pixelsPerMeter:confirmedScale, floorElevationMeters:routingContext?.floor_elevation_meters,
          serviceHeightAboveFloor:routingContext?.service_height_above_floor_meters,mountingDefaults:routingContext?.mounting_defaults,
          automaticHeights:routingContext?.height_mode==='automatic',
          planningMountingHeights:routingContext?.mounting_defaults })
      return { scene: { ...scene, walls: layers?.walls === false ? [] : scene.walls,
        roofRooms: scene.rooms, rooms: layers?.rooms === false ? [] : scene.rooms, symbols: layers?.symbols === false ? [] : scene.symbols,
        draftWires: layers?.wirings === false ? [] : scene.draftWires } }
    }
    catch (error) { return { error: error.message } }
  }, [draft, layers, width, height, wallHeight, longSideMeters, presentations, routingContext,measuredLength,confirmedScale,visibleRoomId])
  const drawing=useSpatialDrawing({tool:navigationMode,scene:result.scene,draft,context:routingContext,presentations,
    method:drawingWireMethod,editingSession,onAddWire,onAddWall,onPendingChange:onDrawingPendingChange,onToolChange,
    snapping:preferences.snapping,disabled:drawingDisabled,setupRevision})
  const unmeasuredDevices = new Set(result.scene?.draftWires.flatMap(w => w.unmeasuredDeviceIds) || [])
  const focusedProduct=useRef({key:null,point:null,last:null})
  const focusedListItem=useRef({request:null,point:null,last:null})
  const productPoint=useMemo(()=>itemFocus(result.scene,productEditTarget,true),[result.scene,productEditTarget])
  const listPoint=useMemo(()=>itemFocus(result.scene,focusRequest),[result.scene,focusRequest])
  const focusProduct=useCallback(ready=>{
    if(ready===false){focusedProduct.current.last=null;focusedListItem.current.last=null;return}
    const current=focusedProduct.current,controls=controlsRef.current
    if(current.key && current.point?.point && controls?.focus && current.last!==current.key){controls.focus(current.point.point,current.point.distance,current.point.approach);current.last=current.key}
    const list=focusedListItem.current
    if(!current.key && list.request && list.point?.point && controls?.focus && list.last!==list.request){
      const viewport=viewportRef.current?.querySelector('.viewer-3d-canvas')?.getBoundingClientRect()
      const framing=list.request.kind!=='symbol' && viewport?.width>0 ? Math.max(1,viewport.height/viewport.width):1
      controls.focus(list.point.point,list.point.distance*framing,list.point.approach);list.last=list.request
    }
  },[])
  useEffect(()=>{
    focusedProduct.current.key=productEditTarget?.id || null
    focusedProduct.current.point=productPoint
    if(!productEditTarget)focusedProduct.current.last=null
    focusProduct()
  },[productEditTarget,productPoint,focusProduct])
  useEffect(()=>{
    focusedListItem.current.request=focusRequest
    focusedListItem.current.point=listPoint
    focusProduct()
  },[focusRequest,listPoint,focusProduct])
  return <section ref={viewportRef} aria-label="Unfinished room preview">
    <div className="studio-preview-overlay">
    <details className="studio-preview-dimensions"><summary><Settings2 size={16} aria-hidden="true" />3D settings</summary>
      <p>Preview dimensions are illustrative unless a confirmed scale and saved elevations are available. They do not approve or calibrate this plan.</p>
      {unmeasuredDevices.size>0 && <p role="note">Unresolved vertical connections remain excluded. Resolve them in Plan measurements or the item inspector.</p>}
      <p>Ceiling height: {wallHeight} mtrs {routingContext?.height_mode==='automatic' ? '· planning default':'· custom / illustrative'}</p>
      <Button variant="outline" onClick={onOpenMeasurements}>Plan measurements</Button>
      {measuredLength!=null&&<p>{routingContext?.estimated ? 'Estimated measurement basis is active.' : routingContext?.measurement_state==='known_reference' ? 'Known-reference scale is active.':'Source-sheet scale is active.'} Per-wall dimensions override illustrative defaults.</p>}
      <p>Dimensions and route heights come from Plan measurements. Roof cover and equipment sizes remain illustrative.</p>
    </details>
    {(routingContext?.estimated || routingContext?.height_basis==='assumed' || measuredLength==null) && <small className="measurement-basis" role="status">{measuredLength==null ? 'Illustrative preview':'Estimated · planning assumptions'}</small>}
    </div>
    {result.error ? <p role="alert">{result.error}</p> : !drawing.active && !drawing.keepCanvas && result.scene.rooms.length === 0 && result.scene.walls.length === 0 && result.scene.symbols.length === 0 && result.scene.draftWires.length === 0 ? <p>No geometry yet. Return to 2D to add walls, devices or wiring.</p> :
      <Viewer3DErrorBoundary projectId={projectId} title="Draft 3D preview unavailable">
        <Viewer3DCanvas scene={result.scene} controlsRef={controlsRef} projectLabel={`VED project ${projectId}`}
          bom={bom} productOverrides={productOverrides} selectedItems={selectionItems(selected)}
          onControlsReady={focusProduct}
          onEditProduct={onEditProduct} productEditorOpen={productEditorOpen} onInspectItem={onInspectItem}
          onShowcaseChange={onShowcaseChange}
          estimated={Boolean(routingContext?.estimated || routingContext?.height_basis==='assumed' || measuredLength==null)}
          drawing={drawing} floorElevation={routingContext?.floor_elevation_meters}
          selectedWireId={selected?.kind === 'wiring' ? selected.id : null}
          selectedWallId={selected?.kind === 'wall' ? selected.id : null}
          onSelectWire={(id,event) => onSelect?.({ kind: 'wiring', id },event)}
          presentations={presentations}
          onFindWireDeviceSnap={(id,index,point,distanceToSymbol,threshold,distanceToPath,allTargets=false) =>
            preferences.snapping ? (allTargets ? findWireEndpointTargets : findWireEndpointSnap)(point,id,index,draft,presentations,threshold,distanceToSymbol,distanceToPath) : allTargets ? [] : null}
          onMoveWirePoint={navigationMode === 'pan' || !onMoveWirePoint ? undefined : (id,index,point,snap) => {
            const sourcePoint = { x: point.x / result.scene.sourceScale, y: point.y / result.scene.sourceScale }
            if (snap) onMoveWirePoint(id,index,snap.point,snap)
            else onMoveWirePoint(id,index,sourcePoint)
          }}
          selectedSymbolId={selected?.kind === 'symbol' ? selected.id : null} navigationMode={navigationMode}
          onSelectSymbol={(id,event) => onSelect?.({ kind: 'symbol', id },event)}
          onSelectWall={(id,event)=>onSelect?.({kind:'wall',id},event)}
          onMoveSymbol={navigationMode === 'pan' || !onUpdateSymbol ? undefined : (id, point) => {
            const symbol = draft.symbols.find((item) => item.id === id)
            const center = clampDevicePoint({ x: point.x / result.scene.sourceScale, y: point.y / result.scene.sourceScale }, width, height)
            if (symbol && center) onUpdateSymbol?.({ ...symbol, center,
              ...(Number.isFinite(point.mountingHeight) ? { mounting_height_meters: point.mountingHeight,
                mounting_reference: 'device_center', mounting_height_source: 'designer',
                mounting_wall_id: point.mountingWallId || null } : {}) })
          }} />
      </Viewer3DErrorBoundary>}
    {result.scene?.invalidSymbolCount > 0 && <p role="alert">{result.scene.invalidSymbolCount} invalid device positions omitted. Correct them in the inspector.</p>}
    {result.scene?.invalidWiringCount > 0 && <p role="alert">{result.scene.invalidWiringCount} invalid wiring traces omitted. Correct their points in the inspector.</p>}
  </section>
}
