/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { adminMaterialCatalog, saveAdminMaterialPrice } from '../../api/materialPrices.js'
import { AdminMaterialCatalog } from './AdminMaterialCatalog.jsx'

vi.mock('../../api/materialPrices.js', () => ({ adminMaterialCatalog: vi.fn(), saveAdminMaterialPrice: vi.fn(), addAdminMaterial: vi.fn(), importMaterialPrices: vi.fn() }))
const item = (id, name, unit_price, more) => ({ id, name, code: `C-${id}`, category: 'WIRES', unit: 'meter', unit_price, currency: unit_price && 'PHP', version: 1, is_active: true, is_assembly: false, ...more })
const rows = [item(1, 'Copper wire', '45.50'), item(2, 'Cable tie', null, { category: 'SUPPLIES', unit: 'piece' }), item(3, 'Old wire', null, { is_active: false }), item(4, 'Wall outlet, complete', '180', { is_assembly: true })]
beforeEach(() => adminMaterialCatalog.mockResolvedValue(rows))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const button = name => screen.getByRole('button', { name })
const names = () => screen.queryAllByRole('rowheader').map(cell => cell.firstChild.textContent)

it('shows what each material costs and which ones have no price', async () => {
  render(<AdminMaterialCatalog/>)
  expect(await screen.findByText('1 material has no price.')).toBeTruthy() // One that is not in use does not count.
  expect(names()).toHaveLength(4)
  expect(screen.getByRole('link', { name: 'Edit the parts of Wall outlet, complete' }).getAttribute('href')).toBe('#/app/admin/assemblies')
  fireEvent.click(button('Show it'))
  expect(names()).toEqual(['Cable tie'])
  fireEvent.click(button('Show all materials'))
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'WIRES' } })
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'c-1' } })
  expect(names()).toEqual(['Copper wire'])
  expect(screen.getByText('1 of 4 materials')).toBeTruthy()
})

it('saves a new price as a new version, with the material it belongs to', async () => {
  saveAdminMaterialPrice.mockResolvedValue({})
  render(<AdminMaterialCatalog/>)
  fireEvent.click(await screen.findByRole('button', { name: 'Change the price of Copper wire' }))
  const panel = within(await screen.findByRole('dialog')), field = panel.getByLabelText('Price for one meter')
  expect(field.value).toBe('45.5')
  fireEvent.change(field, { target: { value: 'much' } }); fireEvent.click(panel.getByRole('button', { name: 'Save price' }))
  await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'))
  expect(saveAdminMaterialPrice).not.toHaveBeenCalled()
  fireEvent.change(field, { target: { value: '1,250.75' } }); fireEvent.click(panel.getByRole('button', { name: 'Save price' }))
  expect(await screen.findByText('Saved the price of Copper wire. Estimates you already saved keep their old price.')).toBeTruthy()
  expect(saveAdminMaterialPrice).toHaveBeenCalledWith(rows[0], { unit_price: '1250.75', currency: 'PHP' })
})

it('shows the newer price when someone else changed it first, and does not replace it by itself', async () => {
  saveAdminMaterialPrice.mockRejectedValue(Object.assign(new Error('Newer.'), { status: 409 }))
  render(<AdminMaterialCatalog/>)
  fireEvent.click(await screen.findByRole('button', { name: 'Change the price of Copper wire' }))
  const panel = within(await screen.findByRole('dialog'))
  adminMaterialCatalog.mockResolvedValue([{ ...rows[0], unit_price: '60', version: 2 }, ...rows.slice(1)])
  fireEvent.change(panel.getByLabelText('Price for one meter'), { target: { value: '50' } }); fireEvent.click(panel.getByRole('button', { name: 'Save price' }))
  expect(await panel.findByText(/Someone else changed this price/)).toBeTruthy()
  expect(panel.getByText(/60\.00/)).toBeTruthy()
  expect(panel.getByLabelText('Price for one meter').value).toBe('50')
  expect(saveAdminMaterialPrice).toHaveBeenCalledTimes(1)
})
