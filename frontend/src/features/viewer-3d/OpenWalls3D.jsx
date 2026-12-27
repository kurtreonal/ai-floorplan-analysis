import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { DoubleSide, EdgesGeometry, Mesh, ShaderMaterial, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SURFACE } from './look3d.js'
import { OpeningModel3D } from './OpeningModel3D.jsx'
import { wallShown } from './planInside.js'
import { asJoined, joinedWallGeometry } from './wallGeometry.js'

const nothing = () => null, hit = Mesh.prototype.raycast
const nowhere = new ShaderMaterial({ vertexShader: 'void main(){gl_Position=vec4(2.,2.,2.,1.);}', fragmentShader: 'void main(){discard;}' })
const joined = list => list.length ? mergeGeometries(list) : null

/** The upper parts of all outer walls that face one way, with their windows and doors. They come and go together. */
function Side({ outward, cut, unit, walls, selected, onSelectWall, onSelectOpening }) {
  const group = useRef(null), look = useMemo(() => new Vector3(), [])
  const parts = useMemo(() => walls.map(wall => ({ wall, geometry: joinedWallGeometry(wall, cut) })), [walls, cut])
  useEffect(() => () => parts.forEach(({ geometry }) => geometry.dispose()), [parts])
  useFrame(({ camera }) => {
    const shown = wallShown(camera.getWorldDirection(look), outward)
    group.current.visible = shown > .01
    group.current.traverse(object => {
      const { isMesh, material, userData, name } = object
      if (!isMesh || name === 'opening-pick' || userData.shown === shown && userData.of === material) return
      userData.shown = shown; userData.of = material; object.castShadow = false
      const full = material.userData.full ??= material.opacity
      Object.assign(material, { transparent: true, opacity: full * shown, depthWrite: shown > .99 && full === 1 })
    })
    // What cannot be seen must not be in the way of a click either.
    for (const child of group.current.children) if (child.isMesh) child.raycast = shown > .5 ? hit : nothing
  })
  return <group ref={group} name="wall-side">
    {parts.map(({ wall, geometry }) => <mesh key={wall.id} name="wall-above" receiveShadow geometry={geometry} position={[0, wall.elevation, 0]} userData={{ wallId: wall.id }}
      onClick={onSelectWall ? event => { event.stopPropagation(); onSelectWall(wall.id, event) } : undefined}>
      <meshStandardMaterial color={selected('wall', wall.id) ? '#7fa2f0' : SURFACE.plaster} roughness={.94} side={DoubleSide}/></mesh>)}
    {walls.flatMap(wall => (wall.openings ?? []).filter(({ top }) => top > cut).map(opening => <OpeningModel3D key={opening.id} opening={opening} wall={wall} unit={unit} above={cut}
      selected={selected('opening', opening.id)} onClick={onSelectOpening ? event => { event.stopPropagation(); onSelectOpening(opening.id, event) } : undefined}/>))}
  </group>
}

/** What stands above the cut walls, as in the sample house of the landing page: the far outer walls are whole, the near
 *  ones are gone, and between the rooms only thin lines show how high the walls are. `outward` says which way a wall faces. */
export function OpenWalls3D({ walls, outward, cut, unit = 1, night = false, selected = () => false, onSelectWall, onSelectOpening }) {
  const whole = useMemo(() => walls.map(asJoined).filter(wall => wall.height > cut), [walls, cut])
  const sides = useMemo(() => {
    const list = []
    for (const wall of whole) {
      const way = outward(wall)
      if (!way) continue
      const side = list.find(({ outward: other }) => other[0] * way[0] + other[1] * way[1] > .97)
      if (side) side.walls.push(wall); else list.push({ outward: way, walls: [wall] })
    }
    return list
  }, [whole, outward])
  const ghost = useMemo(() => {
    const above = whole.map(wall => joinedWallGeometry(wall, cut).translate(0, wall.elevation, 0)), solid = whole.map(wall => joinedWallGeometry(wall).translate(0, wall.elevation, 0))
    const result = { above: joined(above), lines: joined(above.map(shape => new EdgesGeometry(shape))), solid: joined(solid) }
    for (const shape of [...above, ...solid]) shape.dispose()
    return result
  }, [whole, cut])
  useEffect(() => () => Object.values(ghost).forEach(shape => shape?.dispose()), [ghost])
  if (!ghost.above) return null
  const color = night ? '#fff3dd' : '#6f675b'
  return <group name="open-walls">
    <mesh name="wall-ghost" geometry={ghost.above} raycast={nothing}><meshBasicMaterial color={color} transparent opacity={night ? .028 : .05} depthWrite={false}/></mesh>
    <lineSegments geometry={ghost.lines} raycast={nothing}><lineBasicMaterial color={color} transparent opacity={night ? .09 : .14} depthWrite={false}/></lineSegments>
    {/* The light of a lamp stays in its room; the sun and the moon pass, or the rooms would be dark. */}
    <mesh name="wall-shade" geometry={ghost.solid} raycast={nothing} castShadow customDepthMaterial={nowhere}><meshBasicMaterial colorWrite={false} depthWrite={false} side={DoubleSide}/></mesh>
    {sides.map(side => <Side key={side.walls[0].id} {...side} cut={cut} unit={unit} selected={selected} onSelectWall={onSelectWall} onSelectOpening={onSelectOpening}/>)}
  </group>
}
