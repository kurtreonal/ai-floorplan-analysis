import { useEffect, useMemo } from 'react'
import { wallFeet } from './wallCuts.js'
import { FLOOR_LAYERS, ON_FLOOR, shadeTexture } from './look3d.js'
import { footprint } from './wallGeometry.js'

const nothing = () => null
/** The foot of a wall, as outlines on the floor. */
const feet = wall => wall.footprints ? wallFeet(wall).map(outline => outline.map(({ x, y }) => [x, y])) : footprint(wall)

const NONE = []
/** Soft shade on the floor along the walls and `under` the furniture, so they stand on it. Only for the look. */
export function FloorShade3D({ walls, under = NONE, bounds, elevation = 0, unit = 1 }) {
  const area = useMemo(() => ({ left: bounds.target[0] - bounds.width / 2 - unit * .4, top: bounds.target[2] - bounds.depth / 2 - unit * .4, width: bounds.width + unit * .8, depth: bounds.depth + unit * .8 }), [bounds, unit])
  const texture = useMemo(() => walls.length ? shadeTexture([...walls.flatMap(feet), ...under], area, unit) : null, [walls, under, area, unit])
  useEffect(() => () => texture?.dispose(), [texture])
  if (!texture) return null
  return <mesh name="floor-shade" renderOrder={1} position={[area.left + area.width / 2, elevation + FLOOR_LAYERS.shade.height * unit, area.top + area.depth / 2]} rotation={[-Math.PI / 2, 0, 0]} raycast={nothing}>
    <planeGeometry args={[area.width, area.depth]}/><meshBasicMaterial color="#000" map={texture} {...ON_FLOOR} {...FLOOR_LAYERS.shade.offset}/>
  </mesh>
}
