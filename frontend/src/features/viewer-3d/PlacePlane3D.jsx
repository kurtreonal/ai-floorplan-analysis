import { useEffect, useState } from 'react'
import { useThree } from '@react-three/fiber'
import { DoubleSide } from 'three'
import { DeviceSign } from './PlanMarks3D.jsx'
import { sourcePointOnPlane } from './workPlaneDrawing.js'

const belongsTo = (object, id) => { for (; object; object = object.parent) if (object.userData?.vedDeviceId === id) return true; return false }

/** Puts a device where the floor is clicked. Its height follows from its type. The device `moves` can also be dragged there.
 *  With `onAim`, something else shows what is placed: it hears where the pointer is, and null when it is not on the floor. */
export function PlacePlane3D({ scene, family, moves = null, onPlace, onAim }) {
  const { get, setEvents } = useThree(), [point, setPoint] = useState(null)
  useEffect(() => {
    const previous = get().events.filter
    // While a device is being placed, a click on another device belongs to the floor behind it.
    setEvents({ filter: hits => [...(moves ? hits.filter(hit => belongsTo(hit.object, moves)) : []), ...hits.filter(hit => hit.object.name === 'place-plane')] })
    return () => setEvents({ filter: previous })
  }, [get, setEvents, moves])
  const at = event => sourcePointOnPlane(event.ray, scene.elevation, scene), aim = onAim ?? setPoint
  return <group>
    <mesh name="place-plane" position={[scene.width / 2, scene.elevation, scene.depth / 2]} rotation={[-Math.PI / 2, 0, 0]}
      onPointerMove={event => { event.stopPropagation(); aim(at(event)) }} onPointerOut={() => aim(null)}
      onClick={event => { event.stopPropagation(); if (event.delta > 4) return; const place = at(event); if (place) onPlace(place) }}>
      <planeGeometry args={[scene.width, scene.depth]}/><meshBasicMaterial transparent opacity={0} depthWrite={false} side={DoubleSide}/>
    </mesh>
    {point && <group position={[point.x * scene.sourceScale, scene.elevation, point.y * scene.sourceScale]}><DeviceSign family={family} state="selected" size={0}/></group>}
  </group>
}
