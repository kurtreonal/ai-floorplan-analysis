import { useMemo } from 'react'
import { Circle, Group, Layer, Line, Rect } from 'react-konva'
import { CanvasLabel } from '../CanvasLabel.jsx'
import { drawingBounds } from '../detectionCanvasGeometry.js'
import { wirePlanMeasure } from '../wireLength.js'
import { findWireEndpointSnap, findWireEndpointTargets } from '../wirePathSnap.js'
import { WIRING_COLORS, wiringAppearance } from '../wiringAppearance.js'
import { wiringCheck } from '../wiringCheck.js'
import { isSelected } from '../workspaceSelection.js'
import { roomPoints } from './canvasPoints.js'
import { homerunLanes, homerunWires, labelPlace, lanePoints } from './homerunLanes.js'

/** The wires. They sit above the room fills so they stay easy to click. */
export function WireLayer({
  checkWiring, sourceSegments, scale, tool, isSpaceHeld, layers, draft, selected, selectedNetwork, onSelect,
  presentations, scaleMeters, route,
}) {
  const homeruns = useMemo(() => homerunWires({ symbols: draft.symbols || [], wirings: draft.wirings || [] }, presentations), [draft.symbols, draft.wirings, presentations])
  const lanes = useMemo(() => homerunLanes(homeruns), [homeruns])
  // A chosen wire lies on its real points, where its handles are, and so does the way of a chosen device.
  const inPlace = wire => isSelected(selected,'wiring',wire.id) || Boolean(route?.steps.some(step => step.wire === wire.id))
  const pointsOf = wire => roomPoints(lanes.has(wire.id) && !inPlace(wire) ? lanePoints(wire, lanes.get(wire.id), scale) : wire.points)
  return (
    <>
      <Layer listening={false}>
        {checkWiring && sourceSegments.map(s=><Line key={s.id} points={roomPoints(s.points)} stroke="#6b7280" strokeWidth={2/scale} dash={[5/scale,4/scale]} />)}
      </Layer>
      <Layer listening={tool === 'select' && !isSpaceHeld}>
        {(layers.wirings || checkWiring) && (draft.wirings || []).filter((wire) => wire.disposition !== 'rejected' && !wire.suppression_reason).map((wire) => (
          <Group key={wire.id} listening={tool === 'select' && !isSpaceHeld}>
          <Line points={pointsOf(wire)} stroke="#fffdf8" strokeWidth={(lanes.has(wire.id) ? 6 : 5) / scale} opacity={.8} listening={false} lineCap="round" lineJoin="round" />
          <Line name={`observed-wiring-${wire.id}`} points={pointsOf(wire)}
            stroke={isSelected(selected,'wiring',wire.id) ? WIRING_COLORS.selected : selectedNetwork.has(wire.id) ? WIRING_COLORS.connected : wiringAppearance(wire).color}
            strokeWidth={(isSelected(selected,'wiring',wire.id) ? 3.6 : lanes.has(wire.id) ? 3 : 1.8) / scale}
            hitStrokeWidth={12 / scale}
            lineCap="round" lineJoin="round"
            onClick={(event) => { event.cancelBubble = true; onSelect?.({ kind: 'wiring', id: wire.id },event) }}
            onTap={(event) => { event.cancelBubble = true; onSelect?.({ kind: 'wiring', id: wire.id },event) }}
            dash={wiringAppearance(wire).dash?.map(value => value / scale)} />
          </Group>
        ))}
        {checkWiring && wiringCheck(draft.wirings || [],sourceSegments,draft.symbols,presentations).flatMap(({wire,open})=>open.map(i=><Circle key={`${wire.id}:${i}:open`} x={wire.points[i].x} y={wire.points[i].y} radius={6/scale} stroke="#c94c25" strokeWidth={2/scale} listening={false}/>))}
        {layers.wirings && [...new Map((draft.wirings || []).filter(w=>w.disposition!=='rejected' && !w.suppression_reason)
          .flatMap(w=>(w.junction_attachments || []).map(a=>[a.junction_id,w.points[a.point_index]]))).entries()].map(([id,point])=>
          <Circle key={id} name={`wire-junction-${id}`} x={point.x} y={point.y} radius={3.5/scale}
            fill="#2563eb" stroke="white" strokeWidth={1/scale} listening={false} />)}
        {layers.wirings && layers.dimensions && scaleMeters > 0 && homeruns.filter(wire => !isSelected(selected,'wiring',wire.id)).map(wire => <CanvasLabel key={wire.id} name={`homerun-length-${wire.id}`}
          {...labelPlace(wire, lanes.get(wire.id))} right={6} up={18} scale={scale} text={`${wirePlanMeasure(wire, scaleMeters).length.toFixed(1)} m`} size={13} color={wiringAppearance(wire).color}/>)}
      </Layer>
    </>
  )
}

/** Where wires go through to other floors. On top of the devices, so that the names stay readable. */
export function FloorPassages({ passages = [], layers, draft, scale, width, height }) {
  // Near the right edge of the drawing, the name stands left of its mark.
  const edge = useMemo(() => { const { x, width: wide } = drawingBounds(draft, width, height); return x + wide * .65 }, [draft, width, height])
  return <Layer listening={false}>
    {layers.wirings && passages.map(({ x, y, text }) => <Group key={`${x}:${y}`} name="floor-passage" x={x} y={y}>
      <Circle radius={9/scale} fill="#ffffff" stroke="#c94e28" strokeWidth={2.5/scale}/><Circle radius={3.5/scale} fill="#c94e28"/>
      <CanvasLabel x={0} y={0} right={13} up={7} before={x > edge} scale={scale} text={text} color="#9c3512"/></Group>)}
  </Layer>
}

/** The points of the chosen wire and of the wires joined to it, with its length and the route of a device. */
export function WirePoints({
  tool, isSpaceHeld, layers, multiple, selected, draft, selectedNetwork, scale, onMoveWirePoint,
  setPendingWireTarget, wireDrag, preferences, presentations, snapThreshold, setWireDeviceSnap, editingSession,
  route, scaleMeters,
}) {
  return (
    <>
      <Layer listening={tool === 'select' && !isSpaceHeld}>
        {layers.wirings && !multiple && selected?.kind === 'wiring' && (draft.wirings || []).filter(wire => selectedNetwork.has(wire.id)).flatMap(wire => wire.points.map((point,index) => (
          <Circle key={`${wire.id}:${index}`} name={wire.id===selected?.id ? `wiring-point-${index}` : `wiring-point-${wire.id}-${index}`} x={point.x} y={point.y} radius={(wire.id===selected?.id && selected.repairPointIndex===index?9:5) / scale}
            fill={wire.id===selected?.id && selected.repairPointIndex===index?'#f59d42':wire.id===selected?.id ? WIRING_COLORS.selected : WIRING_COLORS.connected} stroke={wire.id===selected?.id && selected.repairPointIndex===index?'#c94c25':'white'} strokeWidth={(wire.id===selected?.id && selected.repairPointIndex===index?3:1) / scale}
            hitStrokeWidth={18 / scale} draggable={Boolean(onMoveWirePoint) && tool === 'select' && !isSpaceHeld}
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
      <Layer listening={false}>{route?.steps.map((step,index)=><Line key={`route-${index}`} name="device-route" points={roomPoints(step.points)} stroke={WIRING_COLORS.connected} strokeWidth={4/scale} lineCap="round" lineJoin="round"/>)}{layers.wirings && (draft.wirings || []).filter(wire=>wire.disposition!=='rejected' && !wire.suppression_reason && isSelected(selected,'wiring',wire.id)).map(wire=>{
        const measure=wirePlanMeasure(wire,scaleMeters)
        return measure && <Group key={wire.id} x={measure.point.x} y={measure.point.y}><Rect x={-(measure.label.length*4+10)/scale} y={-34/scale} width={(measure.label.length*8+20)/scale} height={27/scale} cornerRadius={4/scale} fill="#fff4ed" stroke="#e65e2c" strokeWidth={1/scale}/><CanvasLabel x={0} y={0} up={28} centered scale={scale} text={measure.label} color="#8c2e13"/></Group>
      })}</Layer>
    </>
  )
}
