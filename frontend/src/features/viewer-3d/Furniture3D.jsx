import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { Group } from 'three'
import { furnitureMeshes } from './furniture.js'
import { redrawShadows } from './shadows.js'

/** Sample furniture, only to look at. A click goes through it, and it is no part of the plan. */
export function Furniture3D({ pieces, elevation = 0, unit = 1 }) {
  const { scene, invalidate } = useThree(), key = JSON.stringify(pieces)
  // Made again only when a piece is another one or stands somewhere else, not for every change of the plan.
  const group = useMemo(() => { const all = new Group(); all.name = 'sample-furniture'; all.add(...furnitureMeshes(JSON.parse(key))); return all }, [key])
  useEffect(() => {
    redrawShadows(scene); invalidate()
    return () => { group.traverse(object => { object.geometry?.dispose(); object.material?.dispose() }); redrawShadows(scene); invalidate() }
  }, [group, scene, invalidate])
  return <primitive object={group} position={[0, elevation, 0]} scale={unit} dispose={null}/>
}
