// Pure helpers for the Admin symbol-labelling canvas. Boxes are stored in
// source-image pixels (never stage pixels) so saved labels match the page.

export const MINIMUM_BOX = 2
export const MINIMUM_ZOOM = 0.05
export const MAXIMUM_ZOOM = 8

export function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value))
}

export function stageToSource(point, view) {
  return { x: (point.x - view.x) / view.scale, y: (point.y - view.y) / view.scale }
}

export function boxFromPoints(start, end, width, height) {
  const x1 = clamp(Math.min(start.x, end.x), 0, width)
  const y1 = clamp(Math.min(start.y, end.y), 0, height)
  const x2 = clamp(Math.max(start.x, end.x), 0, width)
  const y2 = clamp(Math.max(start.y, end.y), 0, height)
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
}

export function clampBox(box, width, height) {
  const boxWidth = clamp(box.width, MINIMUM_BOX, width)
  const boxHeight = clamp(box.height, MINIMUM_BOX, height)
  return {
    x: clamp(box.x, 0, width - boxWidth),
    y: clamp(box.y, 0, height - boxHeight),
    width: boxWidth,
    height: boxHeight,
  }
}

export function round(box) {
  const two = (value) => Math.round(value * 100) / 100
  return { x: two(box.x), y: two(box.y), width: two(box.width), height: two(box.height) }
}

export function fitView(imageWidth, imageHeight, viewWidth, viewHeight) {
  const scale = clamp(Math.min(viewWidth / imageWidth, viewHeight / imageHeight), MINIMUM_ZOOM, MAXIMUM_ZOOM)
  return { scale, x: (viewWidth - imageWidth * scale) / 2, y: (viewHeight - imageHeight * scale) / 2 }
}

export function zoomAt(view, pointer, factor) {
  const scale = clamp(view.scale * factor, MINIMUM_ZOOM, MAXIMUM_ZOOM)
  const anchor = stageToSource(pointer, view)
  return { scale, x: pointer.x - anchor.x * scale, y: pointer.y - anchor.y * scale }
}

let counter = 0
export function newItemId() {
  counter += 1
  return `l${Date.now().toString(36)}${counter.toString(36)}`
}

export function itemProblem(item) {
  if (item.kind === 'ignore') return null
  const hasLegend = Number.isSafeInteger(item.catalog_legend_id)
  const hasText = typeof item.out_of_catalog_text === 'string' && item.out_of_catalog_text.trim().length > 0
  if (hasLegend === hasText) return 'Choose a catalog legend entry or enter out-of-catalog legend text.'
  return null
}

// The exact payload the API accepts: no client-only fields, trimmed text.
export function toPayloadItem(item) {
  const base = { id: item.id, kind: item.kind, ...round(item) }
  if (item.kind === 'ignore') return base
  if (Number.isSafeInteger(item.catalog_legend_id)) return { ...base, catalog_legend_id: item.catalog_legend_id }
  return { ...base, out_of_catalog_text: item.out_of_catalog_text.trim() }
}

// Undo history: one document of {items, past, future, lastKey}. Edits with
// the same coalesce key (e.g. typing in one text field) share one undo step.
export const HISTORY_LIMIT = 200

export function historyStart(items) {
  return { items, past: [], future: [], lastKey: null }
}

export function historyCommit(document, nextItems, coalesceKey = null) {
  if (nextItems === document.items) return document
  const merge = coalesceKey !== null && coalesceKey === document.lastKey
  return {
    items: nextItems,
    past: merge ? document.past : [...document.past, document.items].slice(-HISTORY_LIMIT),
    future: [],
    lastKey: coalesceKey,
  }
}

export function historyUndo(document) {
  if (!document.past.length) return document
  return { items: document.past.at(-1), past: document.past.slice(0, -1),
    future: [document.items, ...document.future], lastKey: null }
}

export function historyRedo(document) {
  if (!document.future.length) return document
  return { items: document.future[0], past: [...document.past, document.items],
    future: document.future.slice(1), lastKey: null }
}

export function nudge(item, dx, dy, width, height) {
  return { ...item, ...clampBox({ ...item, x: item.x + dx, y: item.y + dy }, width, height) }
}

export function duplicateItem(item, width, height, id = newItemId()) {
  const offset = Math.max(4, Math.round(Math.min(item.width, item.height) / 2))
  return { ...item, id, ...clampBox({ ...item, x: item.x + offset, y: item.y + offset }, width, height) }
}

export function nextSelection(items, selectedId, step) {
  if (!items.length) return null
  const index = items.findIndex((item) => item.id === selectedId)
  if (index < 0) return items[step > 0 ? 0 : items.length - 1].id
  return items[(index + step + items.length) % items.length].id
}

export function pushRecent(list, legendId, limit = 9) {
  if (!Number.isSafeInteger(legendId)) return list
  return [legendId, ...list.filter((value) => value !== legendId)].slice(0, limit)
}

export const SHORTCUTS = [
  ['V', 'Select / move tool'],
  ['B', 'Draw symbol tool'],
  ['I', 'Skip-area tool'],
  ['C', 'Turn continuous drawing on or off'],
  ['1 – 9', 'Use a recent label (also relabels the selected box)'],
  ['L', 'Jump to the active-label search'],
  ['Ctrl+Z', 'Undo'],
  ['Ctrl+Shift+Z / Ctrl+Y', 'Redo'],
  ['Delete / Backspace', 'Delete the selected box'],
  ['Ctrl+D', 'Duplicate the selected box'],
  ['Arrow keys', 'Nudge the selected box 1 px (Shift: 10 px)'],
  ['Tab / Shift+Tab', 'Select the next / previous box'],
  ['Esc', 'Cancel the box being drawn, or deselect'],
  ['+ / −', 'Zoom in / out'],
  ['0', 'Fit the whole page'],
  ['Space + drag', 'Pan while a drawing tool is active'],
  ['Mouse wheel', 'Zoom at the pointer'],
  ['N / Shift+N', 'Next / previous detector suggestion (training sets)'],
  ['A', 'Accept the selected suggestion as a label'],
  ['X', 'Dismiss the selected suggestion'],
  ['Shift+A', 'Accept every shown suggestion scoring 0.90 or more'],
  ['S', 'Show or hide detector suggestions'],
  ['Ctrl+S', 'Save draft'],
  ['Ctrl+Enter', 'Save and mark complete'],
  ['?', 'Show or hide this list'],
]

export function summarize(items) {
  return {
    symbols: items.filter((item) => item.kind === 'symbol').length,
    ignore: items.filter((item) => item.kind === 'ignore').length,
    problems: items.filter((item) => itemProblem(item)).length,
  }
}

// Detector suggestions (training sets only). A suggestion is hidden once the
// labeller dismisses it or a label already covers it (IoU >= 0.5), so undoing
// an accept brings it back.
export const SUGGESTION_OVERLAP = 0.5
export const CONFIDENT_SCORE = 0.9

export function iou(a, b) {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  if (width <= 0 || height <= 0) return 0
  const shared = width * height
  return shared / (a.width * a.height + b.width * b.height - shared)
}

export function pendingSuggestions(suggestions, items, dismissed) {
  return suggestions.filter((suggestion) => !dismissed.has(suggestion.id)
    && !items.some((item) => iou(item, suggestion) >= SUGGESTION_OVERLAP))
}

export function suggestionToItem(suggestion, id = newItemId()) {
  return { id, kind: 'symbol', ...round(suggestion), catalog_legend_id: suggestion.catalog_legend_id }
}

export function stepSuggestion(pending, currentId, step) {
  if (!pending.length) return null
  const index = pending.findIndex((suggestion) => suggestion.id === currentId)
  if (index < 0) return pending[step > 0 ? 0 : pending.length - 1]
  return pending[(index + step + pending.length) % pending.length]
}
