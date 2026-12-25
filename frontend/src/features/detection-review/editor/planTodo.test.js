import { describe, expect, it } from 'vitest'
import { betweenDevices, deviceNote, devicesToCheck, deviceTitles, namedDevices, routeToPanel, wiringProblems } from './planTodo.js'

const device = (id, x, y, more) => ({ id, center: { x, y }, disposition: 'accepted', ...more })
const wire = (id, points, more) => ({ id, points: points.map(([x, y]) => ({ x, y })), disposition: 'accepted', ...more })
const at = (symbol_id, point_index) => ({ symbol_id, point_index })
const kinds = { outlet: { name: 'Duplex outlet', family: 'outlet', mapped: true }, light: { name: 'Downlight', family: 'round-light', mapped: true }, panel: { name: 'Panel board', family: 'panel', mapped: true }, note: { name: 'Home run', family: 'annotation', mapped: true } }
const rooms = [{ id: 'r1', name: 'Kitchen', boundary: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] }]

describe('devices to check', () => {
  const symbols = [device('sure', 0, 0, { disposition: 'unresolved' }), device('doubt', 0, 0, { disposition: 'unresolved' }), device('worst', 0, 0, { disposition: 'unresolved' }), device('answered', 0, 0), device('nameless', 0, 0, { disposition: 'corrected' }), device('gone', 0, 0, { disposition: 'rejected' }), device('mark', 0, 0, { disposition: 'unresolved' })]
  const presentations = { ...Object.fromEntries(symbols.map(({ id }) => [id, kinds.outlet])), nameless: { name: 'Unknown', family: 'unknown', mapped: false }, gone: { mapped: false }, mark: { family: 'annotation', mapped: false } }
  it('asks about the least sure first, then about those without a type', () => {
    expect(devicesToCheck({ draft: { symbols }, scores: { sure: .91, doubt: .66, worst: .52, answered: .51, gone: .5, mark: .5 }, presentations }).map(({ id }) => id)).toEqual(['worst', 'doubt', 'nameless'])
  })
  it('says how a device stands, and shows a score as it is, not as a percentage', () => {
    expect([deviceNote(symbols[3]), deviceNote(device('a', 0, 0, { disposition: 'added' })), deviceNote(symbols[4]), deviceNote(symbols[1], { doubt: .66 }), deviceNote(symbols[1])]).toEqual(['Confirmed', 'Placed', 'Changed', 'Score 0.66', ''])
  })
})

describe('wiring', () => {
  const presentations = { a: kinds.outlet, b: kinds.light, c: kinds.outlet, p: kinds.panel }
  const symbols = [device('a', 0, 0), device('b', 50, 0), device('c', 90, 90), device('p', 100, 0)]
  it('has nothing to say before there is a wire', () => expect(wiringProblems({ draft: { symbols, wirings: [] }, presentations })).toEqual([]))
  it('finds devices without a wire, loose ends and suggested wires, each once', () => {
    const joined = { device_attachments: [at('a', 0), at('p', 1)] }
    const wirings = [wire('w1', [[0, 0], [100, 0]], joined), wire('w2', [[50, 0], [70, 70]], { device_attachments: [at('b', 0)] }), wire('w3', [[0, 0], [100, 0]], { ...joined, disposition: 'unresolved', assignment_state: 'unresolved' }), wire('w4', [[5, 5], [6, 6]], { disposition: 'rejected' })]
    const problems = Object.fromEntries(wiringProblems({ draft: { symbols, wirings }, presentations }).map(({ key, items }) => [key, items]))
    expect(problems.unwired).toEqual([{ kind: 'symbol', id: 'c' }]) // A panel needs none of its own.
    expect(problems.loose).toEqual([{ kind: 'wiring', id: 'w2' }])
    expect(problems.suggested).toEqual([{ kind: 'wiring', id: 'w3' }])
  })
})

describe('the way to the panel', () => {
  const presentations = { a: kinds.outlet, b: kinds.light, p: kinds.panel, m: kinds.note }
  const symbols = [device('a', 0, 0), device('b', 30, 0), device('p', 30, 40)]
  const wirings = [wire('w1', [[0, 0], [30, 0]], { device_attachments: [at('a', 0), at('b', 1)] }), wire('w2', [[30, 0], [30, 40]], { device_attachments: [at('b', 0), at('p', 1)] })]
  it('follows the wires from device to device and adds up their lengths', () => {
    const route = routeToPanel({ draft: { symbols, wirings }, presentations, id: 'a' })
    expect(route).toMatchObject({ length: 70, start: 'a', end: 'p' })
    expect(route.steps.map(step => step.wire)).toEqual(['w1', 'w2'])
  })
  it('takes the shortest way, also through a wire that is joined in its middle', () => {
    const around = wire('w3', [[0, 0], [0, 200], [30, 200], [30, 40]], { device_attachments: [at('a', 0), at('p', 3)] })
    expect(routeToPanel({ draft: { symbols, wirings: [around, ...wirings] }, presentations, id: 'a' }).length).toBe(70)
    const main = wire('m1', [[0, 10], [20, 10], [40, 10]], { device_attachments: [at('p', 2)], junction_attachments: [{ point_index: 1, junction_id: 'j' }] }), branch = wire('m2', [[20, 40], [20, 10]], { device_attachments: [at('a', 0)], junction_attachments: [{ point_index: 1, junction_id: 'j' }] })
    expect(routeToPanel({ draft: { symbols, wirings: [main, branch] }, presentations, id: 'a' }).length).toBe(50)
  })
  it('does not go through a removed wire, and says nothing when no wire gets there', () => {
    expect(routeToPanel({ draft: { symbols, wirings: [wirings[0], { ...wirings[1], disposition: 'rejected' }] }, presentations, id: 'a' })).toBeNull()
  })
  it('ends at the home run mark only when the panel is not on this drawing', () => {
    const marked = [device('a', 0, 0), device('b', 30, 0), device('m', 30, 40)], wired = [wirings[0], { ...wirings[1], device_attachments: [at('b', 0), at('m', 1)] }]
    expect(routeToPanel({ draft: { symbols: marked, wirings: wired }, presentations, id: 'a' }).end).toBe('m')
    expect(routeToPanel({ draft: { symbols: [...marked, device('p', 500, 500)], wirings: wired }, presentations, id: 'a' })).toBeNull()
  })
})

describe('names', () => {
  const draft = { rooms, symbols: [device('a', 10, 10), device('gone', 10, 10, { disposition: 'rejected' }), device('b', 20, 20), device('c', 500, 500)] }, presentations = { a: kinds.outlet, b: kinds.outlet, c: kinds.light, gone: kinds.outlet }
  it('numbers the devices of each kind and tells their room', () => {
    expect(namedDevices({ draft, presentations })).toEqual({ a: { name: 'Duplex outlet 1', room: 'Kitchen' }, b: { name: 'Duplex outlet 2', room: 'Kitchen' }, c: { name: 'Downlight 1', room: null } })
    expect(deviceTitles({ draft, presentations })).toEqual({ a: 'Duplex outlet 1 in Kitchen', b: 'Duplex outlet 2 in Kitchen', c: 'Downlight 1' })
  })
  it('says where a wire runs in as few words as it can', () => {
    const { a, b, c } = namedDevices({ draft, presentations })
    expect(betweenDevices([a, b])).toBe('Duplex outlet 1 to 2, Kitchen')
    expect(betweenDevices([a, { name: 'Downlight 4', room: 'Kitchen' }])).toBe('Duplex outlet 1 to Downlight 4, Kitchen')
    expect(betweenDevices([a, c])).toBe('Duplex outlet 1 in Kitchen to Downlight 1')
    expect([betweenDevices([a]), betweenDevices([])]).toEqual(['Duplex outlet 1 in Kitchen', ''])
  })
})
