import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { Plane, Vector3 } from 'three'
import { useModel } from './loadModel.js'
import { redrawShadows } from './shadows.js'

const MODEL = { door: '/studio-devices/brands-v4/generic-door.glb', window: '/studio-devices/brands-v4/generic-window.glb' }
const FRAME = .05, OPEN = Math.PI / 2 // meters; a door stands open as on the drawing
const LOOK = { door: '#d8cdb9', frame: '#f3efe6', window: '#c9ccd0' }
const nothing = () => null

function Box({ size, at, color, clear, plane }) {
  return <mesh castShadow receiveShadow position={at}><boxGeometry args={size}/>
    <meshStandardMaterial color={color} roughness={.55} transparent={clear} opacity={clear ? .3 : 1} depthWrite={!clear} clippingPlanes={plane ? [plane] : null} clipShadows/></mesh>
}

/** A model stretched to `size`, cut off at `plane` where the walls are low. A plain body stands in for it until it is there. */
function Body({ kind, size, clear, plane }) {
  const model = useModel(MODEL[kind]), { scene, invalidate } = useThree()
  const root = useMemo(() => {
    if (!model) return null
    const copy = model.root.clone(true)
    copy.traverse(object => {
      if (!object.isMesh) return
      object.material = object.material.clone()
      Object.assign(object.material, { clippingPlanes: plane ? [plane] : null, clipShadows: true }, clear && { transparent: true, opacity: Math.min(object.material.opacity, .3), depthWrite: false })
    })
    return copy
  }, [model, clear, plane])
  useEffect(() => () => root?.traverse(object => { if (object.isMesh) object.material.dispose() }), [root])
  useEffect(() => { if (root) { redrawShadows(scene); invalidate() } }, [root, scene, invalidate])
  if (!root) return kind === 'door' ? <Box size={size} at={[0, 0, 0]} color={LOOK.door} clear={clear} plane={plane}/> : null
  return <group scale={[size[0] / model.size.x, size[1] / model.size.y, size[2] / model.size.z]}><primitive object={root} dispose={null}/></group>
}

/** The door or window in its cut of the wall, where it lies on the drawing and with the same swing.
 *  `above` shows only what is over that height, for a wall whose lower part is drawn on its own. */
export function OpeningModel3D({ opening, wall, unit = 1, clear = false, above = 0, selected = false, onClick }) {
  const { from, to, bottom, top, kind, turned, swing } = opening, foot = wall.elevation, low = top > wall.height + 1e-7, end = Math.min(top, wall.height)
  const plane = useMemo(() => above > bottom ? new Plane(new Vector3(0, 1, 0), -foot - above) : low ? new Plane(new Vector3(0, -1, 0), foot + wall.height) : null, [above, bottom, low, foot, wall.height])
  if (end - bottom < 1e-6) return null
  const width = to - from, full = top - bottom, shown = end - bottom, frame = Math.min(FRAME * unit, width / 6), deep = wall.thickness, length = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y), at = (from + to) / 2 / length
  const [hinges, side] = (swing || 'start_left').split('_'), start = hinges === 'start' ? -1 : 1, way = side === 'left' ? -1 : 1
  const leaf = [width - 2 * frame, full - frame, .04 * unit], thick = Math.min(.08 * unit, deep), rim = deep + .02 * unit
  return <group name={`opening-${kind}`} userData={{ openingId: opening.id }} position={[wall.start.x + (wall.end.x - wall.start.x) * at, foot + bottom, wall.start.y + (wall.end.y - wall.start.y) * at]} rotation={[0, wall.rotation[1] + (turned ? Math.PI : 0), 0]}>
    {kind === 'door' && <>
      {[-1, 1].map(edge => <Box key={edge} size={[frame, shown, rim]} at={[edge * (width - frame) / 2, shown / 2, 0]} color={LOOK.frame} clear={clear} plane={above > bottom ? plane : null}/>)}
      {!low && <Box size={[width - 2 * frame, frame, rim]} at={[0, full - frame / 2, 0]} color={LOOK.frame} clear={clear}/>}
      <group name="door-leaf" position={[start * leaf[0] / 2, leaf[1] / 2, way * (deep - leaf[2]) / 2]} rotation={[0, way * start * OPEN, 0]}>
        <group position={[-start * leaf[0] / 2, 0, 0]}>
          <group rotation={[0, start > 0 ? Math.PI : 0, 0]}><Body kind="door" size={leaf} clear={clear} plane={plane}/></group>
          {low && <Box size={[leaf[0], .004 * unit, leaf[2]]} at={[0, shown - leaf[1] / 2, 0]} color={LOOK.door} clear={clear}/>}
        </group>
      </group>
    </>}
    {kind === 'window' && <>
      <group position={[0, full / 2, 0]}><Body kind="window" size={[width, full, thick]} clear={clear} plane={plane}/></group>
      {low && <Box size={[width, .004 * unit, thick]} at={[0, shown, 0]} color={LOOK.window} clear={clear}/>}
    </>}
    {(onClick || selected) && <mesh name="opening-pick" position={[0, shown / 2, 0]} onClick={onClick} raycast={onClick ? undefined : nothing}>
      <boxGeometry args={[width, shown, rim + .02 * unit]}/><meshBasicMaterial color="#2563eb" transparent opacity={selected ? .28 : 0} depthWrite={false}/></mesh>}
  </group>
}
