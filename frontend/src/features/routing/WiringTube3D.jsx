import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { TubeGeometry } from 'three'
import { pipeGeometry, pipeMaterial, keepVisible } from './pipes.js'

/** One run of wiring as a pipe. Where a wall, a floor or a slab hides it, it still shows faintly. `proposal` draws it in
 *  short pieces. Its size is only for the look and never feeds a length, a quantity or a conduit size. */
export function WiringTube3D({ run, radius, color, onClick, opacity = 1, proposal = false }) {
  const { size, camera } = useThree(), pickable = Boolean(onClick)
  const shape = useMemo(() => pipeGeometry(run, radius, { dashed: proposal }), [run, radius, proposal])
  // A wire is thin: a click may miss it a little, and the gaps of a suggested one count too.
  const pick = useMemo(() => pickable && shape ? new TubeGeometry(shape.path, shape.path.points.length - 1, radius * 2.2, 6, false) : null, [pickable, shape, radius])
  const materials = useMemo(() => [false, true].map(hidden => pipeMaterial(color, { radius, opacity, hidden })), [color, radius, opacity])
  useEffect(() => () => shape?.geometry.dispose(), [shape])
  useEffect(() => () => pick?.dispose(), [pick])
  useEffect(() => () => materials.forEach(material => material.dispose()), [materials])
  useEffect(() => keepVisible(materials, camera, size.height), [materials, camera, size.height])
  if (!shape) return null
  return <group name="wiring-display-run" onClick={onClick} userData={{ displayOnly: true, laneOffset: run.laneOffset || 0, proposal }}>
    <mesh name="wiring-route-tube" geometry={shape.geometry} material={materials[0]}/>
    <mesh name="wiring-behind" geometry={shape.geometry} material={materials[1]} renderOrder={10} raycast={() => null}/>
    {pick && <mesh name="pick-wiring-run" geometry={pick}><meshBasicMaterial visible={false}/></mesh>}
  </group>
}
