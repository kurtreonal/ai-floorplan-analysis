export function fitCanvas(sourceWidth, sourceHeight, availableWidth, availableHeight) {
  if (![sourceWidth, sourceHeight, availableWidth, availableHeight].every(
    (value) => Number.isFinite(value) && value > 0,
  )) throw new Error('Canvas dimensions must be positive finite numbers.')
  const scale = Math.min(availableWidth / sourceWidth, availableHeight / sourceHeight)
  return { scale, width: sourceWidth * scale, height: sourceHeight * scale }
}

// View transform only: locate the selected draft object without editing its geometry.
/** The part of the sheet that has something on it. */
export function drawingBounds(draft, width, height) {
  let left=width, top=height, right=0, bottom=0, count=0
  const point=p=>{if(p && Number.isFinite(p.x) && Number.isFinite(p.y)){left=Math.min(left,p.x);top=Math.min(top,p.y);right=Math.max(right,p.x);bottom=Math.max(bottom,p.y);count++}}
  for(const wall of draft.walls)if(wall.disposition!=='rejected'){point(wall.start);point(wall.end)}
  for(const symbol of draft.symbols)if(symbol.disposition!=='rejected')point(symbol.center)
  for(const wire of draft.wirings || [])if(wire.disposition!=='rejected' && !wire.suppression_reason)for(const p of wire.points)point(p)
  return count ? {x:left,y:top,width:Math.max(1,right-left),height:Math.max(1,bottom-top)} : {x:0,y:0,width,height}
}

/** Brings an item into the free part of the view. The view stays where it is when the item already
 *  shows at full size. Otherwise it moves there, at full size or at the closer look of the person. */
export function focusCanvasItem(draft, selection, viewport, current) {
  const item = draft?.[`${selection?.kind}s`]?.find(value => value.id === selection.id && value.disposition !== 'rejected')
  if (!item) return null
  const points = (['symbol', 'proposal'].includes(selection.kind) ? [item.center]
    : ['wiring', 'opening'].includes(selection.kind) ? item.points
      : selection.kind === 'room' ? item.boundary : [item.start, item.end])?.filter(point => point && [point.x, point.y].every(Number.isFinite))
  if (!points?.length || !(viewport.width > 0 && viewport.height > 0)) return null
  const xs = points.map(point => point.x), ys = points.map(point => point.y)
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys)
  const scale = Math.min(current.scale >= .9 ? current.scale : 1, viewport.width / ((right - left) * 1.25 || 1), viewport.height / ((bottom - top) * 1.25 || 1))
  const shows = (from, to, start, size, offset) => from * scale + offset >= start && to * scale + offset <= start + size
  if (scale === current.scale && shows(left, right, viewport.x, viewport.width, current.x) && shows(top, bottom, viewport.y, viewport.height, current.y)) return current
  return { scale, x: viewport.x + viewport.width / 2 - (left + right) / 2 * scale,
    y: viewport.y + viewport.height / 2 - (top + bottom) / 2 * scale }
}

export function wallLinePoints(wall) {
  const { start, end } = wall.raw_pixels
  if (![start.x, start.y, end.x, end.y].every((value) => Number.isFinite(value) && value >= 0)) {
    throw new Error('Wall coordinates are invalid.')
  }
  return [start.x, start.y, end.x, end.y]
}

export function symbolRectangle(symbol) {
  const { x_min: x, y_min: y, x_max, y_max } = symbol.bounding_box
  if (![x, y, x_max, y_max].every((value) => Number.isFinite(value) && value >= 0)
    || x_max < x || y_max < y) throw new Error('Symbol coordinates are invalid.')
  return { x, y, width: x_max - x, height: y_max - y }
}

export function stagePointToSource(pointer, scale, imageWidth, imageHeight) {
  if (!pointer || !Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)
    || !Number.isFinite(scale) || scale <= 0
    || !Number.isFinite(imageWidth) || imageWidth <= 0
    || !Number.isFinite(imageHeight) || imageHeight <= 0) {
    throw new Error('Placement coordinates are invalid.')
  }
  const x = pointer.x / scale
  const y = pointer.y / scale
  if (x < 0 || y < 0 || x > imageWidth || y > imageHeight) {
    throw new Error('Placement coordinates are outside the image.')
  }
  return {
    x: Number(x.toFixed(6)),
    y: Number(y.toFixed(6)),
  }
}

export function detectedSelectionKey(id) {
  return `detected:${id}`
}

export function manualSelectionKey(id) {
  return `manual:${id}`
}

export const STATUS_PRESENTATION = Object.freeze({
  detected: { label: 'Detected — awaiting Designer review', color: '#146c94', dash: [] },
  needs_review: { label: 'Needs review — below threshold', color: '#b54708', dash: [8, 4] },
  verified: { label: 'Verified', color: '#297a4a', dash: [] },
})

export const REVIEW_PRESENTATION = Object.freeze({
  pending: { label: 'Pending Designer decision', color: null, dash: null },
  confirmed: { label: 'Confirmed by Designer', color: '#297a4a', dash: [] },
  deleted: { label: 'Rejected by Designer', color: '#6b7280', dash: [5, 4] },
})

export const MANUAL_PRESENTATION = Object.freeze({
  label: 'Manually added',
  color: '#7c3aed',
  dash: [],
})

export function symbolPresentation(symbol) {
  const decision = symbol.review?.decision || 'pending'
  const reviewStyle = REVIEW_PRESENTATION[decision]
  if (!reviewStyle) throw new Error('Symbol review decision is invalid.')
  return decision === 'pending' ? STATUS_PRESENTATION[symbol.status] : reviewStyle
}
