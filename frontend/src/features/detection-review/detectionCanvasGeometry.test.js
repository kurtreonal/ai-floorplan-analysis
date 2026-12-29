import { describe, expect, it } from 'vitest'

import { fitCanvas, focusCanvasItem } from './detectionCanvasGeometry.js'

describe('bringing an item into view', () => {
  const draft = { symbols: [{ id: 'near', center: { x: 200, y: 300 } }, { id: 'far', center: { x: 1500, y: 900 } }, { id: 'gone', center: { x: 5, y: 5 }, disposition: 'rejected' }],
    wirings: [{ id: 'long', points: [{ x: 0, y: 500 }, { x: 1600, y: 500 }] }] }
  const free = { x: 72, y: 92, width: 900, height: 700 }
  const show = (id, current, kind = 'symbol') => focusCanvasItem(draft, { kind, id }, free, current)
  const onScreen = ({ scale, x, y }, point) => ({ x: point.x * scale + x, y: point.y * scale + y })

  it('goes to full size and puts the item in the middle of the free part', () => {
    const view = show('far', { scale: 0.5, x: 0, y: 0 })
    expect(view.scale).toBe(1)
    expect(onScreen(view, { x: 1500, y: 900 })).toEqual({ x: 522, y: 442 })
  })

  it('stays where it is when the item already shows at full size', () => {
    const current = { scale: 1, x: 100, y: 100 }
    expect(show('near', current)).toBe(current)
    expect(show('far', current)).not.toBe(current)
    const almostFull = { scale: 0.97, x: 100, y: 100 } // a plan that just fits a large screen
    expect(show('near', almostFull)).toBe(almostFull)
  })

  it('keeps the closer look of the person, and steps back for an item that is larger than the view', () => {
    expect(show('far', { scale: 3, x: 0, y: 0 }).scale).toBe(3)
    expect(show('long', { scale: 3, x: 0, y: 0 }, 'wiring').scale).toBe(900 / 2000)
  })

  it('has nothing to show for an item that was removed', () => {
    expect(show('gone', { scale: 1, x: 0, y: 0 })).toBeNull()
  })
})

describe('detection canvas geometry', () => {
  it('fits without changing aspect ratio', () => {
    expect(fitCanvas(1000, 500, 500, 500)).toEqual({ scale: 0.5, width: 500, height: 250 })
    expect(fitCanvas(1000, 500, 2000, 600)).toEqual({ scale: 1.2, width: 1200, height: 600 })
  })

  it('rejects invalid dimensions', () => {
    expect(() => fitCanvas(0, 1, 1, 1)).toThrow()
  })
})
