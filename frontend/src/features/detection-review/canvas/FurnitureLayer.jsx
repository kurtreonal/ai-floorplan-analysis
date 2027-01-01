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
function TurnKnob({ far, turn, scale, onStart, onMove, onEnd }) {
  const home = { x: 0, y: far }, back = event => { stay(event); event.target.position(home) }
  return <Group name="furniture-turn" {...home} rotation={-turn} draggable onClick={stay} onTap={stay} onDragStart={event => { stay(event); onStart(event.target) }} onDragMove={event => { back(event); onMove(event.target.getStage().getRelativePointerPosition()) }} onDragEnd={event => { back(event); onEnd() }}>
    <Circle radius={11 / scale} fill="#ffffff" stroke={BLUE} strokeWidth={1.5 / scale} hitStrokeWidth={22 / scale}/>
    <Shape listening={false} scaleX={15 / 960 / scale} scaleY={15 / 960 / scale} offsetX={480} offsetY={-480} sceneFunc={context => { arrow ??= new Path2D(ICON_PATHS['rotate-right']); context.setAttr('fillStyle', BLUE); context.fill(arrow) }}/>
  </Group>
}

/** One piece. While it is dragged only this part draws again, so a plan full of furniture stays fast. */
const Piece = memo(function Piece({ item, plan, chosen, ready, faded, scale, gripRef, onSelect, onUpdate }) {
  const [live, setLive] = useState(null), held = useRef(null), shown = live?.piece ?? item
  const { furniture, walls, meter, width, height, snapping } = plan, [wide, deep] = sizeOf(shown).map(meters => meters * meter), room = 4 / scale
  const pick = event => { stay(event); onSelect?.({ kind: 'furniture', id: item.id }, event) }
  const show = (piece, turning = false) => { held.current.piece = piece; setLive({ piece, turning }) }
  function lead(point, hand) {
    const next = follow(hand, point, held.current.around), place = placeOf(next, width, height), { node } = held.current
    Object.assign(held.current, { hand: next, point })
    node.position(place.center); node.rotation(place.turn_degrees); show({ ...item, ...place })
  }
  function start(event) {
    pick(event)
    const node = event.target, around = { walls: snapping ? walls : [], others: furniture.filter(other => other.id !== item.id), scale: meter, reach: WALL_PULL / node.getStage().scaleX() }
    held.current = { node, around, hand: pickUp(item, around.walls, meter), point: node.position() }
    gripRef.current = { turn: by => lead(held.current.point, turnHand(held.current.hand, by)), stop() { stop(node); node.position(item.center); node.rotation(item.turn_degrees) } }
  }
  function stop(node) { held.current = null; node.stopDrag() }
  /** It is let go. The plan hears of the change, unless Esc stopped it. */
  function end() {
    const piece = held.current?.piece
    held.current = null; gripRef.current = null
    setLive(null)
    if (piece) onUpdate(piece)
  }
  return <>
    <Group id={item.id} name={item.id} x={shown.center.x} y={shown.center.y} rotation={shown.turn_degrees} opacity={faded ? .3 : 1} draggable={ready && Boolean(onUpdate)}
      onClick={pick} onTap={pick} onDragStart={start} onDragMove={event => { stay(event); if (held.current) lead(event.target.position(), held.current.hand) }} onDragEnd={event => { stay(event); end() }}>
      <FurnitureMark item={shown} scale={meter} look={chosen ? 'chosen' : 'plain'} reach={ready ? 8 / scale : null}/>
      {chosen && <Rect name="furniture-outline" x={-wide / 2 - room} y={-deep / 2 - room} width={wide + 2 * room} height={deep + 2 * room} cornerRadius={3 / scale} stroke={BLUE} strokeWidth={1.5 / scale} listening={false}/>}
      {chosen && ready && onUpdate && <>
        <Line points={[0, deep / 2 + room, 0, deep / 2 + 20 / scale]} stroke={BLUE} strokeWidth={1.5 / scale} listening={false}/>
        <TurnKnob far={deep / 2 + 31 / scale} turn={shown.turn_degrees} scale={scale} onStart={node => { held.current = {}; gripRef.current = { turn() {}, stop: () => stop(node) } }} onMove={point => show(changed(item, { turn_degrees: turnTo(item.center, point) }, walls, meter), true)} onEnd={end}/>
      </>}
    </Group>
    {live?.turning && <CanvasLabel name="furniture-angle" x={shown.center.x} y={shown.center.y} up={8} size={16} centered scale={scale} color={BLUE} text={`${shown.turn_degrees}°`}/>}
  </>
})

/** The furniture of the plan, each piece with its own symbol in its real size. Rugs lie under the rest. A chosen piece lies
 *  on top, so its knob can be reached. `gripRef` gets the ways to turn the piece that is being dragged and to put it back. */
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
