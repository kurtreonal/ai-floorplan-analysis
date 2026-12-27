import { deviceFamily } from '../detection-review/devicePresentation.js'
import { devicePlacement } from './devicePlacement.js'

/** Where to stand to see a device well: in front of its face and a little to the side, below a lamp, or above
 *  what lies on the floor. `lookAt` is its middle. The same idea as on the landing page. */
export function deviceView(placement, unit = 1, floor = 0) {
  const [x, y, z] = placement.position, large = Math.max(...placement.size)
  if (placement.mount === 'ceiling') {
    const far = Math.max(.75 * unit, large * 1.4)
    return { lookAt: [x, y, z], eye: [x + far * .3, Math.max(floor + .3 * unit, y - far * .72), z + far * .95] }
  }
  if (placement.mount === 'wall') {
    const far = Math.max(.6 * unit, large * 2.6), out = [Math.sin(placement.rotation), Math.cos(placement.rotation)]
    return { lookAt: [x, y, z], eye: [x + far * (out[0] + out[1] * .3), y + far * .22, z + far * (out[1] - out[0] * .3)] }
  }
  const far = Math.max(.7 * unit, large * 4)
  return { lookAt: [x, y, z], eye: [x + far * .25, y + far * .8, z + far * .65] }
}

/** Flies the camera of a plan to one of its devices. */
export function lookAtDevice(controls, scene, symbol) {
  const { eye, lookAt } = deviceView(devicePlacement(symbol, scene, symbol.presentation?.family || deviceFamily(symbol.classification?.name)), scene.unitsPerMeter ?? 1, scene.elevation)
  controls?.visit?.(eye, lookAt)
}
