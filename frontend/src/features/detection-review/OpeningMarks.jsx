import { useState } from 'react'
import { Circle, Group, Line } from 'react-konva'
import { doorSwing, openingCenter, openingWall, openingWidth, placeOpening, pullOpening } from '../../geometry/openings.js'
import { CanvasLabel } from './CanvasLabel.jsx'
import { formatWallMeasure } from './wallMeasurements.js'
import { isSuggestion } from './openingSuggestions.js'
import { isSelected } from './workspaceSelection.js'

const INK = '#0f172a', SUGGESTED = '#c2410c', CHOSEN = '#2563eb', PAPER = '#ffffff'
const flat = points => points.flatMap(point => [point.x, point.y])

/** One door or window as plans draw it: a gap in the wall, then the leaf with its swing or the glass. */
export function OpeningMark({ opening, thickness, scale, color = INK }) {
  const [a, b] = opening.points, width = openingWidth(opening) || 1, across = { x: -(b.y - a.y) / width, y: (b.x - a.x) / width }
  const half = Math.max(thickness, 8 / scale) / 2, side = (point, by) => ({ x: point.x + across.x * by, y: point.y + across.y * by }), line = { stroke: color, listening: false }
  const door = opening.kind === 'door' && doorSwing(opening)
  return <>
    <Line points={flat([side(a, half), side(b, half), side(b, -half), side(a, -half)])} closed fill={PAPER} hitStrokeWidth={14 / scale} stroke={PAPER} strokeWidth={1 / scale}/>
    {[a, b].map((end, index) => <Line key={index} {...line} points={flat([side(end, half), side(end, -half)])} strokeWidth={2 / scale}/>)}
    {door ? <>
      <Line name="door-leaf" {...line} points={flat([door.hinge, door.leaf])} strokeWidth={2.5 / scale}/>
      <Line {...line} points={flat(door.arc)} strokeWidth={1 / scale}/>
    </> : [half, 0, -half].map(by => <Line key={by} {...line} points={flat([side(a, by), side(b, by)])} strokeWidth={(by ? 1.5 : 1) / scale}/>)}
  </>
}

/** All doors and windows on the plan. They lie over the walls and never change the original drawing. */
export function OpeningMarks({ openings, walls, thicknessOf, scale, pixelsPerMeter, unit, selected, single, ready, onSelect, onUpdate }) {
  const [moving, setMoving] = useState(null)
  const shown = openings.filter(opening => opening.disposition !== 'rejected').map(opening => moving?.id === opening.id ? moving : opening)
  const pointer = event => event.target.getStage().getRelativePointerPosition()
  const drag = (opening, change) => ({
    draggable: Boolean(onUpdate) && ready,
    onDragMove: event => { event.cancelBubble = true; const next = change(pointer(event)); event.target.position(event.target.attrs.home || { x: 0, y: 0 }); if (next) setMoving(next) },
    onDragEnd: event => { event.cancelBubble = true; event.target.position(event.target.attrs.home || { x: 0, y: 0 }); setMoving(null); if (moving?.id === opening.id) onUpdate(moving) },
  })
  return shown.map(opening => {
    const wall = openingWall(opening, walls), chosen = isSelected(selected, 'opening', opening.id), middle = openingCenter(opening), original = openings.find(item => item.id === opening.id)
    const pick = event => { event.cancelBubble = true; onSelect?.({ kind: 'opening', id: opening.id }) }
    const move = point => { const place = placeOpening(point, openingWidth(original), { walls, openings, exceptId: opening.id, reach: 40 / scale }) || placeOpening(point, openingWidth(original), { walls, openings, exceptId: opening.id, wallId: wall?.id }); return place?.points && { ...opening, points: place.points } }
    return <Group key={opening.id}>
      <Group name={`opening-${opening.id}`} listening={ready} onClick={pick} onTap={pick} {...drag(opening, move)} onDragStart={pick}>
        <OpeningMark opening={opening} thickness={wall ? thicknessOf(wall) : 0} scale={scale} color={chosen ? CHOSEN : isSuggestion(opening) ? SUGGESTED : INK}/>
      </Group>
      {chosen && single && <CanvasLabel x={middle.x} y={middle.y} up={30} centered scale={scale} text={formatWallMeasure(openingWidth(opening), pixelsPerMeter, unit)}/>}
      {chosen && single && onUpdate && wall && opening.points.slice(0, 2).map((end, index) => <Circle key={index} name={`opening-end-${index}`} x={end.x} y={end.y} home={end} radius={6 / scale} fill={CHOSEN} stroke={PAPER} strokeWidth={2 / scale} hitStrokeWidth={14 / scale}
        {...drag(opening, point => pullOpening(opening, index, point, { walls, openings, least: 4 / scale }))}/>)}
    </Group>
  })
}

/** Where the next door or window goes, before the click. */
export function OpeningGhost({ place, point, thickness, scale, pixelsPerMeter, unit }) {
  if (!place?.points) return place?.problem ? <CanvasLabel x={point.x} y={point.y} right={14} up={24} scale={scale} color="#9a3d1e" text={place.problem}/> : null
  const { opening } = place, middle = openingCenter(opening)
  return <Group name="opening-preview" listening={false} opacity={.85}>
    <OpeningMark opening={opening} thickness={thickness} scale={scale} color="#13816c"/>
    <CanvasLabel x={middle.x} y={middle.y} up={30} centered scale={scale} color="#116c5c" text={formatWallMeasure(openingWidth(opening), pixelsPerMeter, unit)}/>
  </Group>
}
