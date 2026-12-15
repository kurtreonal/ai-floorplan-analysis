import { API_BASE_URL } from './auth.js'

const BASE = `${API_BASE_URL}/api/admin/symbol-labelling`
const MESSAGES = {
  401: 'Your session expired. Sign in again.',
  403: 'You are not authorized for this labelling action.',
  404: 'That labelling record no longer exists. Reload the list.',
  409: 'This page changed since you opened it. Reload it before saving again.',
  422: 'The labels could not be saved. Check that every symbol has a legend and lies on the page.',
}

export class LabellingApiError extends Error {
  constructor(message, status = 0, code = null) {
    super(message)
    this.name = 'LabellingApiError'
    this.status = status
    this.code = code
  }
}

const positiveId = (value) => Number.isSafeInteger(value) && value > 0

async function failure(response) {
  const error = await response.json().then((body) => body?.detail?.error, () => null)
  const message = typeof error?.message === 'string' ? error.message : MESSAGES[response.status]
  return new LabellingApiError(message || 'The labelling service is unavailable. Try again shortly.',
    response.status, typeof error?.code === 'string' ? error.code : null)
}

async function json(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method, credentials: 'include', signal,
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  if (!response.ok) throw await failure(response)
  return response.json()
}

function requireId(value) {
  if (!positiveId(value)) throw new LabellingApiError('Invalid labelling record.')
  return value
}

export async function getLabellingCapabilities(options) {
  const result = await json('/capabilities', options)
  if (typeof result?.can_label !== 'boolean' || typeof result?.can_approve !== 'boolean') {
    throw new LabellingApiError('The labelling service returned an invalid result.')
  }
  return result
}

export async function listLabellingSets(options) {
  const result = await json('/sets', options)
  if (!Array.isArray(result) || !result.every((row) => positiveId(row?.id) && typeof row.name === 'string')) {
    throw new LabellingApiError('The labelling service returned an invalid result.')
  }
  return result
}

export async function getLabellingSet(setId, options) {
  const result = await json(`/sets/${requireId(setId)}`, options)
  if (!Array.isArray(result?.pages)) throw new LabellingApiError('The labelling service returned an invalid result.')
  return result
}

export async function getLabellingPage(pageId, options) {
  const result = await json(`/pages/${requireId(pageId)}`, options)
  if (!positiveId(result?.id) || !(result.width > 0) || !(result.height > 0)) {
    throw new LabellingApiError('The labelling service returned an invalid result.')
  }
  return result
}

// Detector suggestions (training sets only). Never labels by themselves: the
// labeller accepts each one into the page before it is saved.
export async function getLabellingSuggestions(pageId, options) {
  const result = await json(`/pages/${requireId(pageId)}/suggestions`, options)
  const valid = typeof result?.available === 'boolean' && Array.isArray(result.items) && result.items.every((row) =>
    typeof row?.id === 'string' && positiveId(row.catalog_legend_id) && Number.isFinite(row.score)
    && [row.x, row.y, row.width, row.height].every(Number.isFinite))
  if (!valid) throw new LabellingApiError('The labelling service returned an invalid result.')
  return result
}

export async function fetchLabellingPageImage(pageId, { signal } = {}) {
  const response = await fetch(`${BASE}/pages/${requireId(pageId)}/image`, {
    credentials: 'include', signal, headers: { Accept: 'image/png,image/jpeg' },
  })
  if (!response.ok) throw await failure(response)
  return response.blob()
}

export function saveLabellingRevision(pageId, { baseRevisionNumber, items, markComplete }) {
  if (!Number.isSafeInteger(baseRevisionNumber) || baseRevisionNumber < 0 || !Array.isArray(items)) {
    throw new LabellingApiError('Invalid labelling revision.')
  }
  return json(`/pages/${requireId(pageId)}/revisions`, {
    method: 'POST',
    body: { base_revision_number: baseRevisionNumber, items, mark_complete: Boolean(markComplete) },
  })
}

export function approveLabellingRevision(pageId, revisionId) {
  return json(`/pages/${requireId(pageId)}/approval`, { method: 'POST', body: { revision_id: requireId(revisionId) } })
}

export async function createLabellingSet({ name, purpose }) {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (!trimmed || trimmed.length > 120 || !['sealed_test', 'validation', 'training'].includes(purpose)) {
    throw new LabellingApiError('Enter a set name (up to 120 characters) and choose its purpose.')
  }
  const result = await json('/sets', { method: 'POST', body: { name: trimmed, purpose } })
  if (!positiveId(result?.id)) throw new LabellingApiError('The labelling service returned an invalid result.')
  return result
}

export const PROJECT_GROUP_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$/

export async function uploadLabellingPage(setId, { file, pageKind, projectGroup }) {
  const group = typeof projectGroup === 'string' ? projectGroup.trim() : ''
  if (!PROJECT_GROUP_PATTERN.test(group)) {
    throw new LabellingApiError('Enter a drawing-set name using letters, numbers, spaces, dots, dashes or underscores.')
  }
  if (!['layout', 'legend'].includes(pageKind)) throw new LabellingApiError('Choose whether this is a floor plan or a legend sheet.')
  if (!file || !['image/png', 'image/jpeg'].includes(file.type)) throw new LabellingApiError(`${file?.name || 'This file'} is not a PNG or JPEG image.`)
  const form = new FormData()
  form.append('file', file)
  form.append('page_kind', pageKind)
  form.append('project_group', group)
  const response = await fetch(`${BASE}/sets/${requireId(setId)}/pages`, {
    method: 'POST', credentials: 'include', headers: { Accept: 'application/json' }, body: form,
  })
  if (!response.ok) {
    const error = await failure(response)
    if (response.status === 409 && !error.code) error.message = 'This exact image is already in the set.'
    if (response.status === 413) error.message = 'The image is larger than the allowed upload size.'
    throw error
  }
  return response.json()
}

export function exportLabellingSet(setId) {
  return json(`/sets/${requireId(setId)}/export`)
}
