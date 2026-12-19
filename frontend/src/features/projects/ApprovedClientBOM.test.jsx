/* @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ApprovedClientBOM } from './ApprovedClientBOM.jsx'

vi.mock('../estimation/PDFExportButton.jsx', () => ({ PDFExportButton: () => null }))
afterEach(cleanup)

// Panel audit A-14: publications captured before the fix stored "9.6000"; show it as a length.
it('shows captured metres to at most two decimals and counts as whole numbers', () => {
  const estimate = { kind: 'approved_bom', currency: 'PHP', total: '500.00', totals: { PHP: '500.00' }, incomplete: true, items: [
    { category: 'Power layout', name: 'Duplex outlet', quantity: '2', unit: 'piece', unit_price: '250.00', currency: 'PHP', cost: '500.00' },
    { category: 'Power layout', name: 'Wire/cable — product not chosen', quantity: '9.6000', unit: 'meter', unit_price: null, currency: null, cost: null }] }
  render(<ApprovedClientBOM estimate={estimate} project={{ id: 1, name: 'Synthetic project' }} projectId={1} />)
  const rows = screen.getAllByRole('row').map(row => row.textContent)
  expect(rows.some(text => text.includes('Duplex outlet') && text.includes('2 pcs'))).toBe(true)
  expect(rows.some(text => text.includes('product not chosen') && text.includes('9.6 mtrs') && !text.includes('9.6000'))).toBe(true)
})
