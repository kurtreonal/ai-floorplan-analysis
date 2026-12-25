import { Spherical, Vector3 } from 'three'

/** How far away the camera stands, looking against `direction`, so that a box fits in the picture.
 *  `margin` is the part of the picture the box may fill; the rest is for the buttons around it. */
export function fitDistance({ width, height, depth }, direction, { fov, aspect, margin = .78 }) {
  const back = new Vector3(...direction).normalize(), right = new Vector3(0, 1, 0).cross(back)
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0)
  right.normalize()
  const up = back.clone().cross(right), tall = Math.tan(fov * Math.PI / 360) * margin, wide = tall * aspect
  let distance = 0
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const corner = new Vector3(x * width / 2, y * height / 2, z * depth / 2), near = corner.dot(back)
    distance = Math.max(distance, Math.abs(corner.dot(right)) / wide + near, Math.abs(corner.dot(up)) / tall + near)
  }
  return distance
}

/** A path around what the camera looks at, instead of straight through it. `turn` sets the angle
 *  to go round; without it the camera takes the short way. */
export function arc(from, to, turn) {
  const start = new Spherical().setFromVector3(from), end = new Spherical().setFromVector3(to)
  let angle = turn ?? end.theta - start.theta
  if (turn === undefined) angle -= Math.round(angle / (2 * Math.PI)) * 2 * Math.PI
  return share => new Vector3().setFromSpherical(new Spherical(start.radius + (end.radius - start.radius) * share, start.phi + (end.phi - start.phi) * share, start.theta + angle * share).makeSafe())
}
