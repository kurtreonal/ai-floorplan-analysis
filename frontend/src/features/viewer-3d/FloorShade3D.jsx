import { useEffect, useMemo } from 'react'
import { wallFeet } from './wallCuts.js'
import { ON_FLOOR, shadeTexture } from './look3d.js'

const nothing = () => null
/** The foot of a wall, as outlines on the floor. */
function feet(wall) {
  if (wall.footprints) return wallFeet(wall).map(outline => outline.map(({ x, y }) => [x, y]))
  const [x, , y] = wall.position, [long, , wide] = wall.size, turn = wall.rotation?.[1] || 0
  return [[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const dx = a * long / 2, dy = b * wide / 2; return [x + dx * Math.cos(turn) + dy * Math.sin(turn), y - dx * Math.sin(turn) + dy * Math.cos(turn)] })]
}

/** Soft shade on the floor along the walls, so they stand on it. Only for the look. */
export function FloorShade3D({ walls, bounds, elevation = 0, unit = 1 }) {
  const area = useMemo(() => ({ left: bounds.target[0] - bounds.width / 2 - unit * .4, top: bounds.target[2] - bounds.depth / 2 - unit * .4, width: bounds.width + unit * .8, depth: bounds.depth + unit * .8 }), [bounds, unit])
  const texture = useMemo(() => walls.length ? shadeTexture(walls.flatMap(feet), area, unit) : null, [walls, area, unit])
  useEffect(() => () => texture?.dispose(), [texture])
  if (!texture) return null
  return <mesh name="floor-shade" renderOrder={1} position={[area.left + area.width / 2, elevation + .006 * unit, area.top + area.depth / 2]} rotation={[-Math.PI / 2, 0, 0]} raycast={nothing}>
    <planeGeometry args={[area.width, area.depth]}/><meshBasicMaterial color="#000" map={texture} {...ON_FLOOR}/>
  </mesh>
}
