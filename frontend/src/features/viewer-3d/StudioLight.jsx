import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, MathUtils, Vector3 } from 'three'
import { lightPool } from './planMarks.js'
import { lampPlaces } from './lamps.js'
import { FLOOR_LAYERS, glowTexture, LAMP, LIGHT, ON_FLOOR, WARM } from './look3d.js'
import { redrawShadows } from './shadows.js'

const nothing = () => null
const SHADED = 4 // so many of them stop at walls. A browser has room for only a few such pictures at once.
const STEPS = [2, 4, 8] // how many lamps throw real light. The steps keep the browser from preparing every surface again.

/** The light of the day, or of the night. `shape` changes when something that stops light has changed. */
export function StudioLight({ night = false, bounds, shape, unit = 1 }) {
  const { gl, scene, invalidate } = useThree(), look = LIGHT[night ? 'night' : 'day'], near = useRef(null)
  // The shadows are drawn again only when the plan or its light has changed, not for each picture.
  useEffect(() => { redrawShadows(scene); invalidate() }, [scene, invalidate, shape, bounds, night])
  useEffect(() => {
    const before = gl.toneMappingExposure
    // R3F owns the renderer and the scene; they are put back when this view closes.
    // eslint-disable-next-line react-hooks/immutability
    gl.toneMappingExposure = look.exposure; scene.environmentIntensity = look.around
    invalidate()
    return () => { gl.toneMappingExposure = before }
  }, [gl, scene, look, invalidate])
  // At night a weak light goes along with the camera, so a device up close is never black.
  useFrame(({ camera }) => near.current?.position.copy(camera.position))
  const { target, extent } = bounds
  return <>
    <color attach="background" args={[look.back]}/>
    <hemisphereLight args={look.sky}/>
    <directionalLight castShadow shadow-autoUpdate={false} position={[target[0] + extent * .4, target[1] + extent * 1.5, target[2] + extent * .6]} target-position={target} intensity={look.sun[1]} color={look.sun[0]} shadow-mapSize={[2048, 2048]}
      shadow-camera-left={-extent} shadow-camera-right={extent} shadow-camera-top={extent} shadow-camera-bottom={-extent} shadow-camera-far={extent * 5} shadow-normalBias={.015} shadow-bias={-.0001} shadow-radius={3}/>
    <directionalLight position={[-10, 8, -5]} intensity={look.side[1]} color={look.side[0]}/>
    <pointLight ref={near} color="#fff8ee" intensity={look.near * unit ** 2} distance={5 * unit} decay={2}/>
  </>
}

/** The lamps that are on. The nearest eight throw real light; the others glow and get a patch of light on the floor.
 *  `shape` changes when something that stops light has changed. */
export function Lamps3D({ lamps, shape, night = false, unit = 1, floor = 0 }) {
  const { invalidate } = useThree(), lights = useRef([]), marks = useRef(null)
  const count = STEPS.find(step => step >= lamps.length) ?? STEPS.at(-1), state = useRef({ places: [], levels: [] }), at = useMemo(() => new Vector3(), []), way = useMemo(() => new Vector3(), [])
  const glow = useMemo(() => glowTexture(), []), pool = useMemo(() => lightPool(), []), look = LIGHT[night ? 'night' : 'day']
  useEffect(() => () => glow?.dispose(), [glow])
  // What a lamp cannot reach is drawn again only when a lamp or the plan has changed, not for each picture.
  useEffect(() => {
    for (const light of lights.current) if (light?.castShadow) Object.assign(light.shadow, { autoUpdate: false, needsUpdate: true })
    invalidate()
  }, [lamps, shape, count, night, invalidate])
  useFrame(({ camera }, passed) => {
    const now = state.current, step = Math.min(passed, .05)
    // What the camera looks at on the floor, or the camera itself when it looks up.
    camera.getWorldDirection(way)
    const far = way.y < -.05 ? (camera.position.y - floor) / -way.y : 0
    at.copy(camera.position).addScaledVector(way, Math.min(Math.max(0, far), camera.far))
    const places = lampPlaces(Array.from({ length: count }, (_, index) => now.places[index] ?? null), lamps, at.toArray())
    let moving = false
    places.forEach((id, index) => {
      const light = lights.current[index], lamp = lamps.find(item => item.id === id)
      if (!light) return
      if (id !== now.places[index]) { now.levels[index] = 0; if (lamp) { light.position.set(lamp.position[0], lamp.position[1] - .24 * unit, lamp.position[2]); if (light.castShadow) light.shadow.needsUpdate = true } }
      const level = MathUtils.damp(now.levels[index] ?? 0, lamp ? 1 : 0, 9, step), close = lamp ? 1 - MathUtils.smoothstep(camera.position.distanceTo(light.position), .6 * unit, 3 * unit) : 0
      now.levels[index] = Math.abs(level - (lamp ? 1 : 0)) < .004 ? Number(Boolean(lamp)) : level
      // Right in front of a lamp its light is weaker, as an eye would see it.
      light.intensity = now.levels[index] * LAMP.power * look.lamp * unit ** LAMP.fade * (1 - close * .6)
      if (now.levels[index] !== Number(Boolean(lamp))) moving = true
    })
    now.places = places
    for (const { userData: { lampId }, children } of marks.current?.children ?? []) {
      const haze = children.find(part => part.isSprite), patch = children.find(part => part.isMesh)
      if (haze) haze.material.opacity = (night ? .9 : .6) * (1 - .85 * (1 - MathUtils.smoothstep(camera.position.distanceTo(haze.position), .6 * unit, 4 * unit)))
      if (patch) patch.visible = !places.includes(lampId)
    }
    if (moving) invalidate()
  })
  const size = 3.6 * unit
  if (!lamps.length) return null
  // Only the nearest lamps give real light. On a large plan the others show as patches on the floor and as this soft light.
  const rest = Math.max(0, 1 - count / lamps.length)
  return <group name="lamps">
    {rest > 0 && <ambientLight color={WARM} intensity={(night ? 1.1 : .3) * rest}/>}
    {Array.from({ length: count }, (_, index) => <pointLight key={index} ref={light => { lights.current[index] = light }} color={WARM} intensity={0} distance={LAMP.reach * unit} decay={LAMP.fade}
      castShadow={index < SHADED} shadow-mapSize={[512, 512]} shadow-bias={-.004} shadow-normalBias={.05 * unit} shadow-radius={4} shadow-camera-near={.12 * unit}/>)}
    <group ref={marks}>{lamps.map(({ id, position }) => <group key={id} userData={{ lampId: id }}>
      {glow && <sprite name="lamp-glow" position={[position[0], position[1] - .12 * unit, position[2]]} scale={LAMP.glow * unit} renderOrder={22} raycast={nothing}><spriteMaterial map={glow} blending={AdditiveBlending} depthTest={false} depthWrite={false} transparent opacity={0}/></sprite>}
      {pool && <mesh name="lamp-patch" renderOrder={2} visible={false} position={[position[0], floor + FLOOR_LAYERS.lamp.height * unit, position[2]]} rotation={[-Math.PI / 2, 0, 0]} raycast={nothing}><planeGeometry args={[size, size]}/><meshBasicMaterial map={pool} color={night ? '#ffc48e' : '#fff'} {...ON_FLOOR} {...FLOOR_LAYERS.lamp.offset} opacity={night ? .85 : .8} toneMapped={false}/></mesh>}
    </group>)}</group>
  </group>
}
