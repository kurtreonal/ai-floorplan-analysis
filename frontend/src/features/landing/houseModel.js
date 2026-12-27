// The sample house as Three.js objects: walls, floors, furniture, conduit and the VED device models.
// Everything but the devices is made here in code. Plan x and y become x and z; heights go up.
import {
  Box3, BoxGeometry, CanvasTexture, CurvePath, DoubleSide, EdgesGeometry, Group, LineBasicMaterial,
  LineCurve3, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, QuadraticBezierCurve3, ShaderMaterial,
  SRGBColorSpace, TubeGeometry, Vector3,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { chanceFrom, drawPlanks, drawTiles } from '../viewer-3d/floorLook.js'
import { collector, GLASS, STUFF } from '../viewer-3d/furniture.js'
import { drawPieces } from '../viewer-3d/furniturePieces.js'
import { LENS, PIPE, SURFACE } from '../viewer-3d/look3d.js'
import { CUT, HOUSE, WALL_PARTS, conduit, heightOf, onWall } from './house.js'

const SILL = 0.85, HEAD = 2.1
export const place = (x, y, height = 0) => new Vector3(x - HOUSE.width / 2, height, y - HOUSE.depth / 2)

// Every surface is of one kind, two-sided or see-through, without reflections of the surroundings.
// A browser needs time to prepare for each kind it meets, and the page must not freeze.
const plain = (color, roughness = 0.85, more) => new MeshStandardMaterial({ color, roughness, side: DoubleSide, ...more })
const materials = () => ({
  plaster: plain(SURFACE.plaster, 0.94), slab: plain(SURFACE.slab, 0.95), glass: plain(GLASS.color, GLASS.roughness, GLASS),
  ...Object.fromEntries(Object.entries(STUFF).map(([name, [color, roughness]]) => [name, plain(color, roughness)])),
})

// ---- Floor: planks and tiles, with soft shade along the walls and under the furniture ----------
const DOTS = 190 // per meter
function drawFloor(shade) {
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
  for (const [w, d, x, y] of shade) pen.fillRect(x - w / 2, y - d / 2, w, d)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

// ---- Furniture. It leaves every device and doorway free. The pieces are those of the plans in 3D. ----
const LEFT = Math.PI / 2, RIGHT = -Math.PI / 2, BOTTOM = Math.PI // the wall that a piece stands against; without one, the top wall
const FURNITURE = [
  // Bedroom 1
  { piece: 'bed', wide: 1.6, x: 1.95, y: 0.08 }, { piece: 'nightTable', lamp: true, x: 0.86, y: 0.08 }, { piece: 'nightTable', lamp: true, x: 3.04, y: 0.08 }, { piece: 'drawers', x: 0.08, y: 2.9, turn: LEFT },
  // Bedroom 2
  { piece: 'bed', wide: 1.1, cover: 'sage', x: 5.95, y: 0.08 }, { piece: 'desk', x: 7.52, y: 2.85, turn: RIGHT }, { piece: 'nightTable', x: 5.08, y: 0.08 },
  // Bathroom
  { piece: 'shower', x: 10.42, y: 0.08 }, { piece: 'toilet', x: 8.5, y: 0.08 }, { piece: 'basin', x: 10.92, y: 2.2, turn: RIGHT },
  // Living room
  { piece: 'rug', x: 5.45, y: 6.05 }, { piece: 'sofa', x: 5.5, y: 7.92, turn: BOTTOM }, { piece: 'lowTable', x: 5.45, y: 6.15 }, { piece: 'tvBench', x: 6.45, y: 3.68 },
  { piece: 'armchair', x: 0.967, y: 5.005, turn: 1.1 }, { piece: 'sideTable', x: 1.5, y: 6.1 }, { piece: 'plant', x: 0.5, y: 7.27 },
  // Kitchen
  { piece: 'counter', long: 2.94, x: 9.44, y: 7.92, turn: BOTTOM }, { piece: 'fridge', x: 10.92, y: 3.43, turn: RIGHT }, { piece: 'diningTable', x: 9.3, y: 5.55 },
]
const SHADE = [[1.8, 2.2, 1.95, 1.18], [1.3, 2.2, 5.95, 1.18], [2.2, 1, 5.5, 7.4], [1.2, 0.7, 5.45, 6.15], [1.9, 0.5, 6.45, 3.95], [3, 0.7, 9.44, 7.6], [1.3, 1.3, 9.3, 5.55], [0.8, 0.8, 1.3, 5.15], [0.5, 1.1, 10.62, 2.2], [0.5, 1.2, 0.34, 2.9], [0.6, 1.2, 7.2, 2.85], [0.8, 0.7, 10.56, 3.43]]

// ---- The house ----------------------------------------------------------------------------------
const NOWHERE = () => new ShaderMaterial({ vertexShader: 'void main(){gl_Position=vec4(2.,2.,2.,1.);}', fragmentShader: 'void main(){discard;}' })

/** Walls, floors and furniture. `watch(camera)` clears the outer walls that would hide the rooms. */
export function buildHouse() {
  const house = new Group(), palette = materials(), low = collector(place), owned = [...Object.values(palette)]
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
      const key = outside.join(), side = sides.get(key) ?? { outside, into: collector(place) }
      sides.set(key, side)
      block(side.into, 'plaster', part, above, HOUSE.ceiling)
      if (kind === 'window') window(side.into, part, CUT, HEAD, true)
    }
  }
  low.box('slab', [HOUSE.width + 0.7, HOUSE.depth + 0.7, 0.3], [HOUSE.width / 2, HOUSE.depth / 2, -0.32], { soft: 0.03 })
  drawPieces(low, FURNITURE)
  const rooms = low.meshes(palette)

  const floor = new Mesh(new PlaneGeometry(HOUSE.width, HOUSE.depth).rotateX(-Math.PI / 2), plain('#ffffff', 0.62, { map: drawFloor(SHADE) }))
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
    const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/studio-devices/draco/').setWorkerLimit(1))
    loaded.set(kind, loader.loadAsync(`/studio-devices/brands-v4/generic-${MODELS[kind]}.glb`).then(({ scene }) => {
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
