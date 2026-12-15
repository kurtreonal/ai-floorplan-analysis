/* @vitest-environment jsdom */
import { afterEach, expect, it, vi } from 'vitest'
import {
  approveLabellingRevision,
  getLabellingCapabilities,
  getLabellingSuggestions,
  listLabellingSets,
  saveLabellingRevision,
} from './symbolLabelling.js'

afterEach(() => vi.unstubAllGlobals())

it('reads capabilities with the session cookie and rejects malformed results', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ can_label: true, can_approve: false }) })
  vi.stubGlobal('fetch', fetch)
  expect(await getLabellingCapabilities()).toEqual({ can_label: true, can_approve: false })
  expect(fetch.mock.calls[0][0]).toMatch(/\/api\/admin\/symbol-labelling\/capabilities$/)
  expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'GET', credentials: 'include' })
  fetch.mockResolvedValue({ ok: true, json: async () => ({ can_label: 'yes' }) })
  await expect(getLabellingCapabilities()).rejects.toThrow('invalid result')
  fetch.mockResolvedValue({ ok: true, json: async () => [{ id: 0, name: 'x' }] })
  await expect(listLabellingSets()).rejects.toThrow('invalid result')
})

it('posts revisions with the base revision and surfaces server conflicts', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 3, revision_number: 2 }) })
  vi.stubGlobal('fetch', fetch)
  await saveLabellingRevision(7, { baseRevisionNumber: 1, items: [{ id: 'a' }], markComplete: true })
  expect(fetch.mock.calls[0][0]).toMatch(/\/pages\/7\/revisions$/)
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ base_revision_number: 1, items: [{ id: 'a' }], mark_complete: true })
  fetch.mockResolvedValue({ ok: false, status: 409, json: async () => ({ detail: { error: {
    code: 'LABELLING_REVISION_CONFLICT', message: 'The page changed since it was opened. Reload it before saving.' } } }) })
  await expect(saveLabellingRevision(7, { baseRevisionNumber: 1, items: [] })).rejects.toMatchObject({
    status: 409, code: 'LABELLING_REVISION_CONFLICT' })
  expect(() => saveLabellingRevision(7, { baseRevisionNumber: -1, items: [] })).toThrow('Invalid')
  expect(() => approveLabellingRevision(7, 0)).toThrow('Invalid')
})

it('creates sets and uploads only PNG/JPEG pages as multipart form data', async () => {
  const { createLabellingSet, uploadLabellingPage } = await import('./symbolLabelling.js')
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 5, name: 'Batch' }) })
  vi.stubGlobal('fetch', fetch)
  await createLabellingSet({ name: ' Batch ', purpose: 'training' })
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ name: 'Batch', purpose: 'training' })
  await expect(createLabellingSet({ name: ' ', purpose: 'training' })).rejects.toThrow('set name')
  const file = new File(['x'], 'plan.png', { type: 'image/png' })
  fetch.mockResolvedValue({ ok: true, json: async () => ({ id: 9, width: 10, height: 10 }) })
  await uploadLabellingPage(5, { file, pageKind: 'layout', projectGroup: 'set-28' })
  const [url, init] = fetch.mock.calls[1]
  expect(url).toMatch(/\/sets\/5\/pages$/)
  expect(init.body.get('page_kind')).toBe('layout')
  expect(init.body.get('project_group')).toBe('set-28')
  await expect(uploadLabellingPage(5, { file: new File(['x'], 'a.pdf', { type: 'application/pdf' }), pageKind: 'layout', projectGroup: 'set-28' }))
    .rejects.toThrow('not a PNG or JPEG')
  await expect(uploadLabellingPage(5, { file, pageKind: 'layout', projectGroup: '../x' })).rejects.toThrow('drawing-set name')
  fetch.mockResolvedValue({ ok: false, status: 413, json: async () => ({}) })
  await expect(uploadLabellingPage(5, { file, pageKind: 'layout', projectGroup: 'set-28' })).rejects.toThrow('larger than')
})

it('reads detector suggestions for a page and rejects malformed ones', async () => {
  const item = { id: 's0001', x: 1, y: 2, width: 8, height: 6, catalog_legend_id: 31, score: 0.7, model_class_id: 5 }
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ page_id: 7, available: true, items: [item] }) })
  vi.stubGlobal('fetch', fetch)
  expect((await getLabellingSuggestions(7)).items).toEqual([item])
  expect(fetch.mock.calls[0][0]).toMatch(/\/pages\/7\/suggestions$/)
  fetch.mockResolvedValue({ ok: true, json: async () => ({ available: true, items: [{ ...item, catalog_legend_id: 0 }] }) })
  await expect(getLabellingSuggestions(7)).rejects.toThrow(/invalid result/)
  fetch.mockResolvedValue({ ok: false, status: 409, json: async () => ({ detail: { error: {
    code: 'LABELLING_SUGGESTIONS_NOT_ALLOWED', message: 'Detector suggestions are offered only for training sets.' } } }) })
  await expect(getLabellingSuggestions(7)).rejects.toMatchObject({ status: 409, code: 'LABELLING_SUGGESTIONS_NOT_ALLOWED' })
})
