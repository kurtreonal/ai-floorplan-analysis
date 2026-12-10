import { describe, expect, it } from 'vitest'
import {
  boxFromPoints,
  clampBox,
  fitView,
  itemProblem,
  newItemId,
  stageToSource,
  summarize,
  toPayloadItem,
  zoomAt,
} from './labellingGeometry.js'

describe('labelling geometry', () => {
  it('builds boxes from any drag direction and clamps them to the page', () => {
    expect(boxFromPoints({ x: 50, y: 40 }, { x: 10, y: 5 }, 100, 80)).toEqual({ x: 10, y: 5, width: 40, height: 35 })
    expect(boxFromPoints({ x: -10, y: 70 }, { x: 120, y: 95 }, 100, 80)).toEqual({ x: 0, y: 70, width: 100, height: 10 })
    expect(clampBox({ x: 95, y: -3, width: 10, height: 1 }, 100, 80)).toEqual({ x: 90, y: 0, width: 10, height: 2 })
  })

  it('converts stage points to source pixels and zooms around the pointer', () => {
    const view = { scale: 2, x: 10, y: 20 }
    expect(stageToSource({ x: 30, y: 60 }, view)).toEqual({ x: 10, y: 20 })
    const zoomed = zoomAt(view, { x: 30, y: 60 }, 2)
    expect(stageToSource({ x: 30, y: 60 }, zoomed)).toEqual({ x: 10, y: 20 })
    expect(zoomAt(view, { x: 0, y: 0 }, 1000).scale).toBe(8)
    const fitted = fitView(2000, 1000, 1000, 640)
    expect(fitted.scale).toBe(0.5)
    expect(fitted.y).toBe(70)
  })

  it('requires exactly one legend source for symbols and none for skip areas', () => {
    expect(itemProblem({ kind: 'symbol' })).toMatch(/legend/)
    expect(itemProblem({ kind: 'symbol', catalog_legend_id: 4 })).toBeNull()
    expect(itemProblem({ kind: 'symbol', out_of_catalog_text: '  ' })).toMatch(/legend/)
    expect(itemProblem({ kind: 'symbol', out_of_catalog_text: 'CCTV dome' })).toBeNull()
    expect(itemProblem({ kind: 'ignore' })).toBeNull()
    expect(summarize([{ kind: 'symbol' }, { kind: 'ignore' }, { kind: 'symbol', catalog_legend_id: 1 }]))
      .toEqual({ symbols: 2, ignore: 1, problems: 1 })
  })

  it('sends only API fields with rounded coordinates and trimmed text', () => {
    expect(toPayloadItem({ id: 'a', kind: 'symbol', x: 1.234, y: 2, width: 3.005, height: 4, catalog_legend_id: 9,
      out_of_catalog_text: undefined, extra: true })).toEqual({ id: 'a', kind: 'symbol', x: 1.23, y: 2, width: 3.01, height: 4, catalog_legend_id: 9 })
    expect(toPayloadItem({ id: 'b', kind: 'symbol', x: 0, y: 0, width: 5, height: 5, out_of_catalog_text: ' Dome ' }))
      .toEqual({ id: 'b', kind: 'symbol', x: 0, y: 0, width: 5, height: 5, out_of_catalog_text: 'Dome' })
    expect(toPayloadItem({ id: 'c', kind: 'ignore', x: 0, y: 0, width: 5, height: 5, catalog_legend_id: 3 }))
      .toEqual({ id: 'c', kind: 'ignore', x: 0, y: 0, width: 5, height: 5 })
    expect(newItemId()).not.toBe(newItemId())
    expect(newItemId()).toMatch(/^[A-Za-z0-9_-]+$/)
  })
})
