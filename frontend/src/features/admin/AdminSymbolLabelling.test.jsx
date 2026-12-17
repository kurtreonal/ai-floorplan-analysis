/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('../../api/symbolLabelling.js', () => ({
  PROJECT_GROUP_PATTERN: /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$/,
  getLabellingCapabilities: vi.fn(),
  listLabellingSets: vi.fn(),
  getLabellingSet: vi.fn(),
  getLabellingPage: vi.fn(),
  getLabellingSuggestions: vi.fn(),
  fetchLabellingPageImage: vi.fn(),
  saveLabellingRevision: vi.fn(),
  approveLabellingRevision: vi.fn(),
  exportLabellingSet: vi.fn(),
  createLabellingSet: vi.fn(),
  uploadLabellingPage: vi.fn(),
}))
vi.mock('../../api/adminLegends.js', () => ({
  listAdminLegends: vi.fn().mockResolvedValue([
    { id: 31, class_id: 5, name: 'Duplex convenience outlet [sheet-51:L01N]', is_active: true },
    { id: 32, class_id: 6, name: 'Single-pole switch [sheet-51:L02]', is_active: true },
  ]),
}))
// The Konva canvas needs a real <canvas>; this stand-in exposes the drawing
// callback and the active tool so the workspace logic can be tested.
vi.mock('./LabellingCanvas.jsx', () => ({
  LabellingCanvas: ({ mode, items, suggestions = [], selectedSuggestionId, onCreate }) => <div data-testid="canvas"
    data-mode={mode} data-count={items.length} data-suggestions={suggestions.length} data-selected-suggestion={selectedSuggestionId ?? ''}>
    <button type="button" onClick={() => onCreate({ x: 10, y: 10, width: 8, height: 8 }, mode)}>mock draw</button>
  </div>,
}))

const api = await import('../../api/symbolLabelling.js')
const { AdminSymbolLabelling, LabellingWorkspace, UploadPanel } = await import('./AdminSymbolLabelling.jsx')

const SET = { id: 4, name: 'SD0 test v2', purpose: 'sealed_test', created_at: '2026-12-11T00:00:00',
  page_count: 3, layout_page_count: 2, state_counts: { unlabelled: 1, in_progress: 0, complete: 1, approved: 0 } }
const PAGE = { id: 11, set_id: 4, set_name: 'SD0 test v2', set_purpose: 'sealed_test', page_kind: 'layout',
  project_group: 'set-01', width: 1833, height: 3032, display_order: 1, state: 'unlabelled', latest_revision_number: 0,
  annotation_count: 0, legend_page_ids: [], latest_revision: null, approval: null }
const LEGENDS = [{ id: 31, class_id: 5, name: 'Duplex convenience outlet [sheet-51:L01N]', is_active: true },
  { id: 32, class_id: 6, name: 'Single-pole switch [sheet-51:L02]', is_active: true }]

beforeEach(() => {
  api.getLabellingCapabilities.mockResolvedValue({ can_label: true, can_approve: false })
  api.listLabellingSets.mockResolvedValue([SET])
  api.getLabellingSet.mockResolvedValue({ ...SET, pages: [
    { id: 11, page_kind: 'layout', project_group: 'set-01', width: 1833, height: 3032, display_order: 1,
      state: 'unlabelled', latest_revision_number: 0, annotation_count: 0 },
    { id: 12, page_kind: 'legend', project_group: 'set-01', width: 900, height: 600, display_order: 2,
      state: 'unlabelled', latest_revision_number: 0, annotation_count: 0 },
  ] })
  api.getLabellingPage.mockResolvedValue(PAGE)
  api.fetchLabellingPageImage.mockResolvedValue(new Blob(['x']))
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:page')
  globalThis.URL.revokeObjectURL = vi.fn()
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

const key = (init) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init })) })

it('lists sets, then the set page with floor plans, legend sheets and an upload panel', async () => {
  render(<AdminSymbolLabelling />)
  expect(await screen.findByRole('form', { name: 'New labelling set' })).toBeTruthy()
  fireEvent.click(await screen.findByRole('button', { name: /SD0 test v2/ }))
  expect(await screen.findByText(/label from scratch/i)).toBeTruthy()
  expect(screen.getByRole('region', { name: 'Upload floor plans' })).toBeTruthy()
  expect(screen.getByText('Not started')).toBeTruthy()
  expect(screen.getByText(/Legend sheets: set-01 \(1\)/)).toBeTruthy()
})

it('explains access when the user may neither label nor approve', async () => {
  api.getLabellingCapabilities.mockResolvedValue({ can_label: false, can_approve: false })
  render(<AdminSymbolLabelling />)
  expect(await screen.findByText(/Only Admins, Designers and the assigned Dataset Approver/)).toBeTruthy()
  expect(api.listLabellingSets).not.toHaveBeenCalled()
})

it('uploads each chosen image to the set with its drawing set and page type', async () => {
  api.uploadLabellingPage.mockResolvedValue({ id: 50, width: 100, height: 80 })
  const onUploaded = vi.fn()
  render(<UploadPanel setId={4} existingGroups={['set-01']} onUploaded={onUploaded} />)
  const files = [new File(['a'], 'a.png', { type: 'image/png' }), new File(['b'], 'b.jpg', { type: 'image/jpeg' }),
    new File(['c'], 'c.pdf', { type: 'application/pdf' })]
  fireEvent.change(screen.getByLabelText(/Images/), { target: { files } })
  expect(screen.getByText(/other files were skipped/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Upload 2 floor plan/ }))
  expect(await screen.findByText(/✓ b.jpg/)).toBeTruthy()
  expect(api.uploadLabellingPage).toHaveBeenCalledTimes(2)
  expect(api.uploadLabellingPage.mock.calls[0][1]).toMatchObject({ pageKind: 'layout', projectGroup: 'set-01' })
  expect(onUploaded).toHaveBeenCalled()
})

it('keeps the chosen label and drawing tool for every new box, with undo and redo', async () => {
  render(<LabellingWorkspace pageId={11} capabilities={{ can_label: true, can_approve: false }} legends={LEGENDS} onClose={() => {}} />)
  fireEvent.change(await screen.findByLabelText('Active label'), { target: { value: '31' } })
  expect(screen.getByText(/New boxes get:/).parentElement.textContent).toMatch(/Duplex convenience outlet/)
  fireEvent.click(screen.getByRole('button', { name: 'mock draw' }))
  fireEvent.click(screen.getByRole('button', { name: 'mock draw' }))
  expect(screen.getByTestId('canvas').dataset.mode).toBe('symbol')
  expect(screen.getByText('2 symbols · 0 skip areas')).toBeTruthy()
  key({ key: 'z', ctrlKey: true })
  expect(screen.getByText('1 symbols · 0 skip areas')).toBeTruthy()
  key({ key: 'y', ctrlKey: true })
  expect(screen.getByText('2 symbols · 0 skip areas')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Undo/ }))
  expect(screen.getByText('1 symbols · 0 skip areas')).toBeTruthy()
  key({ key: '1' })
  expect(screen.getByRole('group', { name: 'Recent labels' }).textContent).toMatch(/1 · Duplex convenience outlet/)
  key({ key: 'i' })
  expect(screen.getByTestId('canvas').dataset.mode).toBe('ignore')
  key({ key: '?' })
  expect(screen.getByRole('region', { name: 'Keyboard shortcuts' }).textContent).toMatch(/Ctrl\+Shift\+Z/)
})

it('switches back to Select after each box when continuous drawing is off', async () => {
  render(<LabellingWorkspace pageId={11} capabilities={{ can_label: true, can_approve: false }} legends={LEGENDS} onClose={() => {}} />)
  fireEvent.click(await screen.findByLabelText(/Continuous drawing/))
  fireEvent.click(screen.getByRole('button', { name: 'mock draw' }))
  expect(screen.getByTestId('canvas').dataset.mode).toBe('select')
  expect(screen.getByText(/1 need a legend/)).toBeTruthy()
})

const TRAINING_PAGE = { ...PAGE, id: 21, set_id: 6, set_name: 'SD3 training v1', set_purpose: 'training' }
const SUGGESTIONS = { page_id: 21, available: true, detector: { profile: 'power80' }, generated_at: '2026-12-15T00:00:00', items: [
  { id: 's0001', x: 10, y: 10, width: 20, height: 20, catalog_legend_id: 32, score: 0.55, model_class_id: 6 },
  { id: 's0002', x: 100, y: 10, width: 20, height: 20, catalog_legend_id: 31, score: 0.93, model_class_id: 5 },
  { id: 's0003', x: 200, y: 10, width: 20, height: 20, catalog_legend_id: 31, score: 0.97, model_class_id: 5 },
] }

it('never asks for detector suggestions on a sealed test page', async () => {
  render(<LabellingWorkspace pageId={11} capabilities={{ can_label: true, can_approve: false }} legends={LEGENDS} onClose={() => {}} />)
  expect(await screen.findByLabelText('Active label')).toBeTruthy()
  expect(api.getLabellingSuggestions).not.toHaveBeenCalled()
  expect(screen.queryByRole('region', { name: 'Detector suggestions' })).toBeNull()
})

it('reviews training-set suggestions: next, accept, dismiss and accept confident ones, all undoable', async () => {
  api.getLabellingPage.mockResolvedValue(TRAINING_PAGE)
  api.getLabellingSuggestions.mockResolvedValue(SUGGESTIONS)
  render(<LabellingWorkspace pageId={21} capabilities={{ can_label: true, can_approve: false }} legends={LEGENDS} onClose={() => {}} />)
  const panel = await screen.findByRole('region', { name: 'Detector suggestions' })
  await screen.findByText(/3 of 3 still to review/)
  const canvas = screen.getByTestId('canvas')
  expect(canvas.dataset.suggestions).toBe('3')
  key({ key: 'n' })
  expect(canvas.dataset.selectedSuggestion).toBe('s0001')
  expect(panel.textContent).toMatch(/Single-pole switch · detector score 0.55/)
  key({ key: 'a' })
  expect(screen.getByText('1 symbols · 0 skip areas')).toBeTruthy()
  expect(canvas.dataset.suggestions).toBe('2')
  expect(canvas.dataset.selectedSuggestion).toBe('s0002')
  key({ key: 'x' })
  expect(canvas.dataset.suggestions).toBe('1')
  expect(canvas.dataset.selectedSuggestion).toBe('s0003')
  key({ key: 'A', shiftKey: true })
  expect(screen.getByText('2 symbols · 0 skip areas')).toBeTruthy()
  expect(canvas.dataset.suggestions).toBe('0')
  key({ key: 'z', ctrlKey: true })
  expect(canvas.dataset.suggestions).toBe('1')
  key({ key: 's' })
  expect(canvas.dataset.suggestions).toBe('0')
  expect(api.saveLabellingRevision).not.toHaveBeenCalled()
})

it('lists a symbol imported from several legend sheets once, under its canonical entry', async () => {
  const legends = [...LEGENDS, { id: 33, class_id: 7, name: 'Duplex convenience outlet [sheet-10:L01]', is_active: true }]
  render(<LabellingWorkspace pageId={11} capabilities={{ can_label: true, can_approve: false }} legends={legends} onClose={() => {}} />)
  const picker = await screen.findByLabelText('Active label')
  const outlets = [...picker.querySelectorAll('option')].filter((option) => /Duplex convenience outlet/.test(option.textContent))
  expect(outlets.map((option) => [option.value, option.textContent])).toEqual([['31', 'Duplex convenience outlet · 2 legend sheets']])
})
