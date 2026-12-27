import { useEffect, useMemo } from 'react'
import { BufferGeometry, DoubleSide, Float32BufferAttribute } from 'three'
import { floorPicture } from './floorFinish.js'
import { floorSide } from './floorLook.js'
import { FLOOR_LAYERS, groundTexture, LIGHT } from './look3d.js'

const nothing = () => null

/** The slab under the house and the ground around it, which fades into the page. At night the lamps do not light the ground. */
export function PlanGround3D({ bounds, elevation = 0, unit = 1, night = false }) {
  const [x, , z] = bounds.target, look = LIGHT[night ? 'night' : 'day'], size = Math.max(bounds.width, bounds.depth) * 2.2 + 4 * unit, fade = useMemo(() => groundTexture(), [])
  useEffect(() => () => fade?.dispose(), [fade])
  return <group name="plan-ground">
    <mesh name="presentation-platform" receiveShadow position={[x, elevation + (FLOOR_LAYERS.slab.height - .15) * unit, z]}><boxGeometry args={[bounds.width + .7 * unit, .3 * unit, bounds.depth + .7 * unit]}/><meshStandardMaterial color={look.slab} roughness={.95} {...FLOOR_LAYERS.slab.offset}/></mesh>
    {fade && <mesh receiveShadow position={[x, elevation - .33 * unit, z]} rotation={[-Math.PI / 2, 0, 0]} raycast={nothing}><planeGeometry args={[size, size]}/>{night ? <meshBasicMaterial key="night" color={look.ground} map={fade} transparent depthWrite={false} toneMapped={false}/> : <meshStandardMaterial key="day" color={look.ground} map={fade} transparent depthWrite={false} roughness={1}/>}</mesh>}
  </group>
}

/** The floor inside the walls where nobody drew a room, so no plan stands on bare ground. */
export function FloorBetween3D({ pieces, elevation = 0, unit = 1 }) {
  const geometry = useMemo(() => {
    const at = [], uv = [], side = floorSide('wood') * unit
    for (const [x, y, width, depth] of pieces) for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { at.push(x + a * width, 0, y + b * depth); uv.push((x + a * width) / side, -(y + b * depth) / side) }
    const shape = new BufferGeometry()
    shape.setAttribute('position', new Float32BufferAttribute(at, 3)); shape.setAttribute('uv', new Float32BufferAttribute(uv, 2)); shape.setAttribute('normal', new Float32BufferAttribute(at.map((_, index) => index % 3 === 1 ? 1 : 0), 3))
    return shape
  }, [pieces, unit])
  useEffect(() => () => geometry.dispose(), [geometry])
  return pieces.length ? <mesh name="floor-between" receiveShadow geometry={geometry} position={[0, elevation + FLOOR_LAYERS.between.height * unit, 0]} raycast={nothing}><meshStandardMaterial map={floorPicture('wood')} roughness={.62} side={DoubleSide} {...FLOOR_LAYERS.between.offset}/></mesh> : null
}
