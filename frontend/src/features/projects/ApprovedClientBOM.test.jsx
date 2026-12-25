/* @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { ApprovedClientBOM } from './ApprovedClientBOM.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))

vi.mock('../estimation/PDFExportButton.jsx', () => ({ PDFExportButton: () => null }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

// Panel audit A-14: publications captured before the fix stored "9.6000"; show it as a length.
it('shows captured metres to at most two decimals and counts as whole numbers', () => {
  const estimate = { kind: 'approved_bom', currency: 'PHP', total: '500.00', totals: { PHP: '500.00' }, incomplete: true, items: [
    { category: 'Power layout', name: 'Duplex outlet', quantity: '2', unit: 'piece', unit_price: '250.00', currency: 'PHP', cost: '500.00' },
    { category: 'Power layout', name: 'Wire/cable — product not chosen', quantity: '9.6000', unit: 'meter', unit_price: null, currency: null, cost: null }] }
  render(<ApprovedClientBOM estimate={estimate} project={{ id: 1, name: 'Synthetic project' }} projectId={1} />)
  const rows = screen.getAllByRole('row').map(row => row.textContent)
  expect(rows.some(text => text.includes('Duplex outlet') && text.includes('2 pcs'))).toBe(true)
  expect(rows.some(text => text.includes('Product not chosen') && text.includes('9.6 mtrs') && !text.includes('9.6000'))).toBe(true)
})

// T3.4b: the finalized bid's amounts under the BOM, from the reader's bid summary.
it('shows the final bid lines from the bid summary, or nothing without one', async () => {
  const estimate = { kind: 'approved_bom', currency: 'PHP', total: '600.00', totals: { PHP: '600.00' }, incomplete: false, items: [] }
  workflowRequest.mockResolvedValueOnce({ kind: 'finalized', binding: true, currency: 'PHP', material_total: '600.00', extra_charge_amount: '30.00',
    labor_amount: '36265.25', markup_amount: '4611.91', grand_total: '41507.16' })
  render(<ApprovedClientBOM estimate={estimate} project={{ id: 1 }} projectId={1} bidUrl="/client/projects/1/bid-summary" />)
  const table = await screen.findByRole('table', { name: 'Final bid' })
  expect(workflowRequest).toHaveBeenCalledWith('/client/projects/1/bid-summary', expect.objectContaining({ signal: expect.anything() }))
  const money = value => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'PHP' }).format(value)
  expect(within(table).getAllByRole('row').map(row => row.textContent)).toEqual([
    'Final bidAmount', `Extra charges${money(30)}`, `Labor${money(36265.25)}`, `Markup${money(4611.91)}`, `Final bid total${money(41507.16)}`])
  cleanup()
  workflowRequest.mockResolvedValueOnce(null)
  render(<ApprovedClientBOM estimate={estimate} project={{ id: 1 }} projectId={1} bidUrl="/client/projects/1/bid-summary" />)
  await Promise.resolve()
  expect(screen.queryByRole('table', { name: 'Final bid' })).toBeNull()
})
