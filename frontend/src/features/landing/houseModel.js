// The sample house as Three.js objects: walls, floors, furniture, conduit and the VED device models.
// Everything but the devices is made here in code. Plan x and y become x and z; heights go up.
import {
  Box3, BoxGeometry, CanvasTexture, CurvePath, CylinderGeometry, DoubleSide, EdgesGeometry, Group, LineBasicMaterial,
  LineCurve3, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, QuadraticBezierCurve3, ShaderMaterial,
  SphereGeometry, SRGBColorSpace, TubeGeometry, Vector3,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CUT, HOUSE, WALL_PARTS, conduit, heightOf, onWall } from './house.js'

export const NIGHT = '#151515' // the page around the picture has the same color
const SILL = 0.85, HEAD = 2.1
export const place = (x, y, height = 0) => new Vector3(x - HOUSE.width / 2, height, y - HOUSE.depth / 2)

// Every surface is of one kind, two-sided or see-through, without reflections of the surroundings.
// A browser needs time to prepare for each kind it meets, and the page must not freeze.
const plain = (color, roughness = 0.85, more) => new MeshStandardMaterial({ color, roughness, side: DoubleSide, ...more })
function materials() {
  return {
    plaster: plain('#e6dfd1', 0.94), trim: plain('#f2efe8', 0.5), slab: plain('#3a3732', 0.95), oak: plain('#a77d53', 0.6), walnut: plain('#5b4130', 0.55),
    linen: plain('#e4ddd0', 0.98), stone: plain('#8f887c', 0.98), charcoal: plain('#34322f', 0.9), rust: plain('#95552f', 0.95), leaf: plain('#4d6241', 0.8), sage: plain('#76836c', 0.95),
    rug: plain('#c9bfae', 1), ceramic: plain('#f5f4f1', 0.18), steel: plain('#a9acaf', 0.34), black: plain('#171716', 0.28),
    counter: plain('#d8d4cc', 0.3), glass: plain('#a9bcc6', 0.06, { transparent: true, opacity: 0.22, depthWrite: false }),
  }
}

/** Collects shapes by material and joins them, so the whole house is a handful of meshes. */
function collector() {
  const shapes = new Map()
  const add = (name, geometry, [x, y, height], turn = 0) => {
    const shape = geometry.index ? geometry.toNonIndexed() : geometry
    shape.rotateY(turn)
    const at = place(x, y, height)
    shape.translate(at.x, at.y, at.z)
    shapes.set(name, [...(shapes.get(name) ?? []), shape])
  }
  return {
    add,
    /** A box with soft edges, standing on `height`. Its middle is at x, y. */
    box: (name, [w, d, h], [x, y, height = 0], { turn = 0, soft = 0.02 } = {}) => add(name, soft ? new RoundedBoxGeometry(w, h, d, 3, Math.min(soft, w / 2.01, d / 2.01, h / 2.01)) : new BoxGeometry(w, h, d), [x, y, height + h / 2], turn),
    round: (name, [radius, h, foot = radius], [x, y, height = 0], sides = 40) => add(name, new CylinderGeometry(radius, foot, h, sides), [x, y, height + h / 2]),
    ball: (name, radius, at) => add(name, new SphereGeometry(radius, 20, 14), at),
    meshes: (palette) => [...shapes].map(([name, list]) => {
      const mesh = new Mesh(mergeGeometries(list), palette[name])
      mesh.castShadow = name !== 'glass'
      mesh.receiveShadow = true
      return mesh
    }),
  }
}

// ---- Floor: planks and tiles, with soft shade along the walls and under the furniture ----------
const DOTS = 190 // per meter
function drawFloor(shade) {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d')
  canvas.width = HOUSE.width * DOTS
  canvas.height = HOUSE.depth * DOTS
  let seed = 7
  const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  pen.scale(DOTS, DOTS)
  for (let y = 0; y < HOUSE.depth; y += 0.16) {
    for (let x = -chance() * 1.4; x < HOUSE.width;) {
      const long = 1.1 + chance() * 0.9
      pen.fillStyle = `hsl(${29 + chance() * 5} ${36 + chance() * 8}% ${47 + chance() * 9}%)`
      pen.fillRect(x, y, long, 0.16)
      pen.strokeStyle = 'rgb(70 44 22 / .09)'
      pen.lineWidth = 0.004
      for (let line = 0; line < 5; line++) { const at = y + chance() * 0.16; pen.beginPath(); pen.moveTo(x, at); pen.lineTo(x + long, at + (chance() - 0.5) * 0.03); pen.stroke() }
      pen.strokeStyle = 'rgb(48 30 16 / .5)'
      pen.lineWidth = 0.005
      pen.strokeRect(x, y, long, 0.16)
      x += long
    }
  }
  for (const [x0, y0, x1, y1, size, light] of [[7.6, 0, 11, 3, 0.3, 74], [7.6, 3, 11, 8, 0.6, 64]]) {
    pen.save()
    pen.beginPath(); pen.rect(x0, y0, x1 - x0, y1 - y0); pen.clip()
    for (let x = x0; x < x1; x += size) for (let y = y0; y < y1; y += size) {
      pen.fillStyle = `hsl(38 9% ${light + chance() * 4}%)`
      pen.fillRect(x, y, size, size)
      pen.strokeStyle = 'rgb(70 64 54 / .45)'
      pen.lineWidth = 0.006
      pen.strokeRect(x, y, size, size)
    }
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

// ---- Furniture. It leaves every device and doorway free. ----------------------------------------
function furnish({ box, round, ball }) {
  const bed = (x, wide, pillow) => {
    box('walnut', [wide + 0.12, 2.12, 0.26], [x, 1.18, 0.06])
    box('walnut', [wide + 0.16, 0.08, 0.95], [x, 0.15])
    box('linen', [wide, 2, 0.24], [x, 1.18, 0.28], { soft: 0.09 })
    box(pillow, [wide + 0.06, 1.25, 0.12], [x, 1.58, 0.43], { soft: 0.055 })
    const pillows = wide > 1.3 ? [-wide / 4, wide / 4] : [0]
    for (const side of pillows) box('trim', [0.6, 0.38, 0.15], [x + side, 0.45, 0.5], { soft: 0.07 })
  }
  const legs = (wood, w, d, h, x, y) => { for (const a of [-1, 1]) for (const b of [-1, 1]) box(wood, [0.05, 0.05, h], [x + a * (w / 2 - 0.05), y + b * (d / 2 - 0.05)], { soft: 0.01 }) }
  const chair = (x, y, turn) => {
    const back = [Math.sin(turn) * 0.19, Math.cos(turn) * 0.19]
    legs('oak', 0.42, 0.42, 0.44, x, y)
    box('stone', [0.44, 0.44, 0.06], [x, y, 0.43], { turn, soft: 0.025 })
    box('oak', [0.42, 0.04, 0.34], [x + back[0], y + back[1], 0.52], { turn })
  }
  // Bedroom 1
  bed(1.95, 1.6, 'stone')
  for (const x of [0.86, 3.04]) { box('oak', [0.44, 0.4, 0.45], [x, 0.32]); round('charcoal', [0.05, 0.2, 0.07], [x, 0.3, 0.45]); round('linen', [0.09, 0.17, 0.13], [x, 0.3, 0.63]) }
  box('oak', [0.46, 1.1, 0.8], [0.34, 2.9]); box('trim', [0.4, 0.3, 0.05], [0.34, 2.7, 0.8]); round('rust', [0.07, 0.24, 0.05], [0.34, 3.2, 0.8])
  // Bedroom 2
  bed(5.95, 1.1, 'sage')
  box('oak', [0.55, 1.15, 0.04], [7.2, 2.85, 0.7]); legs('charcoal', 0.55, 1.15, 0.7, 7.2, 2.85); box('black', [0.03, 0.5, 0.3], [7.36, 2.85, 0.82]); box('black', [0.12, 0.2, 0.08], [7.34, 2.85, 0.74]); chair(6.72, 2.85, -Math.PI / 2)
  box('oak', [0.4, 0.4, 0.45], [5.08, 0.32])
  // Bathroom
  box('trim', [0.95, 1.35, 0.06], [10.42, 0.8]); box('glass', [0.02, 1.35, 1.95], [9.95, 0.8, 0.06], { soft: 0 }); round('steel', [0.02, 1.9], [10.85, 0.3, 0.1]); round('steel', [0.11, 0.02], [10.68, 0.3, 2])
  box('ceramic', [0.4, 0.19, 0.38], [8.5, 0.2, 0.4], { soft: 0.05 }); box('ceramic', [0.36, 0.52, 0.4], [8.5, 0.52], { soft: 0.14 }); box('trim', [0.38, 0.46, 0.04], [8.5, 0.54, 0.4], { soft: 0.018 })
  box('oak', [0.5, 1, 0.72], [10.62, 2.2]); box('counter', [0.54, 1.04, 0.04], [10.62, 2.2, 0.72], { soft: 0.01 }); round('ceramic', [0.2, 0.11, 0.15], [10.62, 2.2, 0.76]); round('steel', [0.014, 0.24], [10.83, 2.2, 0.76])
  // Living room
  box('rug', [2.9, 2, 0.015], [5.45, 6.05], { soft: 0.005 })
  box('stone', [2.1, 0.86, 0.24], [5.5, 7.35, 0.14], { soft: 0.06 }); box('stone', [2.1, 0.24, 0.72], [5.5, 7.68, 0.12], { soft: 0.08 })
  for (const side of [-1, 1]) { box('stone', [0.22, 0.86, 0.5], [5.5 + side * 0.96, 7.35, 0.12], { soft: 0.07 }); box('linen', [0.83, 0.62, 0.17], [5.5 + side * 0.425, 7.27, 0.36], { soft: 0.06 }) }
  box('sage', [0.42, 0.16, 0.4], [4.85, 7.42, 0.52], { soft: 0.07, turn: 0.3 }); box('trim', [0.42, 0.16, 0.4], [6.15, 7.42, 0.52], { soft: 0.07, turn: -0.25 })
  box('walnut', [1.1, 0.6, 0.05], [5.45, 6.15, 0.33]); legs('charcoal', 1, 0.5, 0.33, 5.45, 6.15); box('trim', [0.28, 0.2, 0.03], [5.25, 6.1, 0.38], { soft: 0.005 }); round('ceramic', [0.08, 0.07, 0.05], [5.75, 6.2, 0.38])
  box('walnut', [1.8, 0.42, 0.42], [6.45, 3.95, 0.08]); box('black', [1.35, 0.04, 0.76], [6.45, 3.86, 0.58], { soft: 0.01 }); box('black', [0.4, 0.2, 0.08], [6.45, 3.92, 0.5])
  box('linen', [0.78, 0.78, 0.26], [1.35, 5.2, 0.16], { soft: 0.09, turn: 1.1 }); box('linen', [0.78, 0.2, 0.7], [1.06, 5.05, 0.16], { soft: 0.08, turn: 1.1 }); round('oak', [0.24, 0.03], [1.5, 6.1, 0.45]); round('charcoal', [0.02, 0.45, 0.02], [1.5, 6.1])
  round('charcoal', [0.2, 0.38, 0.15], [0.5, 7.55])
  for (let leaf = 0; leaf < 11; leaf++) { const turn = leaf * 2.4, out = 0.06 + leaf * 0.013; ball('leaf', 0.13 - leaf * 0.003, [0.5 + Math.cos(turn) * out, 7.55 + Math.sin(turn) * out, 0.5 + leaf * 0.055]) }
  // Kitchen
  box('charcoal', [2.86, 0.52, 0.08], [9.44, 7.62]); box('trim', [2.9, 0.58, 0.78], [9.44, 7.6, 0.08], { soft: 0.008 }); box('counter', [2.94, 0.62, 0.04], [9.44, 7.58, 0.86], { soft: 0.008 })
  for (let line = 1; line < 5; line++) box('charcoal', [0.008, 0.01, 0.72], [7.99 + line * 0.58, 7.307, 0.11], { soft: 0 })
  box('steel', [0.6, 0.4, 0.012], [9.4, 7.55, 0.895], { soft: 0.005 }); round('steel', [0.014, 0.28], [9.4, 7.8, 0.9]); box('black', [0.56, 0.48, 0.012], [8.45, 7.56, 0.897], { soft: 0.005 })
  box('steel', [0.66, 0.62, 1.72], [10.56, 3.43], { soft: 0.025 }); box('charcoal', [0.012, 0.6, 0.008], [10.23, 3.43, 1.05], { soft: 0 })
  round('oak', [0.58, 0.04], [9.3, 5.55, 0.71]); round('charcoal', [0.045, 0.7], [9.3, 5.55]); round('charcoal', [0.28, 0.02], [9.3, 5.55]); round('ceramic', [0.13, 0.06, 0.07], [9.3, 5.55, 0.75])
  for (const [x, y, turn] of [[9.3, 4.72, Math.PI], [9.3, 6.38, 0], [8.48, 5.55, -Math.PI / 2], [10.12, 5.55, Math.PI / 2]]) chair(x, y, turn)
}
const SHADE = [[1.8, 2.2, 1.95, 1.18], [1.3, 2.2, 5.95, 1.18], [2.2, 1, 5.5, 7.4], [1.2, 0.7, 5.45, 6.15], [1.9, 0.5, 6.45, 3.95], [3, 0.7, 9.44, 7.6], [1.3, 1.3, 9.3, 5.55], [0.8, 0.8, 1.3, 5.15], [0.5, 1.1, 10.62, 2.2], [0.5, 1.2, 0.34, 2.9], [0.6, 1.2, 7.2, 2.85], [0.8, 0.7, 10.56, 3.43]]

// ---- The house ----------------------------------------------------------------------------------
const NOWHERE = () => new ShaderMaterial({ vertexShader: 'void main(){gl_Position=vec4(2.,2.,2.,1.);}', fragmentShader: 'void main(){discard;}' })

/** Walls, floors and furniture. `watch(camera)` clears the outer walls that would hide the rooms. */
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
  furnish(low)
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
const BEND = 0.13, PIPE = 0.018
/** One pipe per device, with swept bends. `draw(part)` shows the first part of every run, 0 to 1. */
export function buildConduit(devices) {
  const group = new Group(), material = plain('#fa8e01', 0.42, { emissive: '#fa8e01', emissiveIntensity: 0.32 })
  const runs = devices.filter((device) => device.kind !== 'panel').map((device) => {
    const line = conduit(device).map(([x, y, height]) => place(x, y, height)), path = new CurvePath()
    let from = line[0]
    line.slice(1).forEach((point, index) => {
      const next = line[index + 2]
      if (!next) { path.add(new LineCurve3(from, point)); return }
      const reach = Math.min(BEND, from.distanceTo(point) * 0.9, point.distanceTo(next) / 2)
      const into = point.clone().lerp(from, reach / from.distanceTo(point)), out = point.clone().lerp(next, reach / point.distanceTo(next))
      if (into.distanceTo(from) > 0.001) path.add(new LineCurve3(from, into))
      path.add(new QuadraticBezierCurve3(into, point, out))
      from = out
    })
    const length = path.getLength(), steps = Math.ceil(length / 0.06), mesh = new Mesh(new TubeGeometry(path, steps, PIPE, 10), material)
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
const MODELS = { outlet: 'ved-assembly-duplex10-pana', switch: 'ved-assembly-switch1-pana', panel: 'ved-assembly-panel-ktm8', light: 'ved-brand-ledvance-down200' }
const BIGGER = { outlet: 1.55, switch: 1.55, panel: 1.35, light: 1.35 } // a little larger than life, so they show from above
const loaded = new Map()
export function loadModel(kind) {
  if (!loaded.has(kind)) {
    const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/studio-devices/draco/').setWorkerLimit(1))
    loaded.set(kind, loader.loadAsync(`/studio-devices/brands-v3/${MODELS[kind]}.glb`).then(({ scene }) => {
      scene.traverse((part) => {
        if (!part.isMesh) return
        const { name, color, roughness, metalness } = part.material
        part.material = plain(color, roughness, { name, metalness: metalness / 4 })
        part.receiveShadow = true
        part.castShadow = kind === 'panel' // the others are flush with the wall or ceiling
        if (kind !== 'panel' && part.material.name === 'Panasonic metallic grey') part.visible = false // the maker's name; this page advertises none
        if (kind === 'light' && part.material.name === 'Brushed zinc plated steel') part.position.y += 0.0105 // the housing hangs below the glass in this model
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
function plateShade() {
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
  return shade
}

export async function buildDevice(device) {
  const model = (await loadModel(device.kind)).clone(), { at, turn } = poseOf(device), holder = new Group(), size = new Box3().setFromObject(model)
  // The panel hangs on the wall. Outlets and switches sit in it, with only the plate showing.
  if (device.kind !== 'light') model.position.z -= device.kind === 'panel' ? size.min.z : size.max.z - 0.011
  model.traverse((part) => {
    if (part.material?.name !== 'Opal diffuser') return
    holder.userData.lens = part.material = part.material.clone() // each lamp lights up on its own
    part.material.emissive.set('#ffd9a8')
    part.material.emissiveIntensity = 0
  })
  holder.add(model)
  if (device.kind === 'outlet' || device.kind === 'switch') holder.add(plateShade())
  holder.scale.setScalar(BIGGER[device.kind])
  holder.position.copy(at)
  holder.rotation.y = turn
  return holder
}
