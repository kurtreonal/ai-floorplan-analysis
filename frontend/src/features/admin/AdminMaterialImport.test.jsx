/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { importMaterialPrices } from '../../api/materialPrices.js'
import { AdminMaterialImport } from './AdminMaterialImport.jsx'

vi.mock('../../api/materialPrices.js', () => ({ importMaterialPrices: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const row = (id, name, more) => ({ row_id: id, name, code: `C-${id}`, unit: 'piece', unit_price: '100', current_price: null, version: 0, eligible: true, ...more })
const preview = { file_sha256: 'a'.repeat(64), issues: [{ row_id: 'Wire:4', reason: 'TBA' }], rows: [
  row('Wire:3', 'Cable'), row('Wire:6', 'Clamp', { current_price: '80', current_currency: 'PHP', version: 2 }),
  row('Wire:5', 'Different identity', { current_price: '4', current_currency: 'PHP', version: 2, eligible: false, reason: 'Unit differs' }),
] }
const button = name => screen.getByRole('button', { name })
function open() { const onSaved = vi.fn(); render(<AdminMaterialImport onSaved={onSaved} onClose={() => {}}/>); return onSaved }
const choose = file => fireEvent.change(screen.getByLabelText('Excel file with prices'), { target: { files: [file] } })
async function check() { choose(new File(['fixture'], 'prices.xlsx')); fireEvent.click(button('Check the file')); await screen.findByText('Cable') }

it('shows every price first, then saves only the ticked ones with their versions', async () => {
  importMaterialPrices.mockResolvedValueOnce(preview).mockResolvedValueOnce({ created: 1, updated: 0, unchanged: 0 })
  const onSaved = open()
  await check()
  expect(importMaterialPrices.mock.calls[0][1]).toBeNull() // Reading the file saves nothing.
  expect(screen.getByText(/2 prices can be saved: 1 new and 1 changed/)).toBeTruthy()
  expect(screen.queryByLabelText('Use the price of Different identity')).toBeNull()
  expect(screen.getByText('2 lines are skipped')).toBeTruthy()
  expect(screen.getByText('Different identity: Unit differs')).toBeTruthy()
  fireEvent.click(screen.getByLabelText('Use the price of Clamp'))
  fireEvent.click(button('Save 1 price'))
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ created: 1, updated: 0, unchanged: 0 }))
  expect(importMaterialPrices.mock.calls[1][1]).toEqual({ file_sha256: 'a'.repeat(64), currency: 'PHP', expected_versions: { 'Wire:3': 0 }, confirmed: true })
})

it('reads the file again after a save that failed', async () => {
  importMaterialPrices.mockResolvedValueOnce(preview).mockRejectedValueOnce(new Error('Unavailable.'))
  const onSaved = open()
  await check()
  fireEvent.click(button('Save 2 prices'))
  expect(await screen.findByText('Unavailable. Check the file again before you save.')).toBeTruthy()
  expect(screen.queryByText('Cable')).toBeNull()
  expect(button('Check the file')).toBeTruthy()
  expect(onSaved).not.toHaveBeenCalled()
})

it('takes only an .xlsx file, and saves nothing when no price is ticked', async () => {
  importMaterialPrices.mockResolvedValueOnce(preview)
  open()
  choose(new File(['x'], 'prices.csv'))
  expect(screen.getByText('prices.csv: Choose an .xlsx file.')).toBeTruthy()
  await check()
  fireEvent.click(screen.getByLabelText('Use every price')) // Every price starts ticked.
  fireEvent.click(button('Save 0 prices'))
  expect(await screen.findByText('Choose at least one price.')).toBeTruthy()
  expect(importMaterialPrices).toHaveBeenCalledTimes(1)
})
