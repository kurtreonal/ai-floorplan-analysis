import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import { deviceSign, nameSign } from './planMarks.js'

/** The size a sprite needs to be one pixel high on the screen, at any distance. */
const pixel = (camera, height) => 2 * Math.tan(camera.fov * Math.PI / 360) / height
const SIZES = { plain: 27, selected: 42, ask: 44 }
const nothing = () => null

/** Marks a device while it is too small to see. Close by, the device itself shows and the sign is gone. `onCover` is told
 *  whether the sign covers all of the device, which is then not drawn. That keeps a large plan quick. */
export function DeviceSign({ family, state = 'plain', size, onCover }) {
  const sprite = useRef(null), texture = useMemo(() => deviceSign(family, state), [family, state])
  const { camera, size: view } = useThree(), place = useMemo(() => new Vector3(), [])
  useFrame(() => {
    if (!sprite.current) return
    const one = pixel(camera, view.height), seen = size / (one * camera.position.distanceTo(sprite.current.getWorldPosition(place)))
    sprite.current.visible = state === 'ask' || seen < (state === 'selected' ? 34 : 24)
    sprite.current.scale.setScalar(SIZES[state] * one)
    onCover?.(sprite.current.visible && seen <= 16)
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
