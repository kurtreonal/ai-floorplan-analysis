/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { saveMaterialSelection } from '../../api/materialSelection.js'
import { WorkspaceProductEditor } from './WorkspaceProductEditor.jsx'
vi.mock('../../api/materialSelection.js', async () => ({ ...(await vi.importActual('../../api/materialSelection.js')), saveMaterialSelection: vi.fn() }))
beforeEach(() => saveMaterialSelection.mockReset().mockResolvedValue({ version_number: 6 }))
afterEach(cleanup)

const run = 'a'.repeat(32), planning = {
  material_selection_revision: 5, material_selection: { itemMaterials: { 'wire:other': { kind: 'wire', candidate_run_id: run, material_id: 2 } } },
  wire_materials: [{ id: 1, name: 'THHN 3.5 mm²', unit: 'meter', unit_price: 35 }, { id: 2, name: 'NM cable 2C', unit: 'meter', unit_price: 60 }], conduit_materials: [{ id: 11, name: 'PVC pipe', unit: 'meter', unit_price: 30 }], wire_conduit_pairs: [{ wire_material_id: 1, conduit_material_id: 11 }],
  items: [{ material_kind: 'wire', path_ids: ['c1', 'c2'] }, { kind: 'device', symbol_ids: ['s1'], material_id: 21 }],
  device_groups: [{ class_id: 7, name: 'Outlet', materials: [{ id: 21, name: 'Outlet set', unit: 'piece', unit_price: 150 }, { id: 22, name: 'Outlet, no price', unit: 'piece' }] }, { class_id: 8, name: 'Switch', materials: [{ id: 31, name: 'Switch set', unit: 'piece', unit_price: 90 }] }],
}
function editor(props) { const calls = { onSaved: vi.fn(), onClose: vi.fn() }; render(<WorkspaceProductEditor projectId={1} floorPlanId={3} candidateRunId={run} planning={planning} {...calls} {...props}/>); return calls }
const choose = (label, words, option) => { fireEvent.change(screen.getByLabelText(label), { target: { value: words } }); fireEvent.click(screen.getByRole('option', { name: option })) }
const count = value => fireEvent.change(screen.getByLabelText('Single wires side by side'), { target: { value } })
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' })), sent = () => saveMaterialSelection.mock.calls.at(-1)[1]

it('gives joined wires one product and keeps the choices of others, but asks how many single wires there are', async () => {
  const calls = editor({ kind: 'wiring', item: { id: 'c1' } })
  expect(screen.getByText(/The choice counts for all 2/)).toBeTruthy()
  choose('Wire or cable', 'thhn', /THHN/); save()
  expect(saveMaterialSelection).not.toHaveBeenCalled()
  count('3'); save()
  await waitFor(() => expect(calls.onClose).toHaveBeenCalled())
  const choice = { kind: 'wire', candidate_run_id: run, material_id: 1, conduit_id: 11, conductor_count: 3, conductor_count_assumed: false }
  expect(sent()).toMatchObject({ floorPlanId: 3, expectedVersion: 5, settings: { itemMaterials: { ...planning.material_selection.itemMaterials, 'wire:c1': choice, 'wire:c2': choice } } })
})
it('sends the same request again when the first one failed, so nothing is saved twice', async () => {
  saveMaterialSelection.mockRejectedValueOnce(new Error('The server did not answer.'))
  const calls = editor({ kind: 'wiring', item: { id: 'c1' } })
  choose('Wire or cable', 'thhn', /THHN/); count('3'); save()
  expect((await screen.findByRole('alert')).textContent).toBe('The server did not answer.')
  expect(calls.onClose).not.toHaveBeenCalled()
  save()
  await waitFor(() => expect(calls.onSaved).toHaveBeenCalled())
  expect(saveMaterialSelection.mock.calls[0][1].requestId).toBe(sent().requestId)
})
it('goes back to the choice of the whole plan', async () => {
  const own = { ...planning, material_selection: { itemMaterials: { 'wire:c1': { kind: 'wire', candidate_run_id: run, material_id: 1, conduit_id: 11 } } } }
  const calls = editor({ kind: 'wiring', item: { id: 'c1' }, planning: own })
  fireEvent.click(screen.getByRole('button', { name: 'Use the plan’s choice' }))
  await waitFor(() => expect(calls.onSaved).toHaveBeenCalled())
  expect(sent().settings.itemMaterials).toEqual({})
})
it('saves the product of a device at once and says when it has no price', async () => {
  const calls = editor({ kind: 'symbol', item: { id: 's1', class_id: 7, symbol_legend_id: 9 } })
  choose('Brand and product', 'no price', /no price/)
  expect((await screen.findByText(/It has no price yet/)).textContent).toMatch(/Admin adds one/)
  await waitFor(() => expect(calls.onSaved).toHaveBeenCalledWith(expect.objectContaining({ kind: 'device', ids: ['s1'], version: 6 })))
  expect(sent().settings.itemMaterials['device:s1']).toEqual({ kind: 'device', candidate_run_id: run, class_id: 7, material_id: 22 })
})
it('keeps the old product when the new one could not be saved', async () => {
  saveMaterialSelection.mockRejectedValueOnce(new Error('Someone else changed the materials.'))
  editor({ kind: 'symbol', item: { id: 's1', class_id: 7 } })
  choose('Brand and product', 'no price', /no price/)
  expect((await screen.findByRole('alert')).textContent).toBe('Someone else changed the materials.')
  expect(screen.getByLabelText('Brand and product').value).toMatch(/Outlet set/)
})
it('offers nothing when no product fits all chosen devices', () => {
  editor({ kind: 'symbol', item: { id: 's1', class_id: 7 }, targetItems: [{ id: 's1', class_id: 7 }, { id: 's2', class_id: 8 }] })
  expect(screen.getByRole('status').textContent).toMatch(/No product fits all of these devices/)
  expect(screen.getByLabelText('Brand and product').disabled).toBe(true)
})
