/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MaterialsList } from './MaterialsList.jsx'
afterEach(cleanup)

const part = more => ({ material_name: 'Outlet set', quantity: 2, unit: 'piece', unit_price: 100, currency: 'PHP', line_total: 200, ...more })
const planning = { cost_summary: { currencies: { PHP: { total: 1250 } } }, display_groups: [
  { key: 'd', kind: 'device', name: 'Duplex outlet', members: [{ id: 's1' }, { id: 's2' }], components: [part()] },
  { key: 'w', kind: 'path', name: 'Wiring paths — Ceiling', members: [{ id: 'c1' }], components: [part({ material_kind: 'wire', material_name: 'THHN', quantity: 30, unit: 'meter', unit_price: 35, line_total: 1050 }), part({ material_kind: 'conduit', material_name: 'PVC pipe', quantity: 10, unit: 'meter', unit_price: null, line_total: null, measured_meters: 10 })] }] }
function list(studioBOM = { planning }, more) {
  const editor = { studioBOM, canEdit: true, setSelected: vi.fn(), setLayers: vi.fn(), openProduct: vi.fn(), openMaterialDefaults: vi.fn(), openScale: vi.fn(), ...more }, actions = { onPrices: vi.fn(), onDownload: vi.fn(), onUpload: vi.fn(), onLayoutTypes: vi.fn() }
  render(<MaterialsList editor={editor} {...actions}/>)
  return { ...editor, ...actions }
}

it('waits for the server and says what is missing', () => {
  list(null)
  expect(screen.getByText('Working out the material list…')).toBeTruthy()
  cleanup(); list({})
  expect(screen.getByRole('status').textContent).toMatch(/Set the scale of the plan first/)
  cleanup(); list({ planning: { display_groups: [] } })
  expect(screen.getByText(/Nothing to count yet/)).toBeTruthy()
})
it('shows the amounts the server worked out, and the total', () => {
  list()
  expect(screen.getByText('Total materials').nextElementSibling.textContent).toMatch(/1,250\.00/)
  expect(screen.getByText(/The wiring route is 10 m long/)).toBeTruthy()
  expect(screen.getByText(/^30 mtrs, in the ceiling × /)).toBeTruthy()
  expect(screen.getByText(/estimates for planning/)).toBeTruthy()
})
it('shows a line on the plan, and leads to the price that is missing', () => {
  const editor = list()
  fireEvent.click(screen.getAllByTitle('Show on the plan')[0])
  expect(editor.setSelected).toHaveBeenCalledWith({ kind: 'symbol', id: 's2', items: [{ kind: 'symbol', id: 's1' }, { kind: 'symbol', id: 's2' }] })
  fireEvent.click(screen.getByRole('button', { name: 'Choose its price' }))
  expect(editor.openProduct).toHaveBeenCalledWith({ kind: 'wiring', id: 'c1' })
})
it('never calls a list with open lines the total', () => {
  const editor = list({ planning: { ...planning, cost_summary: { ...planning.cost_summary, incomplete: true }, excluded_device_groups: 2, display_groups: [{ key: 'w', kind: 'wiring', name: 'Wiring', members: [{ id: 'c1' }], components: [part({ material_kind: 'wire', unit: 'source pixel' })] }] } })
  expect(screen.getByText('Total so far')).toBeTruthy()
  expect(screen.queryByText('Total materials')).toBeNull()
  expect(screen.getByText('No length without a scale')).toBeTruthy()
  expect(screen.getByText(/2 types of device are/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Set the scale' }))
  expect(editor.openScale).toHaveBeenCalledWith('scale')
})
