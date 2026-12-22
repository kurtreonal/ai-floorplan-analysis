/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { BidFinalizationPanel } from './BidFinalizationPanel.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const money = value => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'PHP' }).format(value)
const BOM = { publication_id: 9, total: '600.00', currency: 'PHP', incomplete: false }
const FINAL = { id: 1, currency: 'PHP', material_total: '600.00', extra_charge_percent: '5.00', extra_charge_amount: '30.00',
  labor_rate: '450.50', floor_area_square_meters: '80.50', labor_amount: '36265.25', subtotal: '36895.25',
  markup_percent: '12.50', markup_amount: '4611.91', grand_total: '41507.16', finalized_at: '2026-12-22T09:00:00', finalized_by_name: 'Synthetic Admin' }

// T3.4 (panel items S22-S24): the server computes the bid; the panel sends only the area.
it('finalizes with the floor area and shows the server breakdown', async () => {
  workflowRequest.mockResolvedValueOnce({ approved_bom: BOM, finalizations: [] }).mockResolvedValueOnce(FINAL)
    .mockResolvedValueOnce({ approved_bom: BOM, finalizations: [FINAL], current_finalization_id: 1 })
  const onChanged = vi.fn()
  render(<BidFinalizationPanel projectId={7} onChanged={onChanged} />)
  expect(await screen.findByText(money(600))).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Floor area (m²)'), { target: { value: '80.5' } })
  fireEvent.click(screen.getByRole('button', { name: 'Finalize bid' }))
  await waitFor(() => expect(onChanged).toHaveBeenCalled())
  expect(workflowRequest).toHaveBeenCalledWith('/projects/7/bid-finalizations', { method: 'POST', body: { floor_area_square_meters: '80.5' } })
  expect(await screen.findByText(money(41507.16))).toBeTruthy()
  expect(screen.getByText('Labor (80.50 m² × ' + money(450.5) + ')')).toBeTruthy()
  expect(screen.getByText(money(4611.91))).toBeTruthy()
})

it('offers no finalize form without a complete approved BOM', async () => {
  workflowRequest.mockResolvedValueOnce({ approved_bom: { ...BOM, incomplete: true }, finalizations: [] })
  render(<BidFinalizationPanel projectId={7} />)
  expect((await screen.findByRole('note')).textContent).toMatch(/unpriced or unmeasured/)
  expect(screen.queryByRole('button', { name: 'Finalize bid' })).toBeNull()
  cleanup()
  workflowRequest.mockResolvedValueOnce({ approved_bom: null, finalizations: [] })
  render(<BidFinalizationPanel projectId={7} />)
  expect(await screen.findByText('No approved BOM yet. Approve a Designer proposal first.')).toBeTruthy()
  expect(screen.queryByLabelText('Floor area (m²)')).toBeNull()
})

// A newer approved BOM leaves the old bid in the history but no longer current.
it('marks only the bid of the current approved BOM as current, and reloads with the page', async () => {
  workflowRequest.mockResolvedValueOnce({ approved_bom: BOM, finalizations: [FINAL], current_finalization_id: 1 })
    .mockResolvedValueOnce({ approved_bom: { ...BOM, publication_id: 10 }, finalizations: [FINAL], current_finalization_id: null })
  const { rerender } = render(<BidFinalizationPanel projectId={7} refreshKey={0} />)
  expect(await screen.findByText('Current')).toBeTruthy()
  expect(screen.queryByRole('note')).toBeNull()
  rerender(<BidFinalizationPanel projectId={7} refreshKey={1} />)
  expect((await screen.findByRole('note')).textContent).toMatch(/no longer applies. Finalize the bid again/)
  expect(screen.queryByText('Current')).toBeNull()
  expect(screen.getByText(money(41507.16))).toBeTruthy()
})
