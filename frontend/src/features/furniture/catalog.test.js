// The symbol on the plan and the model in 3D are made apart. This holds both against the catalog and against each other.
import { readdirSync, readFileSync } from 'node:fs'
import { Box3, BufferAttribute, BufferGeometry, FrontSide, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { FURNITURE, FURNITURE_GROUPS, furnitureByGroup, furniturePiece } from './catalog.js'
import { symbolLines, symbolPaths } from './symbol.js'

const IDS = {
  Bedroom: ['bed_single', 'bed_double', 'bed_double_deck', 'wardrobe', 'night_table', 'chest_of_drawers', 'dressing_table'],
  'Living room': ['sofa', 'sofa_corner', 'armchair', 'coffee_table', 'side_table', 'tv_bench', 'bookshelf'],
  Dining: ['dining_set_4', 'dining_set_6', 'dining_set_round', 'chair'],
  Kitchen: ['kitchen_counter', 'kitchen_sink', 'stove', 'fridge'],
  Bathroom: ['toilet', 'wash_basin', 'shower', 'bathtub'],
  Work: ['desk_with_chair', 'meeting_table', 'filing_cabinet'],
  Laundry: ['washing_machine', 'laundry_sink'],
  Decoration: ['rug', 'plant'],
}
/** Pieces against a wall whose front does not show from above: a shelf, which is open to its front, and a plant, which has none. */
const SAME_ABOVE = ['bookshelf', 'plant']
/** Pieces whose left side is not like their right side. */
const UNEVEN = ['bed_double_deck', 'sofa_corner', 'kitchen_sink', 'bathtub', 'washing_machine', 'laundry_sink']
/** So much of each line of a symbol lies on an edge of its model at least, and so much less when the model looks another way. */
const FITS = .6, WORSE = .25
const file = url => readFileSync(`public${url}`)
const each = FURNITURE.map(piece => [piece.id, piece])

/** The loader of the app, except that Draco is unpacked right here: its own way needs a worker of a browser. */
async function modelLoader() {
  const draco = await new Function('process', `${file('/studio-devices/draco/draco_decoder.js')};return DracoDecoderModule`)()(), decoder = new draco.Decoder()
  return new GLTFLoader().setDRACOLoader({
    preload() {},
    decodeDracoFile(bytes, done, ids) {
      const mesh = new draco.Mesh(), values = new draco.DracoFloat32Array(), face = new draco.DracoInt32Array(), geometry = new BufferGeometry()
      decoder.DecodeArrayToMesh(new Int8Array(bytes), bytes.byteLength, mesh)
      decoder.GetAttributeFloatForAllPoints(mesh, decoder.GetAttributeByUniqueId(mesh, ids.position), values)
      geometry.setAttribute('position', new BufferAttribute(Float32Array.from({ length: values.size() }, (_, index) => values.GetValue(index)), 3))
      geometry.setIndex(Array.from({ length: mesh.num_faces() }, (_, index) => { decoder.GetFaceFromMesh(mesh, index, face); return [0, 1, 2].map(corner => face.GetValue(corner)) }).flat())
      for (const used of [mesh, values, face]) draco.destroy(used)
      done(geometry)
    },
  })
}

const CELL = .005
const FROM_ABOVE = ({ x, y, z }) => [x, z, y], FROM_THE_FRONT = ({ x, y, z }) => [x, -y, z], FROM_BEHIND = ({ x, y, z }) => [-x, -y, -z]
/** The edges of a model as it is seen from one side: where the distance or the material changes. `way` turns a point of the model
 *  into right, down and toward the eye. Surfaces that turn their back do not show, as in the 3D view. Gives how many edge cells
 *  there are, and whether a place is within `reach` cells of one. */
function edgesOf(model, way, reach = 3) {
  const parts = []
  model.traverse(({ isMesh, geometry: { attributes, index } = {}, material, matrixWorld }) => {
    if (isMesh) parts.push({ stuff: material.name, oneSided: material.side === FrontSide, corners: index.array, at: Array.from({ length: attributes.position.count }, (_, point) => way(new Vector3().fromBufferAttribute(attributes.position, point).applyMatrix4(matrixWorld))) })
  })
  const all = parts.flatMap(part => part.at), [left, top] = [0, 1].map(axis => Math.min(...all.map(point => point[axis])) - 6 * CELL), [columns, rows] = [left, top].map((low, axis) => Math.ceil((Math.max(...all.map(point => point[axis])) - low) / CELL) + 6)
  const far = Math.min(...all.map(point => point[2])) - 1, depth = new Float32Array(columns * rows).fill(far), seen = new Array(columns * rows)
  for (const { stuff, oneSided, corners, at } of parts) for (let first = 0; first < corners.length; first += 3) {
    const [a, b, c] = [0, 1, 2].map(corner => { const [x, y, z] = at[corners[first + corner]]; return [(x - left) / CELL - .5, (y - top) / CELL - .5, z] })
    const whole = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if (oneSided ? whole > -1e-9 : Math.abs(whole) < 1e-9) continue
    for (let y = Math.ceil(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++) for (let x = Math.ceil(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
      const second = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / whole, third = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / whole, cell = y * columns + x
      const here = a[2] + second * (b[2] - a[2]) + third * (c[2] - a[2])
      if (second >= 0 && third >= 0 && second + third <= 1 && here > depth[cell]) { depth[cell] = here; seen[cell] = stuff }
    }
  }
  const close = new Uint8Array(columns * rows)
  let count = 0
  for (let y = reach; y < rows - reach - 1; y++) for (let x = reach; x < columns - reach - 1; x++) {
    const cell = y * columns + x
    if (![cell + 1, cell + columns].some(other => seen[other] !== seen[cell] || Math.abs(depth[other] - depth[cell]) > .003)) continue
    count++
    for (let down = -reach; down <= reach; down++) for (let right = -reach; right <= reach; right++) if (right * right + down * down <= reach * reach) close[cell + down * columns + right] = 1
  }
  return { count, near(x, y) { const column = Math.floor((x - left) / CELL); return column >= 0 && column < columns && close[Math.floor((y - top) / CELL) * columns + column] === 1 } }
}
/** Points along a line of a symbol, 1 cm from each other. */
const along = ({ points, closed }) => (closed ? [...points, points[0]] : points).slice(1).flatMap((to, index) => {
  const from = points[index], count = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / .01))
  return Array.from({ length: count }, (_, step) => [0, 1].map(axis => from[axis] + (to[axis] - from[axis]) * (step + .5) / count))
})

const models = new Map()
beforeAll(async () => {
  const loader = await modelLoader()
  for (const { id, model } of FURNITURE) {
    const { buffer, byteOffset, length } = file(model), { scene } = await loader.parseAsync(buffer.slice(byteOffset, byteOffset + length), '')
    scene.updateMatrixWorld(true); models.set(id, scene)
  }
}, 60_000)

describe('the furniture catalog', () => {
  it('has the pieces that the plan and the furniture finder share, by room', () => {
    expect(Object.fromEntries(furnitureByGroup().map(({ name, pieces }) => [name, pieces.map(piece => piece.id)]))).toEqual(IDS)
    expect(FURNITURE_GROUPS).toEqual(Object.keys(IDS))
    expect(new Set(FURNITURE.map(piece => piece.name)).size).toBe(FURNITURE.length)
    expect(furniturePiece('bed_double_deck').name).toBe('Double deck bed')
    expect(furniturePiece('piano')).toBeNull()
    expect(furniturePiece('constructor')).toBeNull()
  })
  it('names each model that is there, and all of them load quickly together', () => {
    expect(readdirSync('public/furniture/v1').sort()).toEqual(FURNITURE.map(({ id }) => `${id}.glb`).sort())
    expect(FURNITURE.reduce((sum, { model }) => sum + file(model).length, 0)).toBeLessThan(1_500_000)
  })
  it('draws no two pieces with the same symbol', () => {
    expect(new Set(FURNITURE.map(piece => JSON.stringify(symbolPaths(piece)))).size).toBe(FURNITURE.length)
  })
  it('tells the beds apart: one pillow, two pillows, and a ladder with the mark of an upper bunk', () => {
    const pillows = id => symbolLines(furniturePiece(id)).lines.filter(({ closed, points }) => closed && Math.max(...points.map(([, y]) => y)) < -.4).length
    expect(['bed_single', 'bed_double', 'bed_double_deck'].map(pillows)).toEqual([1, 2, 1])
    expect(['bed_single', 'bed_double', 'bed_double_deck'].map(id => symbolLines(furniturePiece(id)).dashed.length)).toEqual([0, 0, 2])
    expect(symbolLines(furniturePiece('bed_double_deck')).edge).toHaveLength(2)
  })
})

describe('a piece of furniture on the plan and in 3D', () => {
  it.each(each)('%s has the size of the catalog in both', (id, { size: [wide, deep, high], symbol }) => {
    const box = new Box3().setFromObject(models.get(id), true), points = Object.values(symbolLines({ symbol })).flat().flatMap(line => line.points)
    const ends = axis => [Math.min(...points.map(point => point[axis])), Math.max(...points.map(point => point[axis]))]
    const wanted = [-wide / 2, wide / 2, -deep / 2, deep / 2], model = [box.min.x, box.max.x, box.min.z, box.max.z], drawn = [...ends(0), ...ends(1)]
    wanted.forEach((place, side) => { expect(Math.abs(model[side] - place)).toBeLessThan(.005); expect(Math.abs(drawn[side] - place)).toBeLessThan(.005) })
    expect(Math.abs(box.min.y)).toBeLessThan(.005)
    expect(Math.abs(box.max.y - high)).toBeLessThan(.005)
  })
  it.each(each)('%s looks the same way in both', (id, piece) => {
    const model = models.get(id), { near } = edgesOf(model, FROM_ABOVE), { edge, lines, dashed } = symbolLines(piece)
    const fit = (line, turn = point => point) => line.filter(point => near(...turn(point))).length / line.length, drawn = [...edge, ...lines].map(along)
    expect(drawn.map((line, index) => [`line ${index}`, fit(line)]).filter(([, share]) => share < FITS)).toEqual([])
    // What is above the piece counts too when it shows from above, like the head of the shower.
    const all = [...drawn, ...dashed.map(along).filter(line => fit(line) >= FITS)], worst = turn => Math.min(...all.map(line => fit(line, turn))), other = worst() - WORSE
    if (piece.place === 'wall' && !SAME_ABOVE.includes(id)) for (const turn of [([x, y]) => [-y, x], ([x, y]) => [-x, -y], ([x, y]) => [y, -x]]) expect(worst(turn)).toBeLessThan(other)
    if (UNEVEN.includes(id)) expect(worst(([x, y]) => [-x, y])).toBeLessThan(other)
    if (id === 'bookshelf') expect(edgesOf(model, FROM_THE_FRONT).count).toBeGreaterThan(2 * edgesOf(model, FROM_BEHIND).count)
  })
})
