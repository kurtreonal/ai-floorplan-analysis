/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ManualBOMSettings } from './ManualBOMSettings.jsx'
afterEach(cleanup)

const options = {
  wire_materials: [{ id: 1, name: 'THHN 3.5 mm²', brand: 'Alpha', unit: 'roll', unit_price: 5000, currency: 'PHP', meters_per_unit: 150 }, { id: 2, name: 'NM cable 2C', brand: 'Beta', unit: 'meter', unit_price: 60, currency: 'PHP' }],
  conduit_materials: [{ id: 11, name: 'PVC pipe 1/2 in', brand: 'Alpha', unit: 'length', unit_price: 90, currency: 'PHP', meters_per_unit: 3, nominal_inches: .5 }, { id: 12, name: 'EMT pipe 1-1/2 in', brand: 'Alpha', unit: 'length', currency: 'PHP', nominal_inches: 1.5 }, { id: 13, name: 'Steel pipe 1/2 in', unit: 'length', nominal_inches: .5 }],
  wire_conduit_pairs: [{ wire_material_id: 1, conduit_material_id: 11, conduit_options: [12] }, { wire_material_id: 2, conduit_material_id: 11 }],
  device_groups: [{ class_id: 7, name: 'Duplex outlet', quantity: 4, materials: [{ id: 21, name: 'Outlet set', unit: 'piece', unit_price: 150 }] }], items: [], default_conductor_count: 2,
}
function form(values = {}, more) { const onChange = vi.fn(); render(<ManualBOMSettings options={options} values={values} onChange={onChange} {...more}/>); return { onChange, save() { fireEvent.click(screen.getByRole('button', { name: 'Save these choices' })); return onChange.mock.calls.at(-1)[0] } } }
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const choose = (label, words, option) => { type(label, words); fireEvent.click(screen.getByRole('option', { name: option })) }

it('saves the chosen wire and leaves prices to the catalog unless someone types one', () => {
  const { save } = form()
  choose('Wire or cable', 'thhn', /THHN/)
  expect(screen.getByLabelText('Price of the wire per roll, ₱').value).toBe('5000')
  expect(save()).toMatchObject({ wire: '1', conduit: '', purchasePricing: {}, wireMetersPerUnit: 150, deviceMaterials: {} })
  type('Price of the wire per roll, ₱', '4800')
  expect(save().purchasePricing).toEqual({ wire: { material_id: 1, price: 4800, meters_per_unit: 150 } })
})
it('starts again with prices and conduit when another wire is chosen', () => {
  const { save } = form({ wire: 1, conduit: '12', purchasePricing: { wire: { price: 4800, meters_per_unit: 150 } } })
  choose('Wire or cable', 'cable', /NM cable/)
  expect(screen.getByLabelText('Price of the wire per m, ₱').value).toBe('60')
  expect(screen.queryByLabelText('Single wires side by side')).toBeNull() // A cable has its wires inside.
  expect(save()).toMatchObject({ wire: '2', conduit: '', purchasePricing: {} })
})
it('offers only the conduits VED allows for the wire, and finds them by size', () => {
  const { save } = form({ wire: 1 }), found = () => screen.queryAllByRole('option').map(option => option.textContent)
  type('Conduit', '1/2')
  expect(found()).toEqual([expect.stringMatching(/PVC pipe 1\/2/)]) // Not 1-1/2, and not the steel pipe.
  type('Conduit', '1-1/2 emt')
  expect(found()).toEqual([expect.stringMatching(/EMT tubing 1-1\/2/)])
  fireEvent.click(screen.getByRole('option'))
  type('Meters in one length', '3.05')
  expect(save()).toMatchObject({ conduit: '12', purchasePricing: { conduit: { material_id: 12, meters_per_unit: 3.05 } } })
})
it('sends the number of wires and the estimate only when someone set them', () => {
  const { save } = form({ wire: 1 })
  for (const key of ['assumeConnections', 'conductorCount']) expect(save()).not.toHaveProperty(key)
  type('Single wires side by side', '3')
  fireEvent.click(screen.getByRole('checkbox'))
  expect(save()).toMatchObject({ conductorCount: 3, assumeConnections: true })
})
it('does not save single wires without their number', () => {
  const { onChange } = form({ wire: 1 }, { options: { ...options, default_conductor_count: null } })
  fireEvent.click(screen.getByRole('button', { name: 'Save these choices' }))
  expect(onChange).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Single wires side by side').validity.valueMissing).toBe(true)
})
it('keeps one product for all devices of a type', () => {
  const { save } = form()
  choose('Duplex outlet, 4 devices', 'outlet', /Outlet set/)
  expect(save().deviceMaterials).toEqual({ 7: 21 })
})
it('opens at the field a missing price leads to', () => {
  form({ wire: 1 }, { focusField: 'conductor-count' })
  expect(document.activeElement).toBe(screen.getByLabelText('Single wires side by side'))
})
