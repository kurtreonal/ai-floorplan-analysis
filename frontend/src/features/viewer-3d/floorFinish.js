import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { chanceFrom, FLOORS } from './floorLook.js'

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
