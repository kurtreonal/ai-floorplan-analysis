// How wiring is drawn in 3D: round pipes with swept bends, as on the landing page. Only for the look. The stored
// points, the measured lengths and the quantities never come from here.
import { GreaterDepth, MeshStandardMaterial, SphereGeometry, TubeGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { PIPE } from '../viewer-3d/look3d.js'
import { WIRING_COLORS } from './wiringDesign.js'
import { wiringRenderPath } from './wiringPresentation.js'

/** The colors of the flat plan, made brighter for the dark floors. They keep their meaning; ceiling wiring has the orange of the landing page. */
export const PIPE_COLORS = Object.freeze({ ...WIRING_COLORS, ceiling: '#fa8e01', wall: '#e06f3f', underground: '#4b86ff', unresolved: '#e5b93c', selected: '#ff4a40', connected: '#4b86ff' })
const inSolid = new Map(Object.entries(WIRING_COLORS).map(([name, color]) => [color, PIPE_COLORS[name]]))
export const pipeColor = color => inSolid.get(color) ?? color

const EPS = 1e-6, key = point => point.map(value => value.toFixed(5)).join()
/** Where the wiring turns down to a device, one piece ends and the next begins in another color. This lets the first one go
 *  round the bend, so that no sharp corner shows. A place where more wires meet stays exactly where it is. */
export function sweptRuns(runs, bend) {
  const result = runs.map(run => ({ ...run, points: [...run.points], anchors: [...(run.anchors ?? [])] })), uses = new Map(), ends = new Map()
  for (const run of result) run.points.forEach((point, index) => {
    const at = key(point)
    uses.set(at, (uses.get(at) ?? 0) + 1)
    if (!index || index === run.points.length - 1) ends.set(at, [...(ends.get(at) ?? []), { run, first: !index, point }])
  })
  for (const [at, pair] of ends) {
    if (pair.length !== 2 || uses.get(at) !== 2 || pair[0].run === pair[1].run || pair[0].run.ownerId !== pair[1].run.ownerId) continue
    const [keeps, gives] = pair[0].run.segment?.previewDrop ? [pair[1], pair[0]] : pair, corner = new Vector3(...keeps.point)
    const before = new Vector3(...keeps.run.points.at(keeps.first ? 1 : -2)), after = new Vector3(...gives.run.points.at(gives.first ? 1 : -2)), way = after.clone().sub(corner), long = way.length()
    way.normalize()
    if (Math.abs(way.dot(corner.clone().sub(before).normalize())) > .99) continue
    const next = corner.addScaledVector(way, Math.min(bend, long * .45)).toArray()
    if (keeps.first) keeps.run.points.unshift(next); else keeps.run.points.push(next)
    gives.run.points[gives.first ? 0 : gives.run.points.length - 1] = next
    for (const run of [keeps.run, gives.run]) run.anchors = [...run.anchors.filter(anchor => key(anchor) !== at), next]
  }
  return result
}

/** The path in short pieces with gaps between them, for wiring that is only suggested. */
export function dashes(points, dash, gap) {
  const pieces = []
  let piece = [points[0]], left = dash, on = true
  points.slice(1).forEach((end, index) => {
    let start = points[index], long = start.distanceTo(end)
    while (long > left) {
      start = start.clone().lerp(end, left / long); long = start.distanceTo(end)
      if (on) { piece.push(start); pieces.push(piece) }
      on = !on; piece = [start]; left = on ? dash : gap
    }
    left -= long
    if (on && long > EPS) piece.push(end)
  })
  if (on && piece.length > 1) pieces.push(piece)
  return pieces
}

const ROUND = 10
/** One pipe as a single shape with round ends, or the pieces of a suggested one. Nothing when the run has no length. */
export function pipeGeometry(run, radius, { dashed = false, bend = PIPE.bend / PIPE.radius * radius } = {}) {
  const path = wiringRenderPath(run.points, radius, run.anchors, bend)
  if (!path) return null
  const lines = dashed ? dashes(path.points, radius * 12, radius * 8) : [path.points]
  const shapes = lines.flatMap(points => {
    const line = wiringRenderPath(points.map(point => point.toArray()), radius, points.map(point => point.toArray()), 0)
    return line ? [new TubeGeometry(line, line.points.length - 1, radius, ROUND, false), ...[points[0], points.at(-1)].map(({ x, y, z }) => new SphereGeometry(radius, ROUND, 6).translate(x, y, z))] : []
  })
  const whole = shapes.length ? mergeGeometries(shapes) : null
  for (const shape of shapes) shape.dispose()
  return whole && { path, geometry: whole }
}

const THIN = 1.15 // pixels: a pipe never gets thinner than twice this, so that wiring shows on a large plan
/** The surface of a pipe. `hidden` draws only the part behind something, faintly, so that wiring in a wall can still be followed. */
export function pipeMaterial(color, { radius, opacity = 1, hidden = false }) {
  const material = new MeshStandardMaterial({ color: pipeColor(color), emissive: pipeColor(color), emissiveIntensity: PIPE.glow, roughness: .42, metalness: 0, transparent: hidden || opacity < 1, opacity: hidden ? opacity * .42 : opacity, depthWrite: !hidden && opacity >= 1 })
  if (hidden) material.depthFunc = GreaterDepth
  material.userData.pixel = { value: 0 }
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uPixel: material.userData.pixel, uRadius: { value: radius } })
    shader.vertexShader = `uniform float uPixel; uniform float uRadius;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed += normal * max(0., uPixel * -(modelViewMatrix * vec4(position, 1.)).z - uRadius);`)
  }
  material.customProgramCacheKey = () => 'pipe'
  return material
}
/** Tells the pipes how large one pixel is, for a view of this height. */
export function keepVisible(materials, camera, height) {
  for (const material of materials) material.userData.pixel.value = THIN * 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, height)
}
