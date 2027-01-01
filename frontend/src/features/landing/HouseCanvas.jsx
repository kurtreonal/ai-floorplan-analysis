import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, MathUtils, Spherical, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { HOUSE, LIGHTS, PLAN, heightOf } from './house.js'
import { glowTexture, LAMP, LIGHT, NIGHT, WARM } from '../viewer-3d/look3d.js'
import { buildConduit, buildDevice, buildFurniture, buildGround, buildHouse, place, poseOf } from './houseModel.js'

const FOV = 27
const STILL = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const ease = (part) => (part < 0.5 ? 4 * part ** 3 : 1 - (2 - 2 * part) ** 3 / 2)

/** Straight above, so the floor covers the flat plan exactly. */
const ABOVE = new Vector3(0, PLAN.height / PLAN.scale / 2 / Math.tan(MathUtils.degToRad(FOV / 2)), 0)
const planMiddle = place((PLAN.width / 2 - PLAN.left) / PLAN.scale, (PLAN.height / 2 - PLAN.top) / PLAN.scale)

function useHouse() {
  const [built] = useState(() => ({ ...buildHouse(), ground: buildGround() }))
  useEffect(() => () => { built.dispose(); built.ground.geometry.dispose(); built.ground.material.map.dispose(); built.ground.material.dispose() }, [built])
  return built
}

function useGlow() {
  const texture = useMemo(() => glowTexture(), [])
  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

/** The furniture, or nothing while its models load. */
function useFurniture() {
  const [furniture, setFurniture] = useState(null)
  useEffect(() => {
    let current = true
    const made = buildFurniture()
    made.then((group) => { if (current) setFurniture(group) })
    return () => { current = false; made.then((group) => group.children.forEach((mesh) => mesh.geometry.dispose())) }
  }, [])
  return furniture
}

/** The devices of the plan as real models, loaded once and shared. */
function useDevices(devices) {
  const [models, setModels] = useState(null)
  useEffect(() => {
    let current = true
    Promise.all(devices.map(async (device) => [device, await buildDevice(device)])).then((list) => { if (current) setModels(list) }, () => { if (current) setModels([]) })
    return () => { current = false }
  }, [devices])
  return models
}

/**
 * start: 'dark' (the lamps and wiring come on), 'plan' (the flat plan rises into the house) or 'done'.
 * pins: a Map of room to the button that belongs on its lamp. focus: a device to look at up close.
 */
function Scene({ devices, lit, start, angle, spin, focus, pins, onCompiled, onReady, onPick }) {
  const { camera, gl, scene, size, invalidate, setDpr } = useThree()
  const { house, watch, ground } = useHouse(), glow = useGlow(), models = useDevices(devices), furniture = useFurniture()
  const pipes = useMemo(() => buildConduit(devices), [devices])
  const body = useRef(null), fill = useRef(null), moon = useRef(null), lamps = useRef(new Map()), controls = useRef(null)
  const now = useRef({ rise: start === 'plan' && !STILL ? 0 : 1, draw: start === 'dark' && !STILL ? 0 : 1, level: {}, clock: 0, ready: false, trip: null, slow: 0, close: 0 })
  useEffect(() => () => pipes.dispose(), [pipes])

  // Far enough to show the whole house in this shape of picture.
  const home = useMemo(() => {
    const up = Math.tan(MathUtils.degToRad(FOV / 2)) * 0.97, across = (up * size.width) / Math.max(1, size.height)
    const at = new Vector3(0, 0.6, 0), back = new Vector3().setFromSpherical(new Spherical(1, 0.86, angle))
    const right = new Vector3(0, 1, 0).cross(back).normalize(), above = back.clone().cross(right)
    let away = 0
    for (const x of [0, HOUSE.width]) for (const y of [0, HOUSE.depth]) for (const height of [-0.3, HOUSE.ceiling]) {
      const corner = place(x, y, height).sub(at)
      away = Math.max(away, corner.dot(back) + Math.max(Math.abs(corner.dot(right)) / across, Math.abs(corner.dot(above)) / up))
    }
    return { eye: back.multiplyScalar(away).add(at), at }
  }, [size.width, size.height, angle])

  function travel(eye, at, seconds, lift = 0) {
    now.current.trip = { from: camera.position.clone(), fromAt: controls.current.target.clone(), eye, at, seconds: STILL ? 0.001 : seconds, lift, part: 0 }
    controls.current.enabled = false
    invalidate()
  }

  function lookAt(device) {
    const { eye, at } = poseOf(device)
    travel(eye, at, 1.15, 0.8)
  }

  useEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement)
    Object.assign(orbit, { enableZoom: false, enablePan: false, enableDamping: true, dampingFactor: 0.09, minPolarAngle: 0, maxPolarAngle: 1.32, rotateSpeed: 0.55 })
    orbit.addEventListener('change', () => invalidate())
    controls.current = orbit
    return () => orbit.dispose()
  }, [camera, gl, invalidate])

  // Where the camera begins, and again when the picture changes shape.
  const begun = useRef(false)
  useEffect(() => {
    const flat = start === 'plan' && !STILL && !begun.current
    camera.position.copy(flat ? ABOVE.clone().add(planMiddle).add(new Vector3(0, 0, 0.01)) : home.eye)
    controls.current.target.copy(flat ? planMiddle : home.at)
    controls.current.update()
    begun.current = true
    invalidate()
  }, [camera, home, start, invalidate])

  useEffect(() => {
    const close = devices.find((device) => device.id === focus)
    now.current.near = Boolean(close)
    if (!now.current.ready) return
    if (close) lookAt(close)
    else travel(home.eye, home.at, 1, 0.8)
  }, [focus]) // eslint-disable-line react-hooks/exhaustive-deps -- only a new choice moves the camera

  useEffect(() => {
    if (!spin || !now.current.ready) return
    const { target } = controls.current, around = new Spherical().setFromVector3(camera.position.clone().sub(target))
    around.theta += spin.way * (Math.PI / 4)
    travel(new Vector3().setFromSpherical(around).add(target), target.clone(), 0.55)
  }, [spin]) // eslint-disable-line react-hooks/exhaustive-deps

  // Shadows are drawn again only when something that throws one has changed.
  function shade(lights = [moon.current, ...[...lamps.current.values()].map(({ light }) => light)]) {
    for (const { shadow } of lights) Object.assign(shadow, { autoUpdate: false, needsUpdate: true })
  }

  useEffect(() => {
    if (!models || !furniture) return undefined
    shade()
    pipes.draw(now.current.draw)
    let current = true
    if (now.current.ready) invalidate()
    else gl.compileAsync(scene, camera).catch(() => {}).then(() => {
      if (!current) return
      now.current.ready = true
      onCompiled()
      onReady?.()
      if (now.current.near) lookAt(devices.find((device) => device.id === focus))
      else if (start === 'plan') travel(home.eye, home.at, 1.7)
      invalidate()
    })
    return () => { current = false }
  }, [models, furniture]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { invalidate() }, [lit, invalidate])

  useFrame((_, passed) => {
    if (!controls.current) return
    const state = now.current, step = Math.min(passed, 0.05)
    let moving = false
    if (state.ready) {
      state.clock += step
      if (state.rise < 1) { state.rise = Math.min(1, state.rise + step / 1.5); moving = true; shade(state.rise < 1 ? [moon.current] : undefined) }
      if (state.draw < 1) { state.draw = Math.min(1, state.draw + step / 1.9); pipes.draw(1 - (1 - state.draw) ** 2); moving = true }
      const { trip } = state
      if (trip) {
        trip.part = Math.min(1, trip.part + step / trip.seconds)
        const part = ease(trip.part), turnFrom = new Spherical().setFromVector3(trip.from.clone().sub(trip.fromAt)), turnTo = new Spherical().setFromVector3(trip.eye.clone().sub(trip.at))
        const turn = MathUtils.euclideanModulo(turnTo.theta - turnFrom.theta + Math.PI, 2 * Math.PI) - Math.PI
        controls.current.target.lerpVectors(trip.fromAt, trip.at, part)
        camera.position.setFromSphericalCoords(MathUtils.lerp(turnFrom.radius, turnTo.radius, part), MathUtils.lerp(turnFrom.phi, turnTo.phi, part), turnFrom.theta + turn * part).add(controls.current.target)
        camera.position.add(new Vector3(0, Math.sin(part * Math.PI) * trip.lift, 0))
        moving = true
        if (trip.part === 1) { state.trip = null; controls.current.enabled = true }
      }
    }
    body.current.scale.y = Math.max(0.004, ease(state.rise))
    controls.current.maxPolarAngle = state.trip || state.near ? 3 : 1.32 // a lamp is seen from below, the house never is
    if (controls.current.update()) moving = true
    camera.lookAt(controls.current.target)
    watch(camera)
    state.close = MathUtils.damp(state.close, state.near ? 1 : 0, 6, step)
    fill.current.position.copy(camera.position).add(new Vector3(-0.35, 0.5, -0.35))
    const atLamp = devices.find((device) => device.id === focus)?.kind === 'light' ? state.close : 0 // a lit lamp needs less light around it
    fill.current.intensity = state.close * (0.85 - atLamp * 0.8)
    LIGHTS.forEach(({ id, room }, index) => {
      const lamp = lamps.current.get(room), there = devices.some((device) => device.id === id && device.kind === 'light')
      const wait = start === 'dark' && !STILL ? 1 + index * 0.22 : 0, on = there && lit.has(room) && state.ready && state.rise === 1 && state.clock >= wait
      const before = state.level[room] ?? (start === 'done' && on ? 1 : 0), level = STILL || Math.abs(before - on) < 0.004 ? Number(on) : MathUtils.damp(before, on ? 1 : 0, 9, step)
      state.level[room] = level
      lamp.light.intensity = level * LAMP.power * (1 - atLamp * 0.85)
      lamp.glow.material.opacity = level * (0.9 - state.close * 0.72)
      lamp.glow.visible = level > 0.01
      const lens = models?.find(([device]) => device.id === id)?.[1].userData.lens
      if (lens) lens.emissiveIntensity = level * (1.25 - atLamp * 0.5)
      if (level !== Number(on) || (state.ready && lit.has(room) && there && !on)) moving = true
    })
    for (const [room, button] of pins.current) {
      const light = LIGHTS.find((item) => item.room === room), at = place(light.x, light.y, heightOf(light)).project(camera)
      button.style.setProperty('transform', `translate(${((at.x + 1) / 2) * size.width}px, ${((1 - at.y) / 2) * size.height}px) translate(-50%, -50%)`)
    }
    // A slow computer gets fewer dots instead of a jerky picture.
    if (moving && state.ready) { state.slow = passed > 0.045 ? state.slow + 1 : Math.max(0, state.slow - 1); if (state.slow === 24) setDpr(1) }
    if (moving) invalidate()
  })

  return <>
    <hemisphereLight args={LIGHT.night.sky}/>
    <directionalLight ref={moon} color={LIGHT.night.sun[0]} intensity={LIGHT.night.sun[1]} position={[-7, 13, -4]} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-9} shadow-camera-right={9} shadow-camera-top={9} shadow-camera-bottom={-9} shadow-camera-far={34} shadow-bias={-0.0004} shadow-normalBias={0.03} shadow-radius={5}/>
    <pointLight ref={fill} color="#fff8ee" intensity={0} distance={5}/>
    <primitive object={ground} dispose={null}/>
    <group ref={body}>
      <primitive object={house} dispose={null}/>
      {furniture && <primitive object={furniture} dispose={null}/>}
      <primitive object={pipes.group} dispose={null}/>
      {models?.map(([device, model]) => <group key={`${device.id} ${device.kind}`} onClick={onPick && ((event) => { event.stopPropagation(); if (event.delta < 6) onPick(device.id) })}
        onPointerOver={onPick && (() => { gl.domElement.style.cursor = 'pointer' })} onPointerOut={onPick && (() => { gl.domElement.style.cursor = '' })}>
        <primitive object={model} dispose={null}/>
        {onPick && <mesh position={model.position}><sphereGeometry args={[0.24, 8, 6]}/><meshBasicMaterial colorWrite={false} depthWrite={false}/></mesh>}
      </group>)}
      {LIGHTS.map((device) => <group key={device.id} position={place(device.x, device.y, heightOf(device) - 0.24)}>
        <pointLight ref={(light) => { if (light) lamps.current.set(device.room, { ...lamps.current.get(device.room), light }) }} color={WARM} intensity={0} distance={LAMP.reach} decay={LAMP.fade} castShadow shadow-mapSize={[512, 512]} shadow-bias={-0.004} shadow-normalBias={0.05} shadow-radius={4} shadow-camera-near={0.12}/>
        <sprite ref={(sprite) => { if (sprite) lamps.current.set(device.room, { ...lamps.current.get(device.room), glow: sprite }) }} scale={LAMP.glow}><spriteMaterial map={glow} blending={AdditiveBlending} depthWrite={false} transparent opacity={0}/></sprite>
      </group>)}
    </group>
  </>
}

export default function HouseCanvas(props) {
  const [compiled, setCompiled] = useState(false) // drawing before that would freeze the page
  return <Canvas frameloop={compiled ? 'demand' : 'never'} shadows="percentage" dpr={[1, 1.75]} camera={{ fov: FOV, near: 0.08, far: 90 }} gl={{ antialias: true, powerPreference: 'high-performance' }} scene={{ background: null }}
    onCreated={({ gl }) => { gl.setClearColor(NIGHT); gl.toneMappingExposure = LIGHT.night.exposure; gl.debug.checkShaderErrors = import.meta.env.DEV }} aria-hidden="true" className="[&_canvas]:touch-pan-y!"><Scene {...props} onCompiled={() => setCompiled(true)}/></Canvas>
}
