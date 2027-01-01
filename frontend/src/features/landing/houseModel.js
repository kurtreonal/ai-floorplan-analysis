// The sample house as Three.js objects: walls, floors, conduit, and the models of the furniture and the VED devices.
// Walls, floors and conduit are made here in code. Plan x and y become x and z; heights go up.
import {
  Box3, BoxGeometry, CanvasTexture, CurvePath, DoubleSide, EdgesGeometry, Group, LineBasicMaterial,
  LineCurve3, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, QuadraticBezierCurve3, ShaderMaterial,
  SRGBColorSpace, TubeGeometry, Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { furniturePiece } from '../furniture/catalog.js'
import { cornersOf, sizeOf } from '../furniture/placing.js'
import { chanceFrom, drawPlanks, drawTiles } from '../viewer-3d/floorLook.js'
import { FURNITURE_LOOK, loadFurniture, matrixOf, standOf } from '../viewer-3d/furnitureModels.js'
import { readModel } from '../viewer-3d/loadModel.js'
import { GLASS, LENS, PIPE, SURFACE } from '../viewer-3d/look3d.js'
import { CUT, HOUSE, WALL_PARTS, conduit, heightOf, onWall } from './house.js'

const SILL = 0.85, HEAD = 2.1
export const place = (x, y, height = 0) => new Vector3(x - HOUSE.width / 2, height, y - HOUSE.depth / 2)

// Every surface is of one kind, two-sided or see-through, without reflections of the surroundings.
// A browser needs time to prepare for each kind it meets, and the page must not freeze.
const plain = (color, roughness = 0.85, more) => new MeshStandardMaterial({ color, roughness, side: DoubleSide, ...more })
const materials = () => ({ plaster: plain(SURFACE.plaster, 0.94), slab: plain(SURFACE.slab, 0.95), trim: plain('#f2efe8', 0.5), glass: plain(GLASS.color, GLASS.roughness, GLASS) })

/** Collects boxes by what they are made of. A box stands on `height`, with its middle at x, y of the plan. */
function collector() {
  const shapes = new Map()
  return {
    box(name, [wide, deep, high], [x, y, height = 0], { turn = 0, soft = 0.02 } = {}) {
      const box = soft ? new RoundedBoxGeometry(wide, high, deep, 3, Math.min(soft, wide / 2.01, deep / 2.01, high / 2.01)) : new BoxGeometry(wide, high, deep), at = place(x, y, height + high / 2)
      shapes.set(name, [...(shapes.get(name) ?? []), (box.index ? box.toNonIndexed() : box).rotateY(turn).translate(at.x, at.y, at.z)])
    },
    meshes: palette => [...shapes].map(([name, list]) => {
      const mesh = new Mesh(mergeGeometries(list), palette[name])
      mesh.castShadow = name !== 'glass'
      mesh.receiveShadow = true
      return mesh
    }),
  }
}

// ---- Floor: planks and tiles, with soft shade along the walls and under the furniture ----------
const DOTS = 190 // per meter
function drawFloor() {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d')
  canvas.width = HOUSE.width * DOTS
  canvas.height = HOUSE.depth * DOTS
  const chance = chanceFrom()
  pen.scale(DOTS, DOTS)
  drawPlanks(pen, HOUSE.width, HOUSE.depth, chance)
  for (const [area, size, light] of [[[7.6, 0, 11, 3], 0.3, 74], [[7.6, 3, 11, 8], 0.6, 64]]) {
    const [x0, y0, x1, y1] = area
    pen.save()
    pen.beginPath(); pen.rect(x0, y0, x1 - x0, y1 - y0); pen.clip()
    drawTiles(pen, area, size, light, chance)
    pen.restore()
  }
  pen.filter = `blur(${0.12 * DOTS}px)`
  pen.fillStyle = 'rgb(20 12 6 / .55)'
  for (const { vertical, across, from, to, kind } of WALL_PARTS) if (kind === 'wall' || kind === 'window') pen.fillRect(...(vertical ? [across - 0.14, from, 0.28, to - from] : [from, across - 0.14, to - from, 0.28]))
  for (const item of FURNITURE) if (item.kind !== 'rug') {
    const part = furniturePiece(item.kind).place === 'wall' ? 1 : 0.65 // less under a table on legs
    pen.beginPath()
    for (const { x, y } of cornersOf({ ...item, size_meters: sizeOf(item).map(value => value * part) }, 1)) pen.lineTo(x, y)
    pen.fill()
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

// ---- Furniture: the models of the plans in 3D. It leaves every device and doorway free. ----------
/** Where each piece has its middle, in meters, and its turn in degrees. With 0 its back is at the top of the plan. */
export const FURNITURE = [
  // Bedroom 1
  ['bed_double', 1.95, 1.115], ['night_table', 0.935, 0.3], ['night_table', 2.965, 0.3], ['chest_of_drawers', 0.32, 2.9, 270],
  // Bedroom 2
  ['bed_single', 5.95, 1.09], ['night_table', 5.185, 0.3], ['desk_with_chair', 6.96, 2.85, 90],
  // Bathroom
  ['shower', 10.46, 0.54], ['toilet', 8.5, 0.44], ['wash_basin', 10.68, 2.2, 90],
  // Living room
  ['rug', 5.45, 6.05, 0, [2.9, 2, 0.015]], ['sofa', 5.5, 7.47, 180], ['coffee_table', 5.45, 6.15], ['tv_bench', 6.45, 3.9],
  ['armchair', 1.34, 5.2, 297], ['side_table', 1.5, 6.1], ['plant', 0.46, 7.5],
  // Kitchen
  ['kitchen_counter', 8.71, 7.61, 180], ['kitchen_sink', 9.81, 7.61, 180], ['stove', 10.61, 7.6, 180], ['fridge', 10.57, 3.43, 90], ['dining_set_round', 9.3, 5.55],
].map(([kind, x, y, turn = 0, size]) => ({ kind, center: { x, y }, turn_degrees: turn, ...size && { size_meters: size } }))

/** The furniture as one shape, and one more for its glass. */
export async function buildFurniture() {
  const parts = { solid: [], glass: [] }, group = new Group(), corner = new Matrix4().setPosition(place(0, 0))
  await Promise.all(FURNITURE.map(async item => {
    const there = corner.clone().multiply(matrixOf(standOf(item, { sourceScale: 1 })))
    for (const [look, shape] of Object.entries(await loadFurniture(item.kind))) parts[look].push(shape.clone().applyMatrix4(there))
  }))
  for (const [look, shapes] of Object.entries(parts)) if (shapes.length) {
    const mesh = new Mesh(mergeGeometries(shapes), FURNITURE_LOOK[look])
    shapes.forEach(shape => shape.dispose())
    mesh.castShadow = look === 'solid'
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

// ---- The house ----------------------------------------------------------------------------------
const NOWHERE = () => new ShaderMaterial({ vertexShader: 'void main(){gl_Position=vec4(2.,2.,2.,1.);}', fragmentShader: 'void main(){discard;}' })

/** Walls and floors. `watch(camera)` clears the outer walls that would hide the rooms. */
export function buildHouse() {
  const house = new Group(), palette = materials(), low = collector(), owned = [...Object.values(palette)]
  const wall = HOUSE.wall, span = ({ vertical, across, from, to }, thick = wall) => [vertical ? [thick, to - from] : [to - from, thick], vertical ? [across, (from + to) / 2] : [(from + to) / 2, across]]
  const block = (into, name, part, bottom, top, thick, soft = 0) => { const [size, at] = span(part, thick); into.box(name, [...size, top - bottom], [...at, bottom], { soft }) }
  // Frame and glass of a window between two heights.
  const window = (into, part, bottom, top, closed) => {
    const frame = 0.05, { from, to } = part
    block(into, 'glass', part, bottom, top, 0.012)
    if (closed) block(into, 'trim', part, top - frame, top, 0.09)
    for (const at of [from, (from + to) / 2 - frame / 2, to - frame]) block(into, 'trim', { ...part, from: at, to: at + frame }, bottom, top, 0.09)
  }
  const ghosts = [], casters = [], sides = new Map()
  for (const part of WALL_PARTS) {
    const { kind, outside } = part
    if (kind === 'wall') block(low, 'plaster', part, 0, CUT)
    if (kind === 'window') { block(low, 'plaster', part, 0, SILL); block(low, 'trim', part, SILL - 0.04, SILL, wall + 0.05); window(low, part, SILL, CUT) }
    if (kind === 'door') {
      const long = part.to - part.from - 0.06, inward = part.across === 3 ? 1 : -1, open = 1.25 // how far the door stands open
      low.box('trim', [long, 0.04, CUT], [part.from + 0.03 + (Math.cos(open) * long) / 2, part.across + (inward * Math.sin(open) * long) / 2], { turn: -inward * open, soft: 0.005 })
    }
    // Above the cut: a see-through wall, the same wall as a solid for the far sides, and one that only throws shade.
    const above = kind === 'wall' ? CUT : kind === 'gap' ? 2.25 : HEAD
    const [size, at] = span(part), ghost = new BoxGeometry(size[0], HOUSE.ceiling - above, size[1]), spot = place(...at, (HOUSE.ceiling + above) / 2)
    ghosts.push(ghost.translate(spot.x, spot.y, spot.z))
    const shade = kind === 'wall' ? 0 : above
    casters.push(new BoxGeometry(size[0], HOUSE.ceiling + 0.3 - shade, size[1]).translate(spot.x, (HOUSE.ceiling + 0.3 + shade) / 2, spot.z))
    if (outside) {
      const key = outside.join(), side = sides.get(key) ?? { outside, into: collector() }
      sides.set(key, side)
      block(side.into, 'plaster', part, above, HOUSE.ceiling)
      if (kind === 'window') window(side.into, part, CUT, HEAD, true)
    }
  }
  low.box('slab', [HOUSE.width + 0.7, HOUSE.depth + 0.7, 0.3], [HOUSE.width / 2, HOUSE.depth / 2, -0.32], { soft: 0.03 })
  const rooms = low.meshes(palette)

  const floor = new Mesh(new PlaneGeometry(HOUSE.width, HOUSE.depth).rotateX(-Math.PI / 2), plain('#ffffff', 0.62, { map: drawFloor() }))
  floor.position.y = 0.002
  floor.receiveShadow = true
  const joined = mergeGeometries(ghosts)
  const ghost = new Mesh(joined, new MeshBasicMaterial({ color: '#fff3dd', transparent: true, opacity: 0.028, depthWrite: false }))
  const edges = new LineSegments(mergeGeometries(ghosts.map((shape) => new EdgesGeometry(shape))), new LineBasicMaterial({ color: '#fff3dd', transparent: true, opacity: 0.09, depthWrite: false }))
  const caster = new Mesh(mergeGeometries(casters), new MeshBasicMaterial({ colorWrite: false, depthWrite: false }))
  caster.castShadow = true // lamp light stays in its room; the moon ignores these walls
  caster.customDepthMaterial = NOWHERE()
  owned.push(floor.material, floor.material.map, ghost.material, edges.material, caster.material, caster.customDepthMaterial)

  const walls = [...sides.values()].map(({ outside, into }) => {
    const own = Object.fromEntries(['plaster', 'trim', 'glass'].map((name) => { const copy = palette[name].clone(); copy.userData.full = copy.opacity; copy.transparent = true; return [name, copy] }))
    owned.push(...Object.values(own))
    const group = new Group()
    group.add(...into.meshes(own))
    group.children.forEach((mesh) => { mesh.castShadow = false })
    return { group, outside: new Vector3(outside[0], 0, outside[1]), own: Object.values(own), shown: 0 }
  })
  house.add(...rooms, floor, ghost, edges, caster, ...walls.map(({ group }) => group))

  const look = new Vector3()
  return {
    house,
    watch(camera) {
      camera.getWorldDirection(look)
      for (const side of walls) {
        // Solid when we look at its inside, gone when it would stand in the way.
        side.shown = Math.min(1, Math.max(0, (look.dot(side.outside) / Math.max(0.2, Math.hypot(look.x, look.z)) - 0.18) * 4))
        side.group.visible = side.shown > 0.01
        for (const material of side.own) { material.opacity = material.userData.full * side.shown; material.depthWrite = side.shown > 0.99 && material.userData.full === 1 }
      }
    },
    dispose() {
      house.traverse((object) => object.geometry?.dispose())
      owned.forEach((item) => item.dispose())
    },
  }
}

/** The dark ground around the house, with the shade beside it. It fades into the page. */
export function buildGround() {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d'), SIZE = 24, dots = 512 / SIZE
  canvas.width = canvas.height = 512
  const light = pen.createRadialGradient(256, 256, 0, 256, 256, 256)
  light.addColorStop(0, 'rgb(46 42 36)'); light.addColorStop(0.42, 'rgb(38 35 31 / .7)'); light.addColorStop(0.68, 'rgb(30 28 26 / 0)')
  pen.fillStyle = light
  pen.fillRect(0, 0, 512, 512)
  pen.filter = 'blur(9px)'
  pen.fillStyle = 'rgb(6 6 6 / .8)'
  pen.fillRect(256 - 5.2 * dots, 256 - 3.7 * dots, 11.9 * dots, 8.7 * dots) // the moon stands low on the other side
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  const mesh = new Mesh(new PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }))
  mesh.position.y = -0.33
  return mesh
}

// ---- Conduit -------------------------------------------------------------------------------------
/** One pipe per device, with swept bends. `draw(part)` shows the first part of every run, 0 to 1. */
export function buildConduit(devices) {
  const group = new Group(), material = plain('#fa8e01', 0.42, { emissive: '#fa8e01', emissiveIntensity: PIPE.glow })
  const runs = devices.filter((device) => device.kind !== 'panel').map((device) => {
    const line = conduit(device).map(([x, y, height]) => place(x, y, height)), path = new CurvePath()
    let from = line[0]
    line.slice(1).forEach((point, index) => {
      const next = line[index + 2]
      if (!next) { path.add(new LineCurve3(from, point)); return }
      const reach = Math.min(PIPE.bend, from.distanceTo(point) * 0.9, point.distanceTo(next) / 2)
      const into = point.clone().lerp(from, reach / from.distanceTo(point)), out = point.clone().lerp(next, reach / point.distanceTo(next))
      if (into.distanceTo(from) > 0.001) path.add(new LineCurve3(from, into))
      path.add(new QuadraticBezierCurve3(into, point, out))
      from = out
    })
    const length = path.getLength(), steps = Math.ceil(length / 0.06), mesh = new Mesh(new TubeGeometry(path, steps, PIPE.radius, 10), material)
    group.add(mesh)
    return { mesh, length, steps }
  })
  const longest = Math.max(...runs.map((run) => run.length))
  return {
    group,
    draw(part) { for (const { mesh, length, steps } of runs) mesh.geometry.setDrawRange(0, Math.floor(Math.min(1, (part * longest) / length) * steps) * 60) },
    dispose() { runs.forEach(({ mesh }) => mesh.geometry.dispose()); material.dispose() },
  }
}

// ---- Devices: the VED models used in the app's own 3D view ----------------------------------------
const MODELS = { outlet: 'outlet-2', switch: 'switch-1', panel: 'panel', light: 'downlight' }
const BIGGER = { outlet: 1.55, switch: 1.55, panel: .85, light: 1.35 } // a little larger than life, so they show from above
const loaded = new Map()
export function loadModel(kind) {
  if (!loaded.has(kind)) {
    loaded.set(kind, readModel(`/studio-devices/brands-v4/generic-${MODELS[kind]}.glb`).then(scene => {
      scene.traverse((part) => {
        if (!part.isMesh) return
        const { name, color, roughness, metalness } = part.material
        part.material = plain(color, roughness, { name, metalness: metalness / 4 })
        part.receiveShadow = true
        part.castShadow = kind === 'panel' // the others are flush with the wall or ceiling
      })
      return scene
    }))
  }
  return loaded.get(kind)
}

/** Where a device is in the 3D house, the way it faces, and where to stand to see it well. */
export function poseOf(device) {
  if (device.kind === 'light') { const at = place(device.x, device.y, heightOf(device) - 0.03); return { at, turn: 0, eye: at.clone().add(new Vector3(0.3, -0.62, 0.95)) } }
  const { x, y, facing } = onWall(device), at = place(x, y, heightOf(device)), out = new Vector3(facing[0], 0, facing[1]), far = device.kind === 'panel' ? 1.75 : 0.74
  return { at, turn: Math.atan2(out.x, out.z), eye: at.clone().addScaledVector(out, far).add(new Vector3(out.z * far * 0.42, far * 0.3, -out.x * far * 0.42)) }
}

let soft // the shade that a plate leaves on its wall
function plateShade(lying) {
  if (!soft) {
    const canvas = document.createElement('canvas'), pen = canvas.getContext('2d')
    canvas.width = 96
    canvas.height = 128
    pen.filter = 'blur(7px)'
    pen.fillStyle = 'rgb(30 20 10 / .6)'
    pen.fillRect(18, 20, 60, 94)
    soft = new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false })
  }
  const shade = new Mesh(new PlaneGeometry(0.112, 0.164), soft)
  shade.position.set(0, -0.004, 0.0012)
  if (lying) shade.scale.set(1.62, .67, 1)
  return shade
}

export async function buildDevice(device) {
  const model = (await loadModel(device.kind)).clone(), { at, turn } = poseOf(device), holder = new Group(), size = new Box3().setFromObject(model)
  // The panel hangs on the wall. Outlets and switches sit in it, with only the plate showing.
  if (device.kind !== 'light') model.position.z -= device.kind === 'panel' ? size.min.z : size.max.z - 0.011
  model.traverse((part) => {
    if (part.material?.name !== 'Opal diffuser') return
    holder.userData.lens = part.material = part.material.clone() // each lamp lights up on its own
    part.material.emissive.set(LENS)
    part.material.emissiveIntensity = 0
  })
  holder.add(model)
  if (device.kind === 'outlet' || device.kind === 'switch') holder.add(plateShade(device.kind === 'outlet'))
  holder.scale.setScalar(BIGGER[device.kind])
  holder.position.copy(at)
  holder.rotation.y = turn
  return holder
}
