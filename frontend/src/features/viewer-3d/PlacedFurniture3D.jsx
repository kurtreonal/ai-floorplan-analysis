import { useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Matrix4, Raycaster, Vector2, Vector3 } from 'three'
import { changed, follow, pickUp, placeOf, sizeOf, turnHand, turnTo } from '../furniture/placing.js'
import { useFurnitureHand, useTurnKey } from '../furniture/useFurnitureHand.js'
import { FurnitureModels3D } from './FurnitureModels3D.jsx'
import { arrowWay, floorInSight, matrixOf, pullAt, standOf } from './furnitureModels.js'
import { PlacePlane3D } from './PlacePlane3D.jsx'
import { angleSign, pixel, turnSign } from './planMarks.js'
import { roomOutline } from './roomOutline.js'
import { SELECTION_CLICK_PIXELS } from './selectionGesture.js'
import { sourcePointOnPlane } from './workPlaneDrawing.js'

const nothing = () => null, STILL = new Matrix4(), NONE = [], BLUE = '#4b86ff', KNOB = 46
const pointerShape = (gl, shape) => { gl.domElement.style.cursor = shape }
const typing = ({ target }) => Boolean(target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"]'))
const ON_TOP = { side: DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }

/** A blue frame on the floor around a piece. Its own look stays as it is, so that it can be judged. */
function Frame({ wide, deep, unit }) {
  const shape = useMemo(() => {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({ x: x * wide * unit / 2, y: y * deep * unit / 2 }))
    return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(roomOutline(corners, -.05 * unit, -.09 * unit).flatMap(([x, y]) => [x, 0, y]), 3))
  }, [wide, deep, unit])
  useEffect(() => () => shape.dispose(), [shape])
  return <mesh name="furniture-frame" geometry={shape} position={[0, .02 * unit, 0]} raycast={nothing}><meshBasicMaterial color={BLUE} {...ON_TOP}/></mesh>
}

/** One piece by itself, in its frame. */
function FramedPiece({ item, scene, shadows, children, ...handlers }) {
  const { position, rotation, scale } = standOf(item, scene), [wide, deep] = sizeOf(item), unit = scene.unitsPerMeter ?? 1, single = useMemo(() => [{ id: item.id, kind: item.kind, matrix: STILL }], [item.id, item.kind])
  return <group name="furniture-chosen" position={position} rotation={rotation}>
    <group scale={scale}><FurnitureModels3D pieces={single} shadows={shadows} {...handlers}/></group>
    <Frame wide={wide} deep={deep} unit={unit}/>
    {children}
  </group>
}

/** The knob in front of a chosen piece, as far from it on the screen as on the flat plan. The front turns to where it is pulled.
 *  When the piece shows its back, the knob stands where the floor comes into sight, so it never covers the piece. */
function TurnKnob({ box: [wide, deep, high], unit, turn, turning, ...handlers }) {
  const knob = useRef(null), line = useRef(null), sign = useMemo(() => turnSign(), []), place = useMemo(() => new Vector3(), []), { camera, size } = useThree(), edge = (deep / 2 + .09) * unit
  useFrame(() => {
    if (!knob.current) return
    const eye = knob.current.parent.worldToLocal(place.copy(camera.position)).divideScalar(unit).toArray(), free = (floorInSight(eye, [wide, deep, high], deep / 2 + 4) + .09) * unit
    knob.current.position.z = free
    const one = pixel(camera, size.height), dot = one * camera.position.distanceTo(knob.current.getWorldPosition(place)), far = free + 24 * dot
    knob.current.position.z = far; knob.current.scale.setScalar(KNOB * one)
    line.current.position.z = (edge + far) / 2; line.current.scale.set(Math.max(.012 * unit, 1.6 * dot), 1, far - edge)
  })
  return <>
    <mesh ref={line} name="furniture-turn-line" position={[0, .02 * unit, edge]} raycast={nothing}><boxGeometry args={[1, .001 * unit, 1]}/><meshBasicMaterial color={BLUE} {...ON_TOP}/></mesh>
    <sprite ref={knob} name="furniture-turn" userData={{ vedHandle: true }} position={[0, .02 * unit, edge]} renderOrder={32} {...handlers}><spriteMaterial map={sign} sizeAttenuation={false} depthTest={false} depthWrite={false} transparent toneMapped={false}/></sprite>
    {turning && <AngleSign turn={turn} height={.02 * unit}/>}
  </>
}
/** How far a piece is turned, on it while someone turns it. */
function AngleSign({ turn, height }) {
  const sign = useMemo(() => angleSign(), []), { camera, size, invalidate } = useThree(), one = pixel(camera, size.height)
  useEffect(() => { sign?.write(`${turn}°`); invalidate() }, [sign, turn, invalidate])
  useEffect(() => () => sign?.texture.dispose(), [sign])
  return sign && <sprite name="furniture-angle" position={[0, height, 0]} renderOrder={33} raycast={nothing} scale={[sign.width * one, sign.height * one, 1]}><spriteMaterial map={sign.texture} sizeAttenuation={false} depthTest={false} depthWrite={false} transparent toneMapped={false}/></sprite>
}

/** The piece someone chose. It can be dragged over the floor and turned at its knob. The plan hears of it when it is let go. */
function ChosenPiece({ item, scene, tools, onDraggingChange, onClick }) {
  const { camera, gl, size } = useThree(), scale = scene.pixelsPerMeter, [live, setLive] = useState(null), held = useRef(null)
  const now = live?.from === item ? live : null, shown = now?.piece ?? item, pulls = tools?.snapping ? tools.walls : NONE
  // What was let go stays there until the plan has it, so it does not jump back for a moment. A plan that is being saved does not take it.
  useEffect(() => {
    if (!live || held.current) return undefined
    const timer = setTimeout(() => setLive(null), 500)
    return () => clearTimeout(timer)
  }, [live])
  const show = (piece, turning = false) => { held.current.piece = piece; setLive({ from: item, piece, turning }) }
  function lead(hand, point) {
    const next = follow(hand, point, { walls: pulls, others: tools.furniture.filter(other => other.id !== item.id), scale, reach: pullAt(point, camera, size.height, scene) })
    Object.assign(held.current, { hand: next, point })
    show({ ...item, ...placeOf(next, tools.width, tools.height) })
  }
  function start(event, turning) {
    if (!tools || event.button !== 0 || event.shiftKey) return
    event.stopPropagation()
    // It is held at the height where it was taken, so that spot stays under the pointer.
    const level = turning ? scene.elevation : event.point.y, spot = sourcePointOnPlane(event.ray, level, scene)
    if (!spot) return
    held.current = { pointer: event.pointerId, target: event.target, turning, level, x: event.clientX, y: event.clientY, moved: false,
      ...turning ? {} : { hand: pickUp(item, pulls, scale), point: item.center, off: { x: item.center.x - spot.x, y: item.center.y - spot.y } } }
    event.target.setPointerCapture?.(event.pointerId)
    pointerShape(gl, 'grabbing'); onDraggingChange?.(true, item.id)
  }
  function move(event) {
    const drag = held.current
    if (drag?.pointer !== event.pointerId) return
    event.stopPropagation()
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) <= SELECTION_CLICK_PIXELS) return
    drag.moved = true
    const spot = sourcePointOnPlane(event.ray, drag.level, scene)
    if (!spot) return
    if (drag.turning) show(changed(item, { turn_degrees: turnTo(item.center, spot) }, tools.walls, scale), true)
    else lead(drag.hand, { x: spot.x + drag.off.x, y: spot.y + drag.off.y })
  }
  function end(keep) {
    const drag = held.current
    if (!drag) return
    held.current = null
    if (drag.target.hasPointerCapture?.(drag.pointer)) drag.target.releasePointerCapture?.(drag.pointer)
    pointerShape(gl, keep ? 'grab' : ''); onDraggingChange?.(false)
    if (keep && drag.piece && tools) { setLive({ from: item, piece: drag.piece }); tools.onUpdate(drag.piece) } else setLive(null)
  }
  function drop(event, keep) { if (held.current?.pointer === event.pointerId) { event.stopPropagation?.(); end(keep) } }
  useTurnKey(Boolean(tools), by => {
    const drag = held.current
    if (!drag) tools.onTurn(by)
    else if (!drag.turning) lead(turnHand(drag.hand, by), drag.point)
    return true
  })
  const press = useEffectEvent(event => {
    if (event.type === 'blur' || event.key === 'Escape' && held.current) { if (held.current) event.preventDefault(); end(false) }
    else if (['Delete', 'Backspace'].includes(event.key) && tools && !held.current && !typing(event)) { event.preventDefault(); tools.onDelete(item.id) }
  })
  useEffect(() => {
    window.addEventListener('keydown', press, true); window.addEventListener('blur', press)
    return () => { window.removeEventListener('keydown', press, true); window.removeEventListener('blur', press) }
  }, [])
  // A piece that is held goes back when the tools are taken away, for example by a second finger on another tool.
  const letGo = useEffectEvent(() => end(false)), free = Boolean(tools)
  useEffect(() => free ? () => letGo() : undefined, [free])
  const hold = tools && { onPointerOver: event => { event.stopPropagation(); if (!held.current) pointerShape(gl, 'grab') }, onPointerOut: () => { if (!held.current) pointerShape(gl, '') },
    onPointerMove: move, onPointerUp: event => drop(event, true), onPointerCancel: event => drop(event, false), onLostPointerCapture: event => drop(event, false) }
  return <FramedPiece item={shown} scene={scene} shadows={!now} onClick={onClick} {...hold} {...tools && { onPointerDown: event => start(event, false) }}>
    {tools && <TurnKnob box={sizeOf(shown)} unit={scene.unitsPerMeter ?? 1} turn={shown.turn_degrees} turning={Boolean(now?.turning)} onClick={event => event.stopPropagation()} {...hold} onPointerDown={event => start(event, true)}/>}
  </FramedPiece>
}

/** The furniture that belongs to the plan. `chosenId` has its frame, and `liftedId` is in the hand, so it is not here.
 *  `tools` is what changing it needs: the walls and whether they pull (`snapping`), the furniture, the size of the sheet,
 *  `onUpdate`, `onTurn` and `onDelete`.
 *  Without them it can only be chosen, and without `onSelect` a click goes through it. */
export function PlacedFurniture3D({ scene, chosenId = null, liftedId = null, tools = null, onSelect, onDraggingChange }) {
  const { gl } = useThree(), { placedFurniture: all, sourceScale, unitsPerMeter, elevation } = scene, chosen = chosenId !== liftedId && all.find(item => item.id === chosenId)
  const rest = useMemo(() => all.filter(item => item.id !== chosenId && item.id !== liftedId).map(item => ({ id: item.id, kind: item.kind, matrix: matrixOf(standOf(item, { sourceScale, unitsPerMeter, elevation })) })), [all, chosenId, liftedId, sourceScale, unitsPerMeter, elevation])
  const pick = event => { event.stopPropagation(); onSelect(event.object.userData.pieces[event.instanceId].id, event) }
  return <group name="placed-furniture">
    <FurnitureModels3D pieces={rest} {...onSelect && { onClick: pick, onPointerOver: event => { event.stopPropagation(); pointerShape(gl, 'pointer') }, onPointerOut: () => pointerShape(gl, '') }}/>
    {chosen && <ChosenPiece key={chosen.id} item={chosen} scene={scene} tools={tools} onDraggingChange={onDraggingChange} onClick={onSelect && pick}/>}
  </group>
}

/** The piece in the hand: a new one, or one of the plan that gets another place. It goes along with the pointer or with the
 *  arrow keys, and a click or Enter puts it down. `grip` gets the way to turn it. */
export function CarriedFurniture3D({ scene, piece, tools, grip, onPlace }) {
  const { walls, snapping, furniture, width, height } = tools, { camera, size } = useThree(), scale = scene.pixelsPerMeter
  const hand = useFurnitureHand(piece, { walls: snapping ? walls : NONE, others: furniture.filter(other => other.id !== piece.id), scale, reach: 0 }), held = hand.hand?.point ? hand.hand : null
  const pull = point => pullAt(point, camera, size.height, scene)
  function put(point) { onPlace(placeOf(hand.at(point, pull(point)), width, height)); hand.moveTo(null) }
  /** Where it is before any pointer has shown a place: its own place, or the middle of what is in view. */
  function begin() {
    if (held || piece.center) return held?.point ?? piece.center
    const middle = new Raycaster()
    middle.setFromCamera(new Vector2(0, 0), camera)
    return sourcePointOnPlane(middle.ray, scene.elevation, scene) ?? { x: width / 2, y: height / 2 }
  }
  const press = useEffectEvent(event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || typing(event)) return
    if (!event.target.matches?.('[data-viewer-3d]')) return
    const way = arrowWay(event.key, camera), from = begin(), step = (event.shiftKey ? .01 : .1) * scale
    if (way) { event.preventDefault(); const next = { x: Math.min(width, Math.max(0, from.x + way.x * step)), y: Math.min(height, Math.max(0, from.y + way.y * step)) }; hand.moveTo(next, pull(next)) }
    else if (event.key === 'Enter') { event.preventDefault(); put(from) }
  })
  useEffect(() => { window.addEventListener('keydown', press); return () => window.removeEventListener('keydown', press) }, [])
  useTurnKey(true, by => { hand.turn(by); return true })
  useImperativeHandle(grip, () => hand.turn)
  const place = held && placeOf(held, width, height), shown = place ? { ...piece, ...place, size_meters: held.size } : piece.center ? piece : null
  return <>
    <PlacePlane3D scene={scene} onAim={point => { if (point) hand.moveTo(point, pull(point)); else hand.moveTo(null) }} onPlace={put}/>
    {shown && <FramedPiece item={shown} scene={scene} shadows={false}/>}
  </>
}
