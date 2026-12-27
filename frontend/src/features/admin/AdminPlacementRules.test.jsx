// @vitest-environment jsdom
// Every number and source in these rules is made up for the tests. None is an electrical-code value.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listAdminLegends } from '../../api/adminLegends.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { AdminPlacementRules } from './AdminPlacementRules.jsx'
import { ruleDevices, ruleErrors, ruleForm, ruleFromForm, ruleWords, roomWords } from './placementRules.js'

vi.mock('../../api/adminLegends.js', () => ({ listAdminLegends: vi.fn() }))
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))

const legend = (id, name, is_active = true) => ({ id, class_id: id, name, is_active })
const legends = [legend(1, 'Duplex outlet [sheet-1:a]'), legend(2, 'Duplex outlet [sheet-2:b]'), legend(3, 'Downlight'), legend(4, 'Old lamp', false), legend(5, 'Raceway conduit concealed in ceiling [pdf-x]')]
const rule = (id, more) => ({ id, description: `Test rule ${id}`, source: 'Made up', status: 'reference', kind: 'per_room', parameters: { symbol_legend_id: 2, rooms: [], count: 2, place: 'walls' }, ...more })
const version = (number, rules, active) => ({ version: number, rules: active ? rules : null, rule_count: rules.length, active, created_at: '2026-12-01T08:00:00', created_by_name: 'Test Admin' })
const overview = (number, rules, earlier = []) => ({ current: number ? version(number, rules, true) : null, versions: number ? [version(number, rules, true), ...earlier].map(item => ({ ...item, rules: null })) : [] })

const button = name => screen.queryByRole('button', { name })
const click = async element => { await act(async () => { fireEvent.click(element) }) }
const panel = () => within(screen.getByRole('dialog'))
const type = (label, value) => fireEvent.change(panel().getByLabelText(label), { target: { value } })
const pick = name => fireEvent.click(panel().getByRole('radio', { name }))
const device = (words, name) => { type('Device', words); fireEvent.click(screen.getByRole('option', { name })) }
const answers = (...list) => { workflowRequest.mockReset(); for (const answer of list) answer instanceof Error ? workflowRequest.mockRejectedValueOnce(answer) : workflowRequest.mockResolvedValueOnce(answer) }
const posted = () => workflowRequest.mock.calls.filter(([, options]) => options?.method === 'POST').map(([path, { body }]) => [path, body])
async function show(...list) { answers(...list); render(<AdminPlacementRules/>); await screen.findByRole('button', { name: 'Add a rule' }) }

beforeEach(() => { listAdminLegends.mockResolvedValue(legends) })
afterEach(() => { cleanup(); vi.resetAllMocks() })

describe('the list', () => {
  it('says so when there are no rules, and brings none of its own', async () => {
    await show(overview(0, []))
    expect(screen.getByText('No rules yet')).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('shows what each rule does, its source and whether VED confirmed it', async () => {
    await show(overview(3, [rule('a'), rule('b', { status: 'confirmed', kind: 'wall_spacing', parameters: { symbol_legend_id: 3, rooms: ['Test room', 'Hall'], meters: 1.25 } })]))
    const rows = screen.getAllByRole('row').slice(1).map(row => row.textContent)
    expect(rows[0]).toMatch(/Test rule a.*2 in each room, along the walls\. Every room\..*Duplex outlet.*Reference.*Made up/)
    expect(rows[1]).toMatch(/at most 1\.25 m apart\. Rooms named “Test room” or “Hall”.*Downlight.*Confirmed by VED/)
    expect(screen.getByText(/Version 3.*by Test Admin.*1 of 2 rules still needs a yes from VED/)).toBeTruthy()
  })

  it('names rules whose device was turned off', async () => {
    await show(overview(1, [rule('a', { parameters: { symbol_legend_id: 4, rooms: [], count: 1, place: 'ceiling' } })]))
    expect(screen.getByText(/1 rule places a device that is turned off, so it suggests nothing/)).toBeTruthy()
  })

  it('opens an earlier version as it was saved', async () => {
    await show(overview(2, [rule('a')], [version(1, [rule('old')], false)]), version(1, [rule('old')], true))
    await click(button('Read version 1'))
    expect(workflowRequest).toHaveBeenLastCalledWith('/admin/placement-rules/1')
    expect(screen.getByText('Test rule old')).toBeTruthy()
    expect(button('Edit: Test rule old')).toBeNull()
    await click(button('Hide version 1'))
    await click(button('Read version 1'))
    expect(workflowRequest).toHaveBeenCalledTimes(2) // It never changes, so it is loaded once.
  })

  it('offers to load again after a problem', async () => {
    answers(new Error('down'), overview(1, [rule('a')]))
    render(<AdminPlacementRules/>)
    await click(await screen.findByRole('button', { name: 'Try again' }))
    expect(screen.getByText('Test rule a')).toBeTruthy()
  })
})

describe('changing rules', () => {
  it('adds a rule as a new version', async () => {
    await show(overview(4, [rule('a')]), {}, overview(5, [rule('a'), rule('b')]))
    await click(button('Add a rule'))
    device('downl', 'Downlight'); pick('One for every so many square meters'); type('Square meters for one device', '6.5'); pick('On the ceiling')
    pick('Only rooms with these names'); type(/Room names/, 'Test room, Hall, Test room'); type(/The rule in one sentence/, ' A test rule '); type(/Source/, 'Made up')
    await click(button('Save rule'))
    const [[path, body]] = posted()
    expect([path, body.expected_version, body.rules[0]]).toEqual(['/admin/placement-rules', 4, rule('a')])
    expect(body.rules[1]).toEqual({ id: expect.stringMatching(/^rule-[0-9a-f-]+$/), description: 'A test rule', source: 'Made up', status: 'reference', kind: 'per_area', parameters: { symbol_legend_id: 3, rooms: ['Test room', 'Hall'], square_meters: 6.5, place: 'ceiling' } })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Saved. Version 5 of the rules is in use now.')).toBeTruthy()
  })

  it('starts without a number, and marks what is missing', async () => {
    await show(overview(0, []))
    await click(button('Add a rule'))
    pick('A number in each room')
    expect([panel().getByLabelText('Devices in each room').value, panel().getByLabelText('Devices in each room').placeholder]).toEqual(['', ''])
    await click(button('Save rule'))
    expect(posted()).toEqual([])
    for (const text of ['Choose a device.', 'Enter a whole number from 1 to 50.', 'Choose where it goes.', 'Write the rule in one sentence.', 'Say where this rule comes from.']) expect(panel().getByText(text)).toBeTruthy()
  })

  it('confirms a rule and keeps the others and its id', async () => {
    await show(overview(1, [rule('a'), rule('b')]), {}, overview(2, []))
    await click(button('Edit: Test rule a'))
    pick('VED confirmed it.')
    await click(button('Save rule'))
    expect(posted()[0][1].rules).toEqual([rule('a', { status: 'confirmed', parameters: { ...rule('a').parameters, symbol_legend_id: 1 } }), rule('b')])
  })

  it('removes a rule after a question', async () => {
    await show(overview(1, [rule('a'), rule('b')]), {}, overview(2, [rule('b')], [version(1, [rule('a'), rule('b')], false)]))
    await click(button('Remove: Test rule a'))
    await click(button('Remove the rule'))
    expect(posted()[0][1]).toEqual({ expected_version: 1, rules: [rule('b')] })
    expect(screen.queryByText('Test rule a')).toBeNull()
    expect(button('Read version 1')).toBeTruthy()
  })

  it('keeps what was typed when someone else saved first, then saves on top of theirs', async () => {
    await show(overview(1, [rule('a')]), Object.assign(new Error('changed'), { status: 409 }), overview(2, [rule('a'), rule('theirs')]), {}, overview(3, []))
    await click(button('Edit: Test rule a'))
    type(/The rule in one sentence/, 'My words')
    await click(button('Save rule'))
    expect(panel().getByText(/Someone else changed the rules meanwhile/)).toBeTruthy()
    expect(panel().getByLabelText(/The rule in one sentence/).value).toBe('My words')
    await click(button('Save rule'))
    const [, body] = posted()[1]
    expect([body.expected_version, body.rules.map(item => item.description)]).toEqual([2, ['My words', 'Test rule theirs']])
  })

  it('shows why the server refused a rule', async () => {
    await show(overview(1, [rule('a')]), Object.assign(new Error('“Test rule a”: Choose a device from the symbol legends.'), { status: 422 }))
    await click(button('Edit: Test rule a'))
    await click(button('Save rule'))
    expect(panel().getByText(/Choose a device from the symbol legends/)).toBeTruthy()
  })
})

describe('the words and the form', () => {
  const devices = ruleDevices(legends)
  it('offers each device in use once, and no line pattern', () => {
    expect(devices.options.map(option => option.label)).toEqual(['Downlight', 'Duplex outlet'])
    expect(devices.byId.get(2)).toEqual({ name: 'Duplex outlet', active: true, choice: 1 })
  })
  it('keeps a rule the same through the form', () => {
    for (const [kind, values] of [['per_room', { count: 3, place: 'ceiling' }], ['per_area', { square_meters: 7.5, place: 'walls' }], ['wall_spacing', { meters: 2 }], ['beside_door', { meters: 0 }]]) {
      const made = rule('x', { kind, parameters: { symbol_legend_id: 3, rooms: ['Hall'], ...values } }), form = ruleForm(made, devices.byId)
      expect(ruleErrors(form)).toEqual({})
      expect(ruleFromForm(form, 'x')).toEqual(made)
    }
  })
  it('refuses numbers a plan can’t follow', () => {
    const wrong = (kind, values) => Object.keys(ruleErrors({ ...ruleForm(rule('x'), devices.byId), kind, ...values }))
    expect(wrong('per_room', { count: '1.5' })).toEqual(['count'])
    expect(wrong('per_area', { area: '0' })).toEqual(['area'])
    expect(wrong('wall_spacing', { meters: 'two' })).toEqual(['meters'])
    expect(wrong('beside_door', { meters: '-1' })).toEqual(['meters'])
    expect(wrong('per_room', { where: 'named', rooms: ' , ' })).toEqual(['rooms'])
  })
  it('reads well for a device right at the door', () => {
    expect(ruleWords({ kind: 'beside_door', parameters: { meters: 0 } })).toBe('1 right beside each door')
    expect(roomWords({ parameters: { rooms: ['Hall'] } })).toBe('Rooms named “Hall”')
  })
})
