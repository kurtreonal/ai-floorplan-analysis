// How the plan draws a piece of furniture. The shapes are in catalog.json, in meters from the middle of the piece,
// and its front is down. The plan, the list of pieces and the test that compares them with the 3D models all use these lines.
import catalog from './catalog.json'

/** Thin and gray, so the electrical symbols stay the clearest thing on a plan. Widths are in pixels at every zoom. */
export const SYMBOL_LOOK = { edge: '#6f7b88', line: '#94a0ad', paper: '#ffffff', edgeWidth: 1.25, lineWidth: 1, dash: [4, 3] }

/** So many points for a round shape that it looks round when it is large on the screen. */
const sides = radius => Math.max(16, Math.min(72, Math.ceil(90 * Math.sqrt(radius))))

/** Points turned clockwise on the plan and moved. */
function moved(points, x, y, turn = 0) {
  const angle = turn * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle)
  return points.map(([a, b]) => [x + a * cos - b * sin, y + a * sin + b * cos])
}

/** The same corners, each rounded by `radius`: one number, or one for each corner. */
function rounded(corners, radii, closed) {
  return corners.flatMap((corner, index) => {
    const radius = Array.isArray(radii) ? radii[index] : radii
    if (!radius || !closed && (index === 0 || index === corners.length - 1)) return [corner]
    const before = corners.at(index - 1), after = corners[(index + 1) % corners.length]
    const toward = other => { const x = other[0] - corner[0], y = other[1] - corner[1], long = Math.hypot(x, y); return [x / long, y / long, long] }
    const [ax, ay, along] = toward(before), [bx, by, further] = toward(after)
    const half = Math.acos(Math.max(-1, Math.min(1, ax * bx + ay * by))) / 2, far = Math.min(radius / Math.tan(half), along / 2, further / 2), r = far * Math.tan(half)
    const middle = Math.hypot(ax + bx, ay + by), reach = r / Math.sin(half), x = corner[0] + (ax + bx) / middle * reach, y = corner[1] + (ay + by) / middle * reach
    const from = Math.atan2(corner[1] + ay * far - y, corner[0] + ax * far - x), to = Math.atan2(corner[1] + by * far - y, corner[0] + bx * far - x)
    const sweep = ((to - from + 3 * Math.PI) % (2 * Math.PI)) - Math.PI, steps = Math.max(3, Math.ceil(sides(r) * Math.abs(sweep) / (2 * Math.PI)))
    return Array.from({ length: steps + 1 }, (_, step) => [x + r * Math.cos(from + sweep * step / steps), y + r * Math.sin(from + sweep * step / steps)])
  })
}

const pairs = numbers => Array.from({ length: numbers.length / 2 }, (_, index) => [numbers[index * 2], numbers[index * 2 + 1]])

const SHAPES = {
  box: ([left, back, right, front, behind = 0, before = behind]) => [{ closed: true, points: rounded([[left, back], [right, back], [right, front], [left, front]], [behind, behind, before, before], true) }],
  round: ([x, y, wide, back = wide, front = back]) => {
    const count = sides(Math.max(wide, back, front))
    return [{ closed: true, points: Array.from({ length: count }, (_, index) => { const angle = 2 * Math.PI * index / count, down = Math.sin(angle); return [x + wide * Math.cos(angle), y + (down > 0 ? front : back) * down] }) }]
  },
  line: numbers => [{ closed: false, points: pairs(numbers) }],
  shape: ([radius, ...numbers]) => [{ closed: true, points: rounded(pairs(numbers), radius, true) }],
  open: ([radius, ...numbers]) => [{ closed: false, points: rounded(pairs(numbers), radius, false) }],
  leaf: ([x, y, turn, long, wide]) => {
    const half = Array.from({ length: 9 }, (_, index) => [wide / 2 * Math.sin(Math.PI * (index / 8) ** .75) ** .85, long * index / 8])
    return [{ closed: true, points: moved([...half, ...half.slice(1, -1).reverse().map(([a, b]) => [-a, b])], x, y, turn) }]
  },
}

/** Adds the lines of `shapes` to `into`: the ones of a kind to that kind, except that a part brings its own kinds. */
function add(into, kind, shapes, place = points => points) {
  for (const [name, ...numbers] of shapes) {
    if (name === 'repeat') {
      const [count, right, front, shape] = numbers
      for (let index = 0; index < count; index++) add(into, kind, [shape], points => place(moved(points, right * index, front * index)))
    } else if (SHAPES[name]) {
      into[kind].push(...SHAPES[name](numbers).map(line => ({ ...line, points: place(line.points) })))
    } else {
      const [x, y, turn] = numbers, part = catalog.parts[name]
      if (!part) throw new Error(`Unknown shape ${name}`)
      for (const own in part) add(into, own, part[own], points => place(moved(points, x, y, turn)))
    }
  }
}

const kept = (make, known = new WeakMap()) => piece => {
  if (!known.has(piece)) known.set(piece, make(piece))
  return known.get(piece)
}

/** The symbol of a piece as lines of points: { edge, lines, signs, dashed }, each a list of { points: [[x, y], …], closed }. */
export const symbolLines = kept(piece => {
  const all = { edge: [], lines: [], signs: [], dashed: [] }
  for (const kind in piece.symbol) add(all, kind, piece.symbol[kind])
  return all
})

const path = lines => lines.map(({ points, closed }) => `M${points.map(([x, y]) => `${+x.toFixed(4)} ${+y.toFixed(4)}`).join('L')}${closed ? 'Z' : ''}`).join('')

/** The same as path texts for SVG and for a canvas. Each `edge` is filled and drawn in its order, so a table covers the chairs under it. */
export const symbolPaths = kept(piece => {
  const { edge, lines, signs, dashed } = symbolLines(piece)
  return { edge: edge.map(line => path([line])), lines: path([...lines, ...signs]), dashed: path(dashed) }
})
