// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { adminAssemblies, adminMaterialCatalog } from '../../api/materialPrices.js'
import { AdminAssemblies } from './AdminAssemblies.jsx'

vi.mock('../../api/materialPrices.js', () => ({ adminAssemblies: vi.fn(), adminMaterialCatalog: vi.fn() }))
beforeEach(() => adminMaterialCatalog.mockResolvedValue([
  { id: 1, name: 'Switch mechanism', code: 'SW-1', unit: 'piece', unit_price: '95', currency: 'PHP', is_active: true },
  { id: 2, name: 'Metal box', code: 'BOX-1', unit: 'piece', unit_price: null, currency: null, is_active: true },
]))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const button = name => screen.getByRole('button', { name })
const pick = (label, words, option) => { fireEvent.change(screen.getByLabelText(label), { target: { value: words } }); fireEvent.click(screen.getByRole('option', { name: option })) }
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const saves = () => adminAssemblies.mock.calls.map(([data]) => data).filter(Boolean)

it('saves a whole device as its parts and quantities, never with a price or total of its own', async () => {
  adminAssemblies.mockResolvedValue({ writable: true, assemblies: [] })
  render(<AdminAssemblies/>)
  fireEvent.click(await screen.findByRole('button', { name: 'Add an assembly' }))
  pick('Kind of device', '1-gang switch', /1-gang switch/i)
  type('Name', 'One gang switch, white'); type('Code', 'ASSEMBLY-SWITCH'); type('Brand', 'Test brand')
  // A part without a price can't be chosen: the assembly would have no cost.
  fireEvent.change(screen.getByLabelText('Part 1'), { target: { value: 'metal box' } })
  expect(screen.queryByRole('option', { name: /Metal box/ })).toBeNull()
  pick('Part 1', 'switch mechanism', /Switch mechanism/)
  type('Quantity of part 1', '2')
  fireEvent.click(button('Save assembly'))
  await waitFor(() => expect(saves()).toHaveLength(1))
  expect(saves()[0]).toMatchObject({ name: 'One gang switch, white', code: 'ASSEMBLY-SWITCH', brand: 'Test brand', device_type: 'switch_1gang', components: [{ material_id: 1, quantity: '2' }] })
  for (const key of ['unit_price', 'shipping', 'total']) expect(saves()[0]).not.toHaveProperty(key)
  expect(await screen.findByText('Saved One gang switch, white. Estimates you already saved do not change.')).toBeTruthy()
})

it('marks what is missing instead of saving half a device', async () => {
  adminAssemblies.mockResolvedValue({ writable: true, assemblies: [] })
  render(<AdminAssemblies/>)
  fireEvent.click(await screen.findByRole('button', { name: 'Add an assembly' }))
  fireEvent.click(button('Save assembly'))
  expect(await screen.findByText('Correct the marked fields to save.')).toBeTruthy()
  expect(within(screen.getByRole('dialog')).getByLabelText('Part 1').getAttribute('aria-invalid')).toBe('true')
  expect(saves()).toEqual([])
})

it('says why nothing can be added when the database is not set up for it', async () => {
  adminAssemblies.mockResolvedValue({ writable: false, assemblies: [] })
  render(<AdminAssemblies/>)
  expect(await screen.findByText(/Assemblies can’t be changed now/)).toBeTruthy()
  expect(button('Add an assembly').disabled).toBe(true)
})
