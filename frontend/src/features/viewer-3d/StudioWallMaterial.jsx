import { DoubleSide } from 'three'
import { SURFACE } from './look3d.js'

export function StudioWallMaterial({ mode = 'full', selected = false, pale = false }) {
  return <meshStandardMaterial color={pale ? selected ? '#7fa2f0' : SURFACE.plaster : selected ? '#e87748' : '#f2eee5'} roughness={.94} metalness={0}
    side={DoubleSide}
    transparent={mode==='xray'} opacity={mode==='xray' ? .16 : 1} depthWrite={mode!=='xray'} />
}
