// The 3D models of the furniture. scripts/author_furniture_models.py makes them with Blender. A file is loaded once, when a
// view first needs it, and becomes one shape (and one more for its glass), so all chairs of a plan are drawn in one go.
import { BoxGeometry, BufferAttribute, Color, DataTexture, DoubleSide, LinearFilter, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { furniturePiece } from '../furniture/catalog.js'
import { cornersOf, sizeOf, WALL_PULL } from '../furniture/placing.js'
import { readModel } from './loadModel.js'
import { GLASS } from './look3d.js'
import { pixel } from './planMarks.js'

/** From shiny to dull, as a picture. With it one material shows wood, cloth and steel: each part says where it is in it. */
function dullness() {
  const dots = Uint8Array.from({ length: 256 * 4 }, (_, index) => index >> 2), picture = new DataTexture(dots, 256, 1)
  picture.minFilter = picture.magFilter = LinearFilter; picture.needsUpdate = true
  return picture
}
export const FURNITURE_LOOK = { solid: new MeshStandardMaterial({ vertexColors: true, roughnessMap: dullness() }), glass: new MeshStandardMaterial({ ...GLASS, side: DoubleSide }) }

/** A shape with its color, times the shade that `light` has for each of its points, and with how dull it is. */
function painted(shape, color, dull, light) {
  const { count } = shape.attributes.position, colors = new Float32Array(count * 3), spots = new Float32Array(count * 2)
  for (let index = 0; index < count; index++) {
    const shade = light ? light.getX(index) : 1
    colors.set([color.r * shade, color.g * shade, color.b * shade], index * 3); spots.set([dull, .5], index * 2)
  }
  shape.setAttribute('color', new BufferAttribute(colors, 3)); shape.setAttribute('uv', new BufferAttribute(spots, 2))
  return shape
}
/** The other side of something thin, such as a leaf. */
function turnedOver(shape) {
  const back = shape.clone(), { array } = back.index, { normal } = back.attributes
  for (let at = 0; at < array.length; at += 3) [array[at], array[at + 1]] = [array[at + 1], array[at]]
  for (let at = 0; at < normal.array.length; at++) normal.array[at] = -normal.array[at]
  return back
}

/** The shapes of a model: `solid` has the color, the soft shade and the dullness of every part in it, `glass` is see-through. */
export function furnitureShapes(root) {
  const parts = { solid: [], glass: [] }
  root.updateMatrixWorld(true)
  root.traverse(({ isMesh, geometry, material, matrixWorld }) => {
    if (!isMesh) return
    const shape = geometry.clone().applyMatrix4(matrixWorld), light = shape.attributes.color
    for (const name of Object.keys(shape.attributes)) if (name !== 'position' && name !== 'normal') shape.deleteAttribute(name)
    if (material.transparent) { parts.glass.push(shape); return }
    parts.solid.push(painted(shape, material.color, material.roughness, light))
    if (material.side === DoubleSide) parts.solid.push(turnedOver(shape))
  })
  return Object.fromEntries(Object.entries(parts).filter(([, shapes]) => shapes.length).map(([look, shapes]) => {
    const all = mergeGeometries(shapes)
    shapes.forEach(shape => shape.dispose())
    return [look, all]
  }))
}
function plainBox(kind) {
  const [wide, deep, high] = furniturePiece(kind).size
  return { solid: painted(new BoxGeometry(wide, high, deep).translate(0, high / 2, 0), new Color('#e4ddd0'), .9) }
}

const asked = new Map(), ready = new Map()
/** The shapes of a kind of furniture, or nothing while they load. */
export const furnitureNow = kind => ready.get(kind) ?? null
/** Loads a kind of furniture. When its file cannot be read, a plain box of its size takes its place, and the next view asks again. */
export function loadFurniture(kind) {
  if (!asked.has(kind)) asked.set(kind, readModel(furniturePiece(kind).model).then(furnitureShapes).then(shapes => { ready.set(kind, shapes); return shapes }).catch(() => { asked.delete(kind); return plainBox(kind) }))
  return asked.get(kind)
}

const UP = new Vector3(0, 1, 0)
/** Where a piece of the plan stands in a 3D scene. The front of a model looks along +z, and a turn is clockwise from above. */
export function standOf(item, { sourceScale, unitsPerMeter: unit = 1, elevation = 0 }) {
  const [wide, deep, high] = sizeOf(item), usual = furniturePiece(item.kind).size
  return { position: [item.center.x * sourceScale, elevation, item.center.y * sourceScale], rotation: [0, -item.turn_degrees * Math.PI / 180, 0], scale: [unit * wide / usual[0], unit * high / usual[2], unit * deep / usual[1]] }
}
export const matrixOf = ({ position, rotation, scale }) => new Matrix4().compose(new Vector3(...position), new Quaternion().setFromAxisAngle(UP, rotation[1]), new Vector3(...scale))
/** What a piece covers of the floor, as corners [x, z] of the scene. */
export const floorOf = (item, { sourceScale, unitsPerMeter: unit = 1 }) => cornersOf(item, unit / sourceScale).map(({ x, y }) => [x * sourceScale, y * sourceScale])

/** How far in front of the middle of a piece the floor comes into sight, for someone who looks from behind it. `eye` is the camera as the
 *  piece sees it (to its right, up, to its front), and everything is in one unit. It is never more than `most`. */
export function floorInSight([right, up, ahead], [wide, deep, high], most) {
  const front = deep / 2, part = Math.min(high / Math.max(up, 1e-6), wide / 2 / Math.abs(right)) // of the way to the eye, until the sight is past the piece
  if (ahead >= front) return front
  return part < 1 ? Math.min(most, (front - part * ahead) / (1 - part)) : most
}
/** How far a wall pulls a piece that is held at a point of the plan, in pixels of the drawing: as far on the screen as on the flat plan, but no more than 80 cm. */
export function pullAt(point, camera, height, { sourceScale, unitsPerMeter: unit = 1, elevation = 0 }) {
  const far = camera.position.distanceTo(new Vector3(point.x * sourceScale, elevation, point.y * sourceScale))
  return Math.min(.8 * unit, WALL_PULL * pixel(camera, height) * far) / sourceScale
}
/** The way on the plan that an arrow key goes, as someone sees it: up is away from the camera. */
export function arrowWay(key, camera) {
  const { x, z } = camera.getWorldDirection(new Vector3()), up = Math.abs(x) > Math.abs(z) ? [Math.sign(x), 0] : [0, Math.sign(z) || -1]
  const way = { ArrowUp: up, ArrowRight: [-up[1], up[0]], ArrowDown: [-up[0], -up[1]], ArrowLeft: [up[1], -up[0]] }[key]
  return way ? { x: way[0], y: way[1] } : null
}
