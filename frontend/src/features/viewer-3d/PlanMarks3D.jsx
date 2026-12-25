import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import { deviceSign, lightPool, nameSign } from './planMarks.js'

/** The size a sprite needs to be one pixel high on the screen, at any distance. */
const pixel = (camera, height) => 2 * Math.tan(camera.fov * Math.PI / 360) / height
const SIZES = { plain: 27, selected: 42, ask: 44 }
const nothing = () => null

/** Marks a device while it is too small to see. Close by, the device itself shows and the sign is gone. */
export function DeviceSign({ family, state = 'plain', size }) {
  const sprite = useRef(null), texture = useMemo(() => deviceSign(family, state), [family, state])
  const { camera, size: view } = useThree(), place = useMemo(() => new Vector3(), [])
  useFrame(() => {
    if (!sprite.current) return
    const one = pixel(camera, view.height), seen = size / (one * camera.position.distanceTo(sprite.current.getWorldPosition(place)))
    sprite.current.visible = state === 'ask' || seen < (state === 'selected' ? 34 : 24)
    sprite.current.scale.setScalar(SIZES[state] * one)
  })
  if (!texture) return null
  return <sprite ref={sprite} name="device-sign" renderOrder={state === 'plain' ? 30 : 31} scale={SIZES[state] * pixel(camera, view.height)}>
    <spriteMaterial map={texture} sizeAttenuation={false} depthTest={false} depthWrite={false} transparent toneMapped={false}/>
  </sprite>
}

function RoomName({ room, elevation, onSelect }) {
  const sprite = useRef(null), sign = useMemo(() => nameSign(room.name), [room.name]), { camera, size } = useThree()
  useFrame(() => {
    if (!sprite.current || !sign) return
    const one = pixel(camera, size.height)
    sprite.current.scale.set(sign.width * one, sign.height * one, 1)
  })
  if (!sign) return null
  const one = pixel(camera, size.height)
  return <sprite ref={sprite} name="room-name" userData={{ roomId: room.id }} position={[room.middle.x, elevation, room.middle.y]} renderOrder={25} scale={[sign.width * one, sign.height * one, 1]}
    {...(onSelect ? { onClick: event => { event.stopPropagation(); onSelect(room.id, event) } } : { raycast: nothing })}>
    <spriteMaterial map={sign.texture} sizeAttenuation={false} depthTest={false} depthWrite={false} transparent toneMapped={false}/>
  </sprite>
}

/** The names of the rooms, on their floors. */
export function RoomNames({ rooms, elevation = 0, onSelect }) {
  return <group name="room-names">{rooms.filter(room => room.name && room.middle).map(room => <RoomName key={room.id} room={room} elevation={elevation} onSelect={onSelect}/>)}</group>
}

const LIGHTS = ['round-light', 'linear-light', 'troffer']
/** A soft patch of light on the floor under each ceiling light. It shows where the lights are, not how strong they are. */
export function LightPools({ scene }) {
  const texture = useMemo(() => lightPool(), []), size = 3.6 * (scene.unitsPerMeter ?? 1)
  if (!texture) return null
  return <group name="light-pools">{scene.symbols.filter(symbol => LIGHTS.includes(symbol.presentation?.family)).map(({ id, position }) => <mesh key={id} position={[position[0], scene.elevation + .004 * size, position[2]]} rotation={[-Math.PI / 2, 0, 0]} raycast={nothing}>
    <planeGeometry args={[size, size]}/><meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false}/>
  </mesh>)}</group>
}
