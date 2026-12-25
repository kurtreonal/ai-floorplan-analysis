import { describe, expect, it } from 'vitest'

import { fitCanvas, focusCanvasItem, stagePointToSource, symbolPresentation, symbolRectangle, wallLinePoints } from './detectionCanvasGeometry.js'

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

  it('keeps pending machine styling and distinguishes confirmed and deleted reviews', () => {
    expect(symbolPresentation({ status: 'needs_review', review: null }).color).toBe('#b54708')
    expect(symbolPresentation({ status: 'detected', review: { decision: 'confirmed' } }).color).toBe('#297a4a')
    expect(symbolPresentation({ status: 'detected', review: { decision: 'deleted' } }).color).toBe('#6b7280')
  })

  it('returns source-coordinate wall and symbol geometry unchanged', () => {
    expect(wallLinePoints({ raw_pixels: { start: { x: 1, y: 2 }, end: { x: 3, y: 4 } } })).toEqual([1, 2, 3, 4])
    expect(symbolRectangle({ bounding_box: { x_min: 2, y_min: 3, x_max: 8, y_max: 10 } })).toEqual({ x: 2, y: 3, width: 6, height: 7 })
  })

  it('rejects invalid dimensions and coordinates', () => {
    expect(() => fitCanvas(0, 1, 1, 1)).toThrow()
    expect(() => symbolRectangle({ bounding_box: { x_min: 3, y_min: 0, x_max: 2, y_max: 1 } })).toThrow()
  })

  it('converts responsive stage coordinates to deterministic source pixels', () => {
    expect(stagePointToSource({ x: 125.125, y: 50.25 }, 0.5, 1000, 800)).toEqual({ x: 250.25, y: 100.5 })
    expect(() => stagePointToSource(null, 1, 100, 80)).toThrow()
    expect(() => stagePointToSource({ x: 101, y: 1 }, 1, 100, 80)).toThrow()
  })
})
