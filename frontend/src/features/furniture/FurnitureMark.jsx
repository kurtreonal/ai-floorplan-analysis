import { Rect, Shape } from 'react-konva'
import { furniturePiece } from './catalog.js'
import { sizeOf } from './placing.js'
import { SYMBOL_LOOK, symbolPaths } from './symbol.js'

/** The colors of a piece on the plan: as it stands there, chosen, and still in the hand. */
const LOOKS = {
  plain: SYMBOL_LOOK,
  chosen: { ...SYMBOL_LOOK, edge: '#2563eb', line: '#7ba0ee', paper: '#f1f5ff' },
  hand: { ...SYMBOL_LOOK, edge: '#13816c', line: '#6fb0a3' },
}

const drawn = new Map()
/** The shapes of a piece in its own size, ready for the canvas. All pieces of one kind and size share them. */
function shapesOf(piece, [wide, deep]) {
  const key = `${piece.id} ${wide} ${deep}`
  if (!drawn.has(key)) {
    const { edge, lines, dashed } = symbolPaths(piece), fit = { a: wide / piece.size[0], b: 0, c: 0, d: deep / piece.size[1], e: 0, f: 0 }
    const shape = text => { const path = new Path2D(); path.addPath(new Path2D(text), fit); return path }
    drawn.set(key, { edge: edge.map(shape), lines: shape(lines), dashed: shape(dashed) })
  }
  return drawn.get(key)
}

/** Draws in meters. `meter` is how many pixels of the screen one is: the lines keep their width at every zoom, and
 *  get thinner on a plan that shows small, so a room full of furniture stays calm. */
function drawFurniture(context, shapes, look, meter) {
  const thin = Math.min(1, Math.max(.35, meter / 42)), width = pixels => pixels * thin / meter
  context.save()
  context.setAttr('lineJoin', 'round'); context.setAttr('lineCap', 'round')
  context.setAttr('fillStyle', look.paper); context.setAttr('strokeStyle', look.edge); context.setAttr('lineWidth', width(look.edgeWidth))
  for (const edge of shapes.edge) { context.fill(edge); context.stroke(edge) }
  context.setAttr('strokeStyle', look.line); context.setAttr('lineWidth', width(look.lineWidth))
  context.stroke(shapes.lines)
  context.setLineDash(look.dash.map(pixels => pixels / meter)); context.stroke(shapes.dashed)
  context.restore()
}

/** The symbol of one piece, around the middle of its group. `scale` is how many pixels of the drawing make a meter.
 *  With `reach` it can be clicked, so many pixels around it too. */
export function FurnitureMark({ item, scale, look = 'plain', reach = null }) {
  const piece = furniturePiece(item.kind), size = sizeOf(item), [wide, deep] = size.map(meters => meters * scale)
  if (!piece) return null
  return <>
    {reach !== null && <Rect name="furniture-hit" x={-wide / 2} y={-deep / 2} width={wide} height={deep} fill="transparent" stroke="transparent" strokeWidth={0} hitStrokeWidth={reach}/>}
    <Shape name={`furniture-symbol-${item.kind}`} listening={false} scaleX={scale} scaleY={scale} look={look} sceneFunc={(context, shape) => drawFurniture(context, shapesOf(piece, size), LOOKS[look], shape.getAbsoluteScale().x)}/>
  </>
}
