// The floors of a plan in 3D and of the sample house on the landing page: wood planks, and tiles where a room is
// usually wet. They are drawn here in code and true to size. Only for the look: a floor is never a material on a list.

/** The same numbers in the same order every time, from 0 to 1. */
export function chanceFrom(seed = 7) { return () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 } }

const PLANK = .16, OAK = [29, 36, 47]
/** Planks over an area in meters. With `closed`, the right side goes on at the left side, so that it can repeat.
 *  `tone` is the hue, the strength and the lightness of the darkest plank. */
export function drawPlanks(pen, width, depth, chance, closed = false, [hue, strong, light] = OAK) {
  for (let y = 0; y < depth - 1e-6; y += PLANK) {
    const start = -chance() * 1.4, end = closed ? start + width : width
    for (let x = start; x < end - 1e-6;) {
      let long = 1.1 + chance() * .9
      if (closed && end - x - long < .7) long = end - x
      const color = `hsl(${hue + chance() * 5} ${strong + chance() * 8}% ${light + chance() * 9}%)`, lines = Array.from({ length: 5 }, () => [chance() * PLANK, (chance() - .5) * .03])
      for (const at of closed && x < 0 ? [x, x + width] : [x]) {
        pen.fillStyle = color; pen.fillRect(at, y, long, PLANK)
        pen.strokeStyle = 'rgb(70 44 22 / .09)'; pen.lineWidth = .004
        for (const [line, slope] of lines) { pen.beginPath(); pen.moveTo(at, y + line); pen.lineTo(at + long, y + line + slope); pen.stroke() }
        pen.strokeStyle = 'rgb(48 30 16 / .5)'; pen.lineWidth = .005; pen.strokeRect(at, y, long, PLANK)
      }
      x += long
    }
  }
}

/** Square tiles from one corner to the other, in meters. `light` is how light they are, from 0 to 100. */
export function drawTiles(pen, [x0, y0, x1, y1], size, light, chance, color = '38 9%', joint = 'rgb(70 64 54 / .45)') {
  for (let x = x0; x < x1 - 1e-6; x += size) for (let y = y0; y < y1 - 1e-6; y += size) {
    pen.fillStyle = `hsl(${color} ${light + chance() * 4}%)`; pen.fillRect(x, y, size, size)
    pen.strokeStyle = joint; pen.lineWidth = .006; pen.strokeRect(x, y, size, size)
  }
}

/** Polished concrete: soft clouds and a joint every 3 m. The clouds go on at the other side, so that it can repeat. */
function drawConcrete(pen, side, chance) {
  pen.fillStyle = 'hsl(38 4% 60%)'; pen.fillRect(0, 0, side, side)
  for (let cloud = 0; cloud < 70; cloud++) {
    const x = chance() * side, y = chance() * side, wide = .25 + chance() * .8, tone = chance() < .5 ? '255 252 246' : '52 48 42', strong = .04 + chance() * .06
    for (const right of [-side, 0, side]) for (const down of [-side, 0, side]) {
      if (x + right + wide < 0 || x + right - wide > side || y + down + wide < 0 || y + down - wide > side) continue
      const soft = pen.createRadialGradient(x + right, y + down, 0, x + right, y + down, wide)
      soft.addColorStop(0, `rgb(${tone} / ${strong})`); soft.addColorStop(1, `rgb(${tone} / 0)`)
      pen.fillStyle = soft; pen.fillRect(x + right - wide, y + down - wide, wide * 2, wide * 2)
    }
  }
  pen.fillStyle = 'rgb(48 44 38 / .4)'
  for (let at = 0; at < side; at += 3) { pen.fillRect(at, 0, .008, side); pen.fillRect(0, at, side, .008) }
}
function drawCarpet(pen, side, chance) {
  const LOOP = .016
  pen.fillStyle = 'hsl(33 15% 52%)'; pen.fillRect(0, 0, side, side)
  for (let x = 0; x < side; x += LOOP) for (let y = 0; y < side; y += LOOP) { pen.fillStyle = `hsl(33 ${11 + chance() * 8}% ${43 + chance() * 20}%)`; pen.fillRect(x, y, LOOP * .8, LOOP * .8) }
}

// `side` is how many meters of floor one picture shows before it repeats: whole planks or whole tiles.
export const FLOORS = {
  wood: { side: 5.12, draw: (pen, side, chance) => drawPlanks(pen, side, side, chance, true) },
  tile: { side: 4.8, draw: (pen, side, chance) => drawTiles(pen, [0, 0, side, side], .6, 64, chance) },
  'small-tile': { side: 4.8, draw: (pen, side, chance) => drawTiles(pen, [0, 0, side, side], .3, 74, chance) },
  light_wood: { side: 5.12, draw: (pen, side, chance) => drawPlanks(pen, side, side, chance, true, [34, 32, 64]) },
  dark_wood: { side: 5.12, draw: (pen, side, chance) => drawPlanks(pen, side, side, chance, true, [20, 30, 22]) },
  light_tile: { side: 4.8, draw: (pen, side, chance) => drawTiles(pen, [0, 0, side, side], .6, 80, chance) },
  dark_tile: { side: 4.8, draw: (pen, side, chance) => drawTiles(pen, [0, 0, side, side], .6, 26, chance, '212 10%', 'rgb(176 178 180 / .55)') },
  concrete: { side: 6, draw: drawConcrete, rough: .45 },
  carpet: { side: 2.4, draw: drawCarpet, rough: 1 },
}
/** What a Designer can choose for a room, with the names on its card. They say how a floor looks and name no product. */
export const FLOOR_CHOICES = [['light_wood', 'Light wood'], ['dark_wood', 'Dark wood'], ['light_tile', 'Light tile'], ['dark_tile', 'Dark tile'], ['concrete', 'Polished concrete'], ['carpet', 'Carpet']]
const CHOSEN = new Set(FLOOR_CHOICES.map(([finish]) => finish))
const TILED = /kitchen|pantry|laundry|dirty|service area/i, WET = /\bbath|toilet|\bc\.?r\b\.?|comfort room|rest ?room|wash|shower|lavatory|powder room|\bt\s*(&|and)\s*b\b|\bw\.?c\b/i

/** Which floor a room gets when nobody chose one: by its name, wood when the name says nothing clear. */
export function floorFor(name) {
  const text = String(name || '')
  if (/bed ?room/i.test(text)) return 'wood'
  return WET.test(text) ? 'small-tile' : TILED.test(text) ? 'tile' : 'wood'
}
/** The floor of a room: the chosen one, or the usual one for its name. */
export const floorOf = room => CHOSEN.has(room.floor_finish) ? room.floor_finish : floorFor(room.name)
/** The room with another floor. Without one it is automatic again, and the plan says nothing about it. */
export function withFloor(room, finish) {
  const next = { ...room }
  if (finish) next.floor_finish = finish; else delete next.floor_finish
  return next
}
export const floorSide = floor => FLOORS[floor].side
export const floorRoughness = floor => FLOORS[floor].rough ?? .62

const swatches = new Map()
/** A small picture of a floor for a button: 1.6 m wide and 1 m deep. */
export function floorSwatch(floor) {
  if (swatches.has(floor)) return swatches.get(floor)
  const canvas = document.createElement('canvas')
  canvas.width = 128; canvas.height = 80
  const pen = canvas.getContext?.('2d')
  if (!pen) return null
  pen.scale(80, 80)
  FLOORS[floor].draw(pen, 1.6, chanceFrom())
  swatches.set(floor, canvas.toDataURL())
  return swatches.get(floor)
}
