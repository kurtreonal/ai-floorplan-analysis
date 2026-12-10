/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('../../api/symbolLabelling.js', () => ({
  getLabellingCapabilities: vi.fn(),
  listLabellingSets: vi.fn(),
  getLabellingSet: vi.fn(),
  getLabellingPage: vi.fn(),
  fetchLabellingPageImage: vi.fn(),
  saveLabellingRevision: vi.fn(),
  approveLabellingRevision: vi.fn(),
  exportLabellingSet: vi.fn(),
}))
vi.mock('../../api/adminLegends.js', () => ({ listAdminLegends: vi.fn().mockResolvedValue([]) }))
vi.mock('./LabellingCanvas.jsx', () => ({ LabellingCanvas: () => <div data-testid="canvas" /> }))

const api = await import('../../api/symbolLabelling.js')
const { AdminSymbolLabelling } = await import('./AdminSymbolLabelling.jsx')

const SET = { id: 4, name: 'SD0 test v2', purpose: 'sealed_test', created_at: '2026-12-11T00:00:00',
  page_count: 3, layout_page_count: 2, state_counts: { unlabelled: 1, in_progress: 0, complete: 1, approved: 0 } }

beforeEach(() => {
  api.getLabellingCapabilities.mockResolvedValue({ can_label: true, can_approve: false })
  api.listLabellingSets.mockResolvedValue([SET])
  api.getLabellingSet.mockResolvedValue({ ...SET, pages: [
    { id: 11, page_kind: 'layout', project_group: 'set-01', width: 1833, height: 3032, display_order: 1,
      state: 'unlabelled', latest_revision_number: 0, annotation_count: 0 },
    { id: 12, page_kind: 'legend', project_group: 'set-01', width: 900, height: 600, display_order: 2,
      state: 'unlabelled', latest_revision_number: 0, annotation_count: 0 },
  ] })
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('lists sets, then only the layout pages of the chosen set with their status', async () => {
  render(<AdminSymbolLabelling />)
  fireEvent.click(await screen.findByRole('button', { name: /SD0 test v2/ }))
  expect(await screen.findByText(/label from scratch/i)).toBeTruthy()
  expect(screen.getAllByRole('row')).toHaveLength(2)
  expect(screen.getByText('Not started')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Open' })).toBeTruthy()
})

it('explains access when the user may neither label nor approve', async () => {
  api.getLabellingCapabilities.mockResolvedValue({ can_label: false, can_approve: false })
  render(<AdminSymbolLabelling />)
  expect(await screen.findByText(/Only Admins and the assigned VED AI Dataset Approver/)).toBeTruthy()
  expect(api.listLabellingSets).not.toHaveBeenCalled()
})

it('opens a page in the workspace with drawing tools for a labeller', async () => {
  api.getLabellingPage.mockResolvedValue({ id: 11, set_id: 4, set_name: 'SD0 test v2', set_purpose: 'sealed_test',
    page_kind: 'layout', project_group: 'set-01', width: 1833, height: 3032, display_order: 1, state: 'unlabelled',
    latest_revision_number: 0, annotation_count: 0, legend_page_ids: [12], latest_revision: null, approval: null })
  api.fetchLabellingPageImage.mockResolvedValue(new Blob(['x']))
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:page')
  globalThis.URL.revokeObjectURL = vi.fn()
  render(<AdminSymbolLabelling />)
  fireEvent.click(await screen.findByRole('button', { name: /SD0 test v2/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Open' }))
  expect(await screen.findByRole('button', { name: /Draw symbol/ })).toBeTruthy()
  expect(screen.getByTestId('canvas')).toBeTruthy()
  expect(screen.getByRole('button', { name: /Save & mark complete/ })).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Approve this revision/ })).toBeNull()
})
