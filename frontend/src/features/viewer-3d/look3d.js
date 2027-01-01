// How things look in 3D: the surfaces, the light of the day and of the night, and what a lamp gives.
// The landing page and the plan share it, so a client's plan looks like the sample house.
import { CanvasTexture, CustomBlending, OneFactor, SRGBColorSpace, ZeroFactor } from 'three'

export const WARM = '#ffb46b', LENS = '#ffd9a8', NIGHT = '#151515'
export const SURFACE = { plaster: '#e6dfd1', slab: '#3a3732' }
export const GLASS = { color: '#a9bcc6', roughness: .06, transparent: true, opacity: .22, depthWrite: false }
/** Wiring is drawn as pipes with swept bends, in meters. Only for the look: it says nothing about the size of a conduit. */
export const PIPE = { radius: .018, bend: .13, glow: .32 }
export const LIGHT = {
  day: { back: '#e9ecf0', ground: '#d5d6d3', slab: '#b9b6ae', exposure: 1, around: .18, sky: ['#f6f8ff', '#8c8375', 1.15], sun: ['#fff4e2', 2.1], side: ['#e2eaf5', .55], lamp: .4, near: 0 },
  night: { back: NIGHT, ground: '#2e2a24', slab: SURFACE.slab, exposure: 1.2, around: .05, sky: ['#a6b9e0', '#453a2e', 1.25], sun: ['#a9c1f2', .8], side: ['#a9c1f2', 0], lamp: .72, near: .45 },
}
/** A ceiling lamp one meter is the unit of: how strong, how far, and how fast its light gets weaker. */
export const LAMP = { power: 15, reach: 8, fade: 1.7, glow: 1.5 }

/** The floor from below to above: how high each layer is, in meters, and how far it is pushed back in depth. The height alone
 *  is too small to tell from far away, and the factor does nothing from straight above, so the units must differ as well.
 *  They push back and never forward, so a rug on the floor stays in front. */
const layer = (height, factor, units) => ({ height, offset: { polygonOffset: true, polygonOffsetFactor: factor, polygonOffsetUnits: units } })
export const FLOOR_LAYERS = { slab: layer(-.02, 2, 20), between: layer(-.01, 2, 16), room: layer(0, 1, 12), shade: layer(.006, 0, 8), lamp: layer(.012, 0, 4), outline: layer(.015, 0, 0) }

/** For what lies on the floor. It is drawn with the walls and before the devices, so a wall in front hides it.
 *  The picture keeps its own opacity; otherwise the page would show through it. */
export const ON_FLOOR = { blending: CustomBlending, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor, depthWrite: false }

function drawn(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const pen = canvas.getContext?.('2d')
  if (!pen) return null
  draw(pen)
  return new CanvasTexture(canvas)
}

/** The haze around a lamp that is on. */
export const glowTexture = () => drawn(128, 128, pen => {
  const light = pen.createRadialGradient(64, 64, 0, 64, 64, 64)
  light.addColorStop(0, 'rgb(255 214 160 / .9)'); light.addColorStop(.22, 'rgb(255 190 120 / .32)'); light.addColorStop(1, 'rgb(255 170 90 / 0)')
  pen.fillStyle = light; pen.fillRect(0, 0, 128, 128)
})

/** The ground around the house: strong near it, gone at the edge. */
export const groundTexture = () => drawn(256, 256, pen => {
  const light = pen.createRadialGradient(128, 128, 0, 128, 128, 128)
  light.addColorStop(0, 'rgb(255 255 255)'); light.addColorStop(.45, 'rgb(255 255 255 / .8)'); light.addColorStop(1, 'rgb(255 255 255 / 0)')
  pen.fillStyle = light; pen.fillRect(0, 0, 256, 256)
})

/** The soft shade where walls meet the floor. `outlines` are the feet of the walls, in the units of `area`. */
export function shadeTexture(outlines, { left, top, width, depth }, unit, most = 2048) {
  const dots = Math.min(most / Math.max(width, depth), 90 / unit)
  const texture = drawn(Math.max(2, Math.round(width * dots)), Math.max(2, Math.round(depth * dots)), pen => {
    pen.filter = `blur(${(.12 * unit * dots).toFixed(2)}px)`
    pen.scale(dots, dots); pen.translate(-left, -top)
    pen.fillStyle = pen.strokeStyle = 'rgb(20 12 6 / .42)'; pen.lineWidth = .14 * unit; pen.lineJoin = 'round'
    pen.beginPath()
    for (const outline of outlines) { outline.forEach(([x, y], index) => index ? pen.lineTo(x, y) : pen.moveTo(x, y)); pen.closePath() }
    pen.fill(); pen.stroke()
  })
  if (texture) texture.colorSpace = SRGBColorSpace
  return texture
}
