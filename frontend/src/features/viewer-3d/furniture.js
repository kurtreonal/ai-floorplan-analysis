// The shapes of the sample furniture. The landing page and the plan share them, and nothing is downloaded for them.
import { BoxGeometry, BufferAttribute, Color, CylinderGeometry, DoubleSide, Mesh, MeshStandardMaterial, SphereGeometry } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { drawPieces } from './furniturePieces.js'

/** What the pieces are made of: the color and how dull it is. */
export const STUFF = {
  trim: ['#f2efe8', .5], oak: ['#a77d53', .6], walnut: ['#5b4130', .55], linen: ['#e4ddd0', .98], stone: ['#8f887c', .98], charcoal: ['#34322f', .9], rust: ['#95552f', .95],
  leaf: ['#4d6241', .8], sage: ['#76836c', .95], rug: ['#c9bfae', 1], ceramic: ['#f5f4f1', .18], steel: ['#a9acaf', .34], black: ['#171716', .28], counter: ['#d8d4cc', .3],
}
export const GLASS = { color: '#a9bcc6', roughness: .06, transparent: true, opacity: .22, depthWrite: false }

/** Collects shapes by what they are made of. `place(x, y, height)` says where a point of the plan is in 3D.
 *  Without `fine`, a shape has fewer sides: enough for a plan with many rooms. */
export function collector(place, fine = true) {
  const shapes = new Map()
  const add = (name, geometry, [x, y, height], turn = 0) => {
    const shape = geometry.index ? geometry.toNonIndexed() : geometry
    shape.rotateY(turn)
    const at = place(x, y, height)
    shape.translate(at.x, at.y, at.z)
    shapes.set(name, [...(shapes.get(name) ?? []), shape])
  }
  const kit = {
    add,
    /** A box with soft edges, standing on `height`. Its middle is at x, y. */
    box: (name, [w, d, h], [x, y, height = 0], { turn = 0, soft = .02 } = {}) => add(name, soft && (fine || soft > .03) ? new RoundedBoxGeometry(w, h, d, fine ? 3 : 1, Math.min(soft, w / 2.01, d / 2.01, h / 2.01)) : new BoxGeometry(w, h, d), [x, y, height + h / 2], turn),
    round: (name, [radius, h, foot = radius], [x, y, height = 0], sides = fine ? 40 : 14) => add(name, new CylinderGeometry(radius, foot, h, sides), [x, y, height + h / 2]),
    ball: (name, radius, at) => add(name, new SphereGeometry(radius, ...(fine ? [20, 14] : [8, 6])), at),
    /** The same, for something that stands at x, y and is turned. */
    at(x, y, turn) {
      const cos = Math.cos(turn), sin = Math.sin(turn), there = ([a, b, height]) => [x + a * cos + b * sin, y - a * sin + b * cos, height]
      return { box: (name, size, spot, own = {}) => kit.box(name, size, there(spot), { ...own, turn: (own.turn ?? 0) + turn }), round: (name, size, spot, sides) => kit.round(name, size, there(spot), sides), ball: (name, radius, spot) => kit.ball(name, radius, there(spot)) }
    },
    shapes,
    meshes: palette => [...shapes].map(([name, list]) => {
      const mesh = new Mesh(mergeGeometries(list), palette[name])
      mesh.castShadow = name !== 'glass'
      mesh.receiveShadow = true
      return mesh
    }),
  }
  return kit
}

/** All pieces of a plan as at most three meshes, however many rooms it has: what is dull, what shines, and glass. */
export function furnitureMeshes(list) {
  const kit = collector((x, y, height) => ({ x, y: height, z: y }), false), groups = { dull: [], bright: [], glass: [] }, color = new Color()
  drawPieces(kit, list)
  for (const [name, shapes] of kit.shapes) for (const shape of shapes) {
    if (name !== 'glass') {
      const count = shape.attributes.position.count, colors = new Float32Array(count * 3)
      color.set(STUFF[name][0])
      for (let index = 0; index < count; index++) color.toArray(colors, index * 3)
      shape.setAttribute('color', new BufferAttribute(colors, 3))
    }
    groups[name === 'glass' ? 'glass' : STUFF[name][1] < .4 ? 'bright' : 'dull'].push(shape)
  }
  return Object.entries(groups).filter(([, shapes]) => shapes.length).map(([name, shapes]) => {
    const mesh = new Mesh(mergeGeometries(shapes), new MeshStandardMaterial(name === 'glass' ? { ...GLASS, side: DoubleSide } : { vertexColors: true, roughness: name === 'bright' ? .3 : .85, side: DoubleSide }))
    shapes.forEach(shape => shape.dispose())
    mesh.name = `furniture-${name}`; mesh.castShadow = name !== 'glass'; mesh.receiveShadow = true
    mesh.raycast = () => {} // A click goes through to what belongs to the plan.
    return mesh
  })
}
