import { useThree } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import { Box3, Vector3 } from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const cache = new Map()
const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/studio-devices/draco/').setWorkerLimit(2))

/** Reads one model file, as it was made. */
export const readModel = url => loader.loadAsync(url).then(({ scene }) => scene)

/** One model file, loaded once, with its middle at 0,0,0. Every user makes its own copy of `root`. */
export function loadModel(url) {
  if (!cache.has(url)) cache.set(url, readModel(url).then(root => {
    // Light goes through glass, so it throws no shadow.
    root.traverse(object => { if (object.isMesh) { object.castShadow = !/glass$/i.test(object.material.name); object.receiveShadow = true } })
    root.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(root), size = bounds.getSize(new Vector3()), center = bounds.getCenter(new Vector3())
    if (![size.x, size.y, size.z].every(value => Number.isFinite(value) && value > 0)) throw new Error('Invalid asset bounds')
    // Only the visible body moves to the middle. Mounting references and connectors stay in devicePlacement.
    root.position.sub(center)
    return { root: root.clone(true), size }
  }))
  return cache.get(url)
}

/** The model, or nothing while it loads and when it cannot be loaded. */
export function useModel(url) {
  const [loaded, setLoaded] = useState(null), { invalidate } = useThree()
  useEffect(() => {
    let active = true
    if (url) loadModel(url).then(value => { if (active) { setLoaded({ url, ...value }); invalidate() } }).catch(() => {})
    return () => { active = false }
  }, [url, invalidate])
  return loaded?.url === url ? loaded : null
}
