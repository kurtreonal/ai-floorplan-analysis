// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applicationDefaults } from '../../api/applicationDefaults.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { adminMaterialCatalog } from '../../api/materialPrices.js'
import { AdminWiringPairs } from './AdminWiringPairs.jsx'
import { allowedConduits, pairErrors, pairForm, pairFromForm, pairProducts } from './wirePairs.js'

vi.mock('../../api/applicationDefaults.js', () => ({ applicationDefaults: vi.fn() }))
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../../api/materialPrices.js', () => ({ adminMaterialCatalog: vi.fn() }))

const item = (id, name, category, unit, more) => ({ id, name, code: `C-${id}`, category, unit, is_active: true, ...more })
const materials = [
  item(1, 'Copper wire 3.5 mm2', 'WIRES', 'roll'), item(2, 'Copper wire 5.5 mm2', 'WIRES', 'meter'), item(3, 'Cable tie', 'WIRES', 'roll'), item(4, 'Old wire', 'WIRES', 'roll', { is_active: false }),
  item(10, 'EMT pipe 1-1/2"', 'CONDUIT', 'length'), item(11, 'EMT pipe 1"', 'CONDUIT', 'length'), item(12, 'EMT pipe 1/2"', 'CONDUIT', 'length'), item(13, 'PVC pipe 1/2"', 'CONDUIT', 'meter'), item(14, 'Conduit strap', 'CONDUIT', 'piece'),
]
const pair = (wire, more) => ({ wire_material_id: wire, conduit_material_id: 10, specification: 'Checked on site', wire_meters_per_unit: 150, conduit_meters_per_unit: 3, conductor_count: null, assumed: true, under_floor_conduit_material_id: 13, under_floor_meters_per_unit: null, conduit_options: [10, 11, 13], conduit_fill: [], ...more })
const record = (pairs, more) => ({ revision: 7, writable: true, settings: { labor: 1, wire_conduit_pairs: pairs }, ...more })

const button = name => screen.queryByRole('button', { name })
const click = async element => { await act(async () => { fireEvent.click(element) }) }
const type = (label, value) => fireEvent.change(within(screen.getByRole('dialog')).getByLabelText(label), { target: { value } })
const choose = (label, words, name) => {
  type(label, words)
  fireEvent.click(screen.getByRole('option', { name }))
}
async function show(pairs, more) {
  applicationDefaults.mockResolvedValueOnce(record(pairs, more))
  render(<AdminWiringPairs/>)
  await screen.findByText(/Each wire has a standard conduit/)
}

beforeEach(() => { adminMaterialCatalog.mockResolvedValue(materials) })
afterEach(() => { cleanup(); vi.resetAllMocks() })

describe('the list', () => {
  it('shows what goes with each wire', async () => {
    await show([pair(1), pair(2, { assumed: false, conductor_count: 3, under_floor_conduit_material_id: null })])
    const rows = screen.getAllByRole('row').slice(1).map(row => row.textContent)
    expect(rows[0]).toMatch(/Copper wire 3\.5 mm2.*EMT pipe 1-1\/2".*Under the floor: PVC pipe 1\/2".*3 of 4.*As planned.*Planning guess/)
    expect(rows[1]).toMatch(/Copper wire 5\.5 mm2.*3 of 4.*3.*Checked by VED/)
    expect(rows[1]).not.toMatch(/Under the floor/)
    expect(button('Add a pair')).toBeNull() // Every wire has its conduit, so there is nothing to add.
  })

  it('finds a pair by wire, conduit or code', async () => {
    await show([pair(1), pair(2, { conduit_material_id: 13 })])
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'pvc 1/2' } })
    expect(screen.getByText('1 of 2 pairs')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'c-1' } })
    expect(screen.getByRole('row', { name: /Copper wire 3\.5/ })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'nothing' } })
    fireEvent.click(button('Show all pairs'))
    expect(screen.getAllByRole('row')).toHaveLength(3)
  })

  it('shows a long list in parts', async () => {
    const many = Array.from({ length: 20 }, (_, index) => item(100 + index, `Copper wire no. ${index}`, 'WIRES', 'meter'))
    adminMaterialCatalog.mockResolvedValue([...materials, ...many])
    await show(many.map(wire => pair(wire.id)))
    expect(screen.getAllByRole('row')).toHaveLength(16)
    fireEvent.click(button('Show 5 more'))
    expect(screen.getAllByRole('row')).toHaveLength(21)
  })

  it('offers to load again after a problem', async () => {
    applicationDefaults.mockRejectedValueOnce(new Error('down'))
    render(<AdminWiringPairs/>)
    await screen.findByText('This page did not load')
    applicationDefaults.mockResolvedValueOnce(record([pair(1)]))
    await click(button('Try again'))
    expect(screen.getByRole('row', { name: /Copper wire 3\.5/ })).toBeTruthy()
  })

  it('names a pair whose product left the catalog', async () => {
    await show([pair(1, { conduit_options: [10, 99] })])
    expect(screen.getByText(/1 pair uses a product that left the catalog.*Copper wire 3\.5 mm2/)).toBeTruthy()
  })

  it('changes nothing when the settings can’t be saved', async () => {
    await show([pair(1)], { writable: false })
    expect(button(/^Edit /).disabled && button(/^Remove /).disabled && button('Add a pair').disabled && button('Add suggested pairs').disabled).toBe(true)
  })
})

describe('changing a pair', () => {
  it('saves the change with everything else as it was', async () => {
    await show([pair(1), pair(2)])
    await click(button('Edit Copper wire 3.5 mm2'))
    type('Meters in one roll (optional)', '1,500')
    choose('Standard conduit', 'emt 1/2', /EMT pipe 1\/2"/)
    type('Meters in one length (optional)', '3')
    type('Number of wires (optional)', '3')
    fireEvent.click(screen.getByRole('checkbox', { name: /planning guess/ }))
    applicationDefaults.mockImplementationOnce(async sent => ({ ...record(sent.wire_conduit_pairs), revision: 8 }))
    await click(button('Save pair'))
    expect(applicationDefaults).toHaveBeenLastCalledWith({ labor: 1, expected_revision: 7, wire_conduit_pairs: [pair(2), pair(1, { wire_meters_per_unit: 1500, conduit_material_id: 12, conductor_count: 3, assumed: false, conduit_options: [12, 13, 10, 11] })] })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Saved the conduits for Copper wire 3.5 mm2.')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(button('Edit Copper wire 3.5 mm2')))
  })

  it('adds a pair, only for a wire without one', async () => {
    await show([pair(1)])
    await click(button('Add a pair'))
    fireEvent.click(screen.getByLabelText('Wire or cable'))
    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['Copper wire 5.5 mm2C-2, Sold per meter'])
    fireEvent.click(screen.getByRole('option'))
    expect(screen.queryByLabelText(/Meters in one roll/)).toBeNull() // Sold per meter.
    choose('Standard conduit', 'pvc', /PVC pipe/)
    expect(screen.getByText('1 of 4 allowed')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search the conduits'), { target: { value: 'emt' } })
    fireEvent.click(button('Allow these 3'))
    expect(screen.getByText('4 of 4 allowed')).toBeTruthy()
    type('Based on', ' Local practice ')
    applicationDefaults.mockImplementationOnce(async sent => ({ ...record(sent.wire_conduit_pairs), revision: 8 }))
    await click(button('Save pair'))
    expect(applicationDefaults.mock.lastCall[0].wire_conduit_pairs[1]).toEqual({ wire_material_id: 2, conduit_material_id: 13, specification: 'Local practice', wire_meters_per_unit: null, conduit_meters_per_unit: null, conductor_count: null, assumed: true, under_floor_conduit_material_id: null, under_floor_meters_per_unit: null, conduit_options: [13, 12, 11, 10], conduit_fill: [] })
  })

  it('says what is missing and goes there', async () => {
    await show([])
    await click(button('Add a pair'))
    await click(button('Save pair'))
    expect(applicationDefaults).toHaveBeenCalledTimes(1)
    for (const text of ['Choose a wire.', 'Choose a conduit.', 'Say what this pair is based on.', 'Correct the marked fields to save.']) expect(screen.getByText(text)).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Wire or cable'))
  })

  it('keeps the entries when someone else saved first', async () => {
    await show([pair(1)])
    await click(button('Edit Copper wire 3.5 mm2'))
    type('Based on', 'My note')
    applicationDefaults.mockRejectedValueOnce(Object.assign(new Error('Defaults changed.'), { status: 409 })).mockResolvedValueOnce({ ...record([pair(1), pair(2)]), revision: 9 })
    await click(button('Save pair'))
    expect(screen.getByText(/Someone changed the shared settings meanwhile/)).toBeTruthy()
    expect(screen.getByLabelText('Based on').value).toBe('My note')
    applicationDefaults.mockImplementationOnce(async sent => ({ ...record(sent.wire_conduit_pairs), revision: 10 }))
    await click(button('Save pair'))
    expect(applicationDefaults.mock.lastCall[0]).toMatchObject({ expected_revision: 9, wire_conduit_pairs: [pair(2), pair(1, { specification: 'My note', conduit_options: [10, 13, 11] })] })
  })

  it('keeps how many wires fit in each size of conduit', async () => {
    await show([pair(1, { conduit_fill: [{ nominal_inches: 1, max_wires: 6 }] }), pair(2)])
    expect(screen.getByRole('row', { name: /Copper wire 3\.5/ }).textContent).toContain('Shared by homeruns: 6 wires in 1"')
    await click(button('Edit Copper wire 3.5 mm2'))
    const sizes = within(screen.getByRole('group', { name: 'The most wires in each size' }))
    expect(sizes.getAllByRole('textbox').map(field => [document.querySelector(`label[for="${field.id}"]`).textContent, field.value])).toEqual([['1/2"', ''], ['1"', '6'], ['1-1/2"', '']])
    type('1/2"', '7')
    await click(button('Save pair'))
    expect(screen.getByText('A bigger conduit cannot hold fewer wires than a smaller one.')).toBeTruthy()
    expect(document.activeElement).toBe(sizes.getByLabelText('1"'))
    type('1/2"', '3')
    applicationDefaults.mockImplementationOnce(async sent => ({ ...record(sent.wire_conduit_pairs), revision: 8 }))
    await click(button('Save pair'))
    expect(applicationDefaults.mock.lastCall[0].wire_conduit_pairs[1].conduit_fill).toEqual([{ nominal_inches: .5, max_wires: 3 }, { nominal_inches: 1, max_wires: 6 }])
  })

  it('says that the counts are estimates while the pair is a planning guess', async () => {
    await show([pair(1, { assumed: true, conduit_fill: [{ nominal_inches: 1, max_wires: 6 }] })])
    await click(button('Edit Copper wire 3.5 mm2'))
    expect(screen.getByText('These counts are estimates.')).toBeTruthy()
    await click(screen.getByRole('checkbox', { name: /This is a planning guess/ }))
    expect(screen.queryByText('These counts are estimates.')).toBeNull()
  })

  it('asks before it drops changes', async () => {
    await show([pair(1)])
    await click(button('Edit Copper wire 3.5 mm2'))
    await click(button('Cancel'))
    expect(screen.queryByRole('dialog')).toBeNull()
    await click(button('Edit Copper wire 3.5 mm2'))
    type('Based on', 'My note')
    await click(button('Cancel'))
    await click(within(screen.getByRole('alertdialog', { name: 'Leave without saving?' })).getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByLabelText('Based on').value).toBe('My note')
  })

  it('removes a pair only after asking', async () => {
    await show([pair(1), pair(2)])
    await click(button('Remove Copper wire 3.5 mm2'))
    expect(applicationDefaults).toHaveBeenCalledTimes(1)
    applicationDefaults.mockResolvedValueOnce({ ...record([pair(2)]), revision: 8 })
    await click(button('Remove the pair'))
    expect(applicationDefaults.mock.lastCall[0].wire_conduit_pairs).toEqual([pair(2)])
    expect(screen.getByText('Removed the conduits for Copper wire 3.5 mm2.')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Search')))
  })

  it('adds the suggestions for wires without a pair', async () => {
    await show([pair(1)])
    workflowRequest.mockResolvedValueOnce([pair(1, { specification: 'Other' }), pair(2)])
    applicationDefaults.mockImplementationOnce(async sent => ({ ...record(sent.wire_conduit_pairs), revision: 8 }))
    await click(button('Add suggested pairs'))
    expect(applicationDefaults.mock.lastCall[0].wire_conduit_pairs).toEqual([pair(1), pair(2)])
    expect(screen.getByText(/1 suggested pair was added/)).toBeTruthy()
  })
})

describe('the choice from a long list', () => {
  it('works from the keyboard', async () => {
    await show([])
    await click(button('Add a pair'))
    const field = screen.getByLabelText('Standard conduit'), press = key => fireEvent.keyDown(field, { key })
    press('ArrowDown')
    expect(field.getAttribute('aria-expanded')).toBe('true')
    press('ArrowDown')
    expect(document.getElementById(field.getAttribute('aria-activedescendant')).textContent).toMatch(/EMT pipe 1"/)
    press('Enter')
    expect(field.value).toBe('EMT pipe 1"')
    press('ArrowDown'); press('ArrowUp'); press('ArrowUp')
    expect(document.getElementById(field.getAttribute('aria-activedescendant')).textContent).toMatch(/PVC pipe/)
    press('Escape')
    expect([field.value, field.getAttribute('aria-expanded'), Boolean(screen.queryByRole('dialog'))]).toEqual(['EMT pipe 1"', 'false', true])
  })

  it('says so when nothing matches', async () => {
    await show([])
    await click(button('Add a pair'))
    type('Standard conduit', 'copper')
    expect(screen.getByText(/Nothing matches “copper”/)).toBeTruthy()
  })
})

describe('the rules', () => {
  it('offers active wires and conduits, sizes in order', () => {
    const { wires, conduits } = pairProducts(materials)
    expect(wires.map(wire => wire.id)).toEqual([1, 2])
    expect(conduits.map(conduit => conduit.label)).toEqual(['EMT pipe 1/2"', 'EMT pipe 1"', 'EMT pipe 1-1/2"', 'PVC pipe 1/2"'])
  })

  it('keeps a pair as it was when nothing is changed', () => {
    expect(pairFromForm(pairForm(pair(1)))).toEqual({ ...pair(1), conduit_options: [10, 13, 11] })
    expect(allowedConduits(pair(1, { conduit_options: undefined }))).toEqual([10, 13])
  })

  it('checks the numbers like the server does', () => {
    const wrong = change => Object.keys(pairErrors({ ...pairForm(pair(1)), ...change }))
    expect(wrong({})).toEqual([])
    expect(wrong({ wireLength: '0', conduitLength: 'three', count: '1.5' })).toEqual(['wireLength', 'conduitLength', 'count'])
    expect(wrong({ floorConduit: '', floorLength: '-1' })).toEqual(['floorConduit', 'floorLength'])
    expect(wrong({ floor: 'same', floorConduit: '', floorLength: '-1', count: '1000', wireLength: '100000' })).toEqual([])
    expect(wrong({ count: '1001', wireLength: '100001', basis: ' ' })).toEqual(['wireLength', 'count', 'basis'])
  })
})
