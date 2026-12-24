import { describe, expect, it } from 'vitest'
import {
  boxFromPoints,
  clampBox,
  fitView,
  iou,
  itemProblem,
  newItemId,
  pendingSuggestions,
  stageToSource,
  stepSuggestion,
  suggestionToItem,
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

describe('labelling history and editing helpers', () => {
  it('undoes and redoes edits, coalescing repeated keyed edits into one step', async () => {
    const { historyCommit, historyRedo, historyStart, historyUndo } = await import('./labellingGeometry.js')
    let doc = historyStart([])
    doc = historyCommit(doc, [{ id: 'a' }])
    doc = historyCommit(doc, [{ id: 'a', t: 'C' }], 'text:a')
    doc = historyCommit(doc, [{ id: 'a', t: 'CC' }], 'text:a')
    expect(doc.past).toHaveLength(2)
    doc = historyUndo(doc)
    expect(doc.items).toEqual([{ id: 'a' }])
    doc = historyRedo(doc)
    expect(doc.items).toEqual([{ id: 'a', t: 'CC' }])
    expect(historyCommit(doc, doc.items)).toBe(doc)
    expect(historyUndo(historyStart([]))).toEqual(historyStart([]))
  })

  it('nudges and duplicates inside the page, steps through the boxes and keeps recent labels unique', async () => {
    const { duplicateItem, nudge, pushRecent, stepSelection } = await import('./labellingGeometry.js')
    const item = { id: 'a', kind: 'symbol', x: 95, y: 5, width: 10, height: 10, catalog_legend_id: 3 }
    expect(nudge(item, 10, -10, 100, 80)).toMatchObject({ x: 90, y: 0 })
    const copy = duplicateItem(item, 100, 80, 'b')
    expect(copy).toMatchObject({ id: 'b', x: 90, y: 10, catalog_legend_id: 3 })
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    expect(stepSelection(items, null, 1)).toBe('a')
    expect(stepSelection(items, 'a', 1)).toBe('b')
    expect(stepSelection(items, null, -1)).toBe('c')
    // Past the last box there is none, so Tab can leave the sheet.
    expect(stepSelection(items, 'c', 1)).toBeNull()
    expect(stepSelection([], 'a', 1)).toBeNull()
    expect(pushRecent([3, 2, 1], 2)).toEqual([2, 3, 1])
    expect(pushRecent(Array.from({ length: 9 }, (_, index) => index + 1), 42)).toHaveLength(9)
  })
})

describe('detector suggestions', () => {
  const suggestions = [
    { id: 's1', x: 0, y: 0, width: 10, height: 10, catalog_legend_id: 4, score: 0.5 },
    { id: 's2', x: 50, y: 0, width: 10, height: 10, catalog_legend_id: 5, score: 0.9 },
    { id: 's3', x: 80, y: 0, width: 10, height: 10, catalog_legend_id: 5, score: 0.95 },
  ]

  it('hides dismissed suggestions and ones a label already covers', () => {
    expect(iou({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 0, width: 10, height: 10 })).toBeCloseTo(1 / 3)
    expect(iou({ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 0, width: 10, height: 10 })).toBe(0)
    const covered = [{ id: 'l1', kind: 'symbol', x: 1, y: 1, width: 10, height: 10, catalog_legend_id: 4 }]
    expect(pendingSuggestions(suggestions, covered, new Set(['s3'])).map((row) => row.id)).toEqual(['s2'])
  })

  it('turns an accepted suggestion into a plain symbol label and steps through the rest', () => {
    expect(suggestionToItem(suggestions[1], 'l9')).toEqual(
      { id: 'l9', kind: 'symbol', x: 50, y: 0, width: 10, height: 10, catalog_legend_id: 5 })
    expect(stepSuggestion(suggestions, null, 1).id).toBe('s1')
    expect(stepSuggestion(suggestions, 's3', 1).id).toBe('s1')
    expect(stepSuggestion(suggestions, 's1', -1).id).toBe('s3')
    expect(stepSuggestion([], null, 1)).toBeNull()
  })
})
