import { memo, useMemo, useRef, useState } from 'react'
import { Circle, Group, Layer, Line, Rect, Shape } from 'react-konva'
import { ICON_PATHS } from '../../../components/ui/iconPaths.js'
import { FurnitureMark } from '../../furniture/FurnitureMark.jsx'
import { changed, follow, pickUp, placeOf, sizeOf, turnHand, turnTo, WALL_PULL } from '../../furniture/placing.js'
import { CanvasLabel } from '../CanvasLabel.jsx'

const BLUE = '#2563eb'
const stay = event => { event.cancelBubble = true }
let arrow = null

/** The knob in front of a chosen piece. Its front turns to where the knob is pulled. */
function TurnKnob({ far, turn, scale, onMove, onEnd }) {
  const home = { x: 0, y: far }, back = event => { stay(event); event.target.position(home) }
  return <Group name="furniture-turn" {...home} rotation={-turn} draggable onClick={stay} onTap={stay} onDragStart={stay} onDragMove={event => { back(event); onMove(event.target.getStage().getRelativePointerPosition()) }} onDragEnd={event => { back(event); onEnd() }}>
    <Circle radius={11 / scale} fill="#ffffff" stroke={BLUE} strokeWidth={1.5 / scale} hitStrokeWidth={22 / scale}/>
    <Shape listening={false} scaleX={15 / 960 / scale} scaleY={15 / 960 / scale} offsetX={480} offsetY={-480} sceneFunc={context => { arrow ??= new Path2D(ICON_PATHS['rotate-right']); context.setAttr('fillStyle', BLUE); context.fill(arrow) }}/>
  </Group>
}

/** One piece. While it is dragged only this part draws again, so a plan full of furniture stays fast. */
const Piece = memo(function Piece({ item, plan, chosen, ready, faded, scale, gripRef, onSelect, onUpdate }) {
  const [live, setLive] = useState(null), [turning, setTurning] = useState(false), held = useRef(null), shown = live ?? item
  const { furniture, walls, meter, width, height, snapping } = plan, [wide, deep] = sizeOf(shown).map(meters => meters * meter), room = 4 / scale
  const pick = event => { stay(event); onSelect?.({ kind: 'furniture', id: item.id }, event) }
  function lead(point, hand) {
    const next = follow(hand, point, held.current.around), place = placeOf(next, width, height), { node } = held.current
    held.current = { ...held.current, hand: next, point, place }
    node.position(place.center); node.rotation(place.turn_degrees); setLive({ ...item, ...place })
  }
  function start(event) {
    pick(event)
    const node = event.target, around = { walls: snapping ? walls : [], others: furniture.filter(other => other.id !== item.id), scale: meter, reach: WALL_PULL / node.getStage().scaleX() }
    held.current = { node, around, hand: pickUp(item, around.walls, meter), point: node.position() }
    gripRef.current = by => lead(held.current.point, turnHand(held.current.hand, by))
  }
  function drop(event) {
    stay(event)
    const place = held.current?.place
    held.current = null; gripRef.current = null
    setLive(null)
    if (place) onUpdate({ ...item, ...place })
  }
  return <>
    <Group id={item.id} name={item.id} x={shown.center.x} y={shown.center.y} rotation={shown.turn_degrees} opacity={faded ? .3 : 1} draggable={ready && Boolean(onUpdate)}
      onClick={pick} onTap={pick} onDragStart={start} onDragMove={event => { stay(event); if (held.current) lead(event.target.position(), held.current.hand) }} onDragEnd={drop}>
      <FurnitureMark item={shown} scale={meter} look={chosen ? 'chosen' : 'plain'} reach={ready ? 8 / scale : null}/>
      {chosen && <Rect name="furniture-outline" x={-wide / 2 - room} y={-deep / 2 - room} width={wide + 2 * room} height={deep + 2 * room} cornerRadius={3 / scale} stroke={BLUE} strokeWidth={1.5 / scale} listening={false}/>}
      {chosen && ready && onUpdate && <>
        <Line points={[0, deep / 2 + room, 0, deep / 2 + 20 / scale]} stroke={BLUE} strokeWidth={1.5 / scale} listening={false}/>
        <TurnKnob far={deep / 2 + 31 / scale} turn={shown.turn_degrees} scale={scale} onMove={point => { setTurning(true); setLive(changed(item, { turn_degrees: turnTo(item.center, point) }, walls, meter)) }} onEnd={() => { setTurning(false); setLive(null); if (live) onUpdate(live) }}/>
      </>}
    </Group>
    {turning && <CanvasLabel name="furniture-angle" x={shown.center.x} y={shown.center.y} up={8} size={16} centered scale={scale} color={BLUE} text={`${shown.turn_degrees}°`}/>}
  </>
})

/** The furniture of the plan, each piece with its own symbol in its real size. Rugs lie under the rest. A chosen piece lies
 *  on top, so its knob can be reached. `gripRef` gets the way to turn the piece that is being dragged. */
export const FurnitureLayer = memo(function FurnitureLayer({ furniture, walls, meter, scale, width, height, chosenId, movingId, ready, snapping, gripRef, onSelect, onUpdate }) {
  const plan = useMemo(() => ({ furniture, walls, meter, width, height, snapping }), [furniture, walls, meter, width, height, snapping])
  const depth = item => item.kind === 'rug' ? 0 : item.id === chosenId ? 2 : 1
  return <Layer name="furniture" listening={ready}>
    {[...furniture].sort((one, other) => depth(one) - depth(other)).map(item => <Piece key={item.id} item={item} plan={plan} chosen={item.id === chosenId} faded={item.id === movingId} ready={ready} scale={item.id === chosenId ? scale : 1} gripRef={gripRef} onSelect={onSelect} onUpdate={onUpdate}/>)}
  </Layer>
})

/** The piece in the hand, before the click. */
export function FurnitureGhost({ hand, meter, width, height }) {
  const { center, turn_degrees: turn } = placeOf(hand, width, height)
  return <Group name="furniture-preview" x={center.x} y={center.y} rotation={turn} opacity={.9} listening={false}><FurnitureMark item={{ kind: hand.kind, size_meters: hand.size }} scale={meter} look="hand"/></Group>
}
