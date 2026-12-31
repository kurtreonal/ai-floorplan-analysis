import { useEffect, useMemo, useState } from 'react'
import { useThree } from '@react-three/fiber'
import { InstancedMesh } from 'three'
import { FURNITURE_LOOK, furnitureNow, loadFurniture, matrixOf, standOf } from './furnitureModels.js'
import { redrawShadows } from './shadows.js'

function useShapes(kind) {
  const [found, setFound] = useState(null)
  useEffect(() => {
    let active = true
    if (!furnitureNow(kind)) loadFurniture(kind).then(shapes => { if (active) setFound({ kind, shapes }) })
    return () => { active = false }
  }, [kind])
  return furnitureNow(kind) ?? (found?.kind === kind ? found.shapes : null)
}

/** All pieces of one kind. They share one shape, so many cost hardly more than one. */
function Kind({ kind, pieces, shadows }) {
  const shapes = useShapes(kind), { scene, invalidate } = useThree()
  const meshes = useMemo(() => Object.entries(shapes ?? {}).map(([look, shape]) => {
    const mesh = new InstancedMesh(shape, FURNITURE_LOOK[look], pieces.length)
    pieces.forEach(({ matrix }, index) => mesh.setMatrixAt(index, matrix))
    // Light goes through glass, and a rug is too flat for a shadow.
    Object.assign(mesh, { name: `furniture-${look}`, castShadow: shadows && look === 'solid' && kind !== 'rug', receiveShadow: true, userData: { pieces } })
    return mesh
  }), [shapes, pieces, shadows, kind])
  useEffect(() => {
    if (!meshes.length) return undefined
    redrawShadows(scene); invalidate()
    return () => { meshes.forEach(mesh => mesh.dispose()); redrawShadows(scene); invalidate() }
  }, [meshes, scene, invalidate])
  return meshes.map(mesh => <primitive key={mesh.name} object={mesh} dispose={null}/>)
}

/** Furniture as its 3D models. A piece is { id, kind, matrix }. For a handler, the piece that was hit is
 *  `event.object.userData.pieces[event.instanceId]`. */
export function FurnitureModels3D({ pieces, shadows = true, ...handlers }) {
  const kinds = useMemo(() => {
    const found = new Map()
    for (const piece of pieces) { if (!found.has(piece.kind)) found.set(piece.kind, []); found.get(piece.kind).push(piece) }
    return [...found]
  }, [pieces])
  return <group name="furniture-models" {...handlers}>{kinds.map(([kind, list]) => <Kind key={kind} kind={kind} pieces={list} shadows={shadows}/>)}</group>
}

/** Sample furniture, only to look at: a click goes through it, and it is no part of the plan. It is made again only when a
 *  piece is another one or stands somewhere else, not for every change of the plan. */
export function SampleFurniture3D({ pieces, scene: { sourceScale, unitsPerMeter, elevation } }) {
  const key = JSON.stringify(pieces), list = useMemo(() => JSON.parse(key).map(item => ({ kind: item.kind, matrix: matrixOf(standOf(item, { sourceScale, unitsPerMeter, elevation })) })), [key, sourceScale, unitsPerMeter, elevation])
  return <FurnitureModels3D pieces={list}/>
}
