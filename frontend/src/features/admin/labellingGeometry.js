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

export function summarize(items) {
  return {
    symbols: items.filter((item) => item.kind === 'symbol').length,
    ignore: items.filter((item) => item.kind === 'ignore').length,
    problems: items.filter((item) => itemProblem(item)).length,
  }
}
