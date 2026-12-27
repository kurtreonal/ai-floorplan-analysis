// The floors of a plan in 3D and of the sample house on the landing page: wood planks, and tiles where a room is
// usually wet. They are drawn here in code and true to size. Only for the look: a floor is never a material on a list.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'

/** The same numbers in the same order every time, from 0 to 1. */
export function chanceFrom(seed = 7) { return () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 } }

const PLANK = .16
/** Planks over an area in meters. With `closed`, the right side goes on at the left side, so that it can repeat. */
export function drawPlanks(pen, width, depth, chance, closed = false) {
  for (let y = 0; y < depth - 1e-6; y += PLANK) {
    const start = -chance() * 1.4, end = closed ? start + width : width
    for (let x = start; x < end - 1e-6;) {
      let long = 1.1 + chance() * .9
      if (closed && end - x - long < .7) long = end - x
      const color = `hsl(${29 + chance() * 5} ${36 + chance() * 8}% ${47 + chance() * 9}%)`, lines = Array.from({ length: 5 }, () => [chance() * PLANK, (chance() - .5) * .03])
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
export function drawTiles(pen, [x0, y0, x1, y1], size, light, chance) {
  for (let x = x0; x < x1 - 1e-6; x += size) for (let y = y0; y < y1 - 1e-6; y += size) {
    pen.fillStyle = `hsl(38 9% ${light + chance() * 4}%)`; pen.fillRect(x, y, size, size)
    pen.strokeStyle = 'rgb(70 64 54 / .45)'; pen.lineWidth = .006; pen.strokeRect(x, y, size, size)
  }
}

// `side` is how many meters of floor one picture shows before it repeats: whole planks or whole tiles.
const FLOORS = {
  wood: { side: 5.12, draw: (pen, side, chance) => drawPlanks(pen, side, side, chance, true) },
  tile: { side: 4.8, draw: (pen, side, chance) => drawTiles(pen, [0, 0, side, side], .6, 64, chance) },
  'small-tile': { side: 4.8, draw: (pen, side, chance) => drawTiles(pen, [0, 0, side, side], .3, 74, chance) },
}
const TILED = /kitchen|pantry|laundry|dirty|service area/i, WET = /\bbath|toilet|\bc\.?r\b\.?|comfort room|rest ?room|wash|shower|lavatory|powder room|\bt\s*(&|and)\s*b\b|\bwc\b/i

/** Which floor a room gets when nobody chose one: by its name, wood when the name says nothing clear. */
export function floorFor(name) {
  const text = String(name || '')
  if (/bed ?room/i.test(text)) return 'wood'
  return WET.test(text) ? 'small-tile' : TILED.test(text) ? 'tile' : 'wood'
}
export const floorSide = floor => FLOORS[floor].side

const drawn = new Map(), DOTS = 1024
/** The picture of a floor, drawn once and shared by every room that has it. It repeats every `floorSide` meters. */
export function floorPicture(floor) {
  if (drawn.has(floor)) return drawn.get(floor)
  const canvas = document.createElement('canvas'), { side, draw } = FLOORS[floor]
  canvas.width = canvas.height = DOTS
  const pen = canvas.getContext?.('2d')
  if (!pen) return null
  pen.scale(DOTS / side, DOTS / side)
  draw(pen, side, chanceFrom())
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = RepeatWrapping; texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8
  drawn.set(floor, texture)
  return texture
}
