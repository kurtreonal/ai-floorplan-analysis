import { CanvasTexture, SRGBColorSpace } from 'three'
import { ICON_PATHS } from '../../components/ui/iconPaths.js'

// Pictures for the 3D plan that keep one size on the screen: a sign for each device, so an outlet can be
// found from far away, and the names of the rooms. They are drawn once and kept.
const INK = '#14202b', PAPER = '#ffffff', BLUE = '#2563eb', ASK = '#c94c25', SIDE = 64
const kept = new Map()

/** The size a sprite needs to be one pixel high on the screen, at any distance. */
export const pixel = (camera, height) => 2 * Math.tan(camera.fov * Math.PI / 360) / height

function keep(key, width, height, draw) {
  if (kept.has(key)) return kept.get(key)
  const canvas = document.createElement('canvas'), ratio = 3
  canvas.width = Math.ceil(width * ratio); canvas.height = Math.ceil(height * ratio)
  const c = canvas.getContext?.('2d')
  if (!c) return null
  c.scale(ratio, ratio); draw(c)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4
  kept.set(key, texture)
  return texture
}
function box(c, x, y, width, height, radius) { c.beginPath(); c.roundRect(x, y, width, height, radius) }

// Each is drawn around the middle of a square of 64.
const SIGNS = {
  outlet(c) { box(c, 14, 14, 36, 36, 9); c.fill(); c.stroke(); for (const x of [24.5, 35]) { box(c, x, 25, 4.5, 14, 2); c.fillStyle = c.strokeStyle; c.fill() } },
  switch(c) { box(c, 18, 11, 28, 42, 8); c.fill(); c.stroke(); box(c, 27.5, 21, 9, 12, 2.5); c.fillStyle = c.strokeStyle; c.fill() },
  light(c) { c.beginPath(); c.ellipse(32, 32, 22, 15, 0, 0, 7); c.fill(); c.stroke() },
  bar(c) { box(c, 8, 23, 48, 18, 6); c.fill(); c.stroke(); c.beginPath(); c.moveTo(17, 32); c.lineTo(47, 32); c.stroke() },
  panel(c) { box(c, 16, 9, 32, 46, 5); c.fillStyle = c.strokeStyle; c.fill(); c.strokeStyle = PAPER; c.lineWidth = 4; for (const y of [23, 32]) { c.beginPath(); c.moveTo(25, y); c.lineTo(39, y); c.stroke() } },
  round(c) { c.beginPath(); c.arc(32, 32, 19, 0, 7); c.fill(); c.stroke(); c.beginPath(); c.arc(32, 32, 6, 0, 7); c.fillStyle = c.strokeStyle; c.fill() },
  alarm(c) { box(c, 14, 14, 36, 36, 9); c.fill(); c.stroke(); c.beginPath(); c.moveTo(32, 22); c.lineTo(42, 41); c.lineTo(22, 41); c.closePath(); c.fillStyle = c.strokeStyle; c.fill() },
  other(c) { box(c, 14, 14, 36, 36, 9); c.fill(); c.stroke(); c.beginPath(); c.arc(32, 32, 6, 0, 7); c.fillStyle = c.strokeStyle; c.fill() },
}
const SIGN = { outlet: 'outlet', switch: 'switch', 'round-light': 'light', 'linear-light': 'bar', troffer: 'bar', panel: 'panel', detector: 'round', alarm: 'alarm', 'pull-station': 'alarm' }

/** `state`: 'plain', 'selected', or 'ask' when the device still needs an answer. */
export function deviceSign(family, state = 'plain') {
  const sign = SIGN[family] || 'other'
  return keep(`${sign}:${state}`, SIDE, SIDE, c => {
    if (state !== 'plain') {
      c.lineWidth = 2
      if (state === 'selected') { c.beginPath(); c.arc(32, 32, 29, 0, 7); c.fillStyle = '#dfe9fd'; c.strokeStyle = BLUE }
      else { box(c, 6, 6, 54, 54, 6); c.fillStyle = '#fff1ea'; c.strokeStyle = ASK; c.setLineDash([5, 4]) }
      c.fill(); c.stroke(); c.setLineDash([])
      c.translate(32, 32); c.scale(.58, .58); c.translate(-32, -32)
    }
    c.lineWidth = state === 'plain' ? 4 : 5; c.lineJoin = c.lineCap = 'round'
    c.strokeStyle = state === 'selected' ? BLUE : INK; c.fillStyle = PAPER
    SIGNS[sign](c)
    if (state !== 'ask') return
    c.setTransform(3, 0, 0, 3, 0, 0)
    c.beginPath(); c.arc(13, 13, 12, 0, 7); c.fillStyle = ASK; c.fill()
    c.fillStyle = PAPER; c.font = '700 17px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', 13, 14)
  })
}

/** The name in the app's own letters, with a light edge so it reads over walls and wires. */
export function nameSign(name) {
  const font = `600 17px ${globalThis.getComputedStyle?.(document.body).fontFamily || 'sans-serif'}`, measure = document.createElement('canvas').getContext?.('2d')
  if (!measure) return null
  measure.font = font
  const width = Math.min(260, measure.measureText(name).width + 14), height = 28
  const texture = keep(`name:${name}`, width, height, c => {
    c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'
    c.strokeStyle = 'rgba(240,242,243,.9)'; c.lineWidth = 6; c.strokeText(name, width / 2, height / 2 + 1, width - 10)
    c.fillStyle = INK; c.fillText(name, width / 2, height / 2 + 1, width - 10)
  })
  return texture && { texture, width, height }
}

/** The knob that turns a piece of furniture. There is room around it for a finger. */
export const turnSign = () => keep('turn', SIDE, SIDE, c => {
  c.beginPath(); c.arc(32, 32, 16.5, 0, 7); c.fillStyle = PAPER; c.strokeStyle = BLUE; c.lineWidth = 2.2; c.fill(); c.stroke()
  c.translate(32, 32); c.scale(22 / 960, 22 / 960); c.translate(-480, 480); c.fillStyle = BLUE; c.fill(new Path2D(ICON_PATHS['rotate-right']))
})

/** A sign with an angle that keeps changing, so it is drawn again and not kept. */
export function angleSign() {
  const canvas = document.createElement('canvas'), width = 64, height = 30
  canvas.width = width * 3; canvas.height = height * 3
  const c = canvas.getContext?.('2d')
  if (!c) return null
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace; c.scale(3, 3)
  return { texture, width, height, write(text) {
    c.clearRect(0, 0, width, height); box(c, 1, 1, width - 2, height - 2, 8); c.fillStyle = PAPER; c.fill()
    c.font = `600 17px ${getComputedStyle(document.body).fontFamily || 'sans-serif'}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = BLUE; c.fillText(text, width / 2, height / 2 + 1)
    texture.needsUpdate = true
  } }
}

export const lightPool = () => keep('light', 64, 64, c => {
  const glow = c.createRadialGradient(32, 32, 4, 32, 32, 32)
  glow.addColorStop(0, 'rgba(255,226,150,.85)'); glow.addColorStop(.55, 'rgba(255,233,176,.5)'); glow.addColorStop(1, 'rgba(255,233,176,0)')
  c.fillStyle = glow; c.fillRect(0, 0, 64, 64)
})
