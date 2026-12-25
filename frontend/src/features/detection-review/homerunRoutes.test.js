import { describe, expect, it } from 'vitest'
import { moveConnectedDevice } from './deviceConnections.js'
import { routeToPanel, wiringProblems } from './editor/planTodo.js'
import { acceptRoutes, choosePanel, marksWithoutPanel, powerPanels, suggestedEnds } from './homerunRoutes.js'
import { initialWiringDraft } from './observedWiringDraft.js'
import { wiringCheck } from './wiringCheck.js'
import { wiringComponents } from './connectedWiring.js'
import { applyWireEdits } from './wireJunctions.js'

// A made-up plan: an outlet, the arrow that leaves it, the homerun mark beside the arrow, and the panel.
const presentations = { outlet: { name: 'Duplex outlet', family: 'outlet', mapped: true }, mark: { name: 'Homerun direct to panelboard', family: 'annotation', mapped: true }, panel: { name: 'Panelboard', family: 'panel', mapped: true } }
const symbols = [['outlet', 200, 100], ['mark', 100, 140], ['panel', 10, 40]].map(([id, x, y]) => ({ id, center: { x, y }, disposition: 'accepted' }))
const arrow = { id: 'segment-1', disposition: 'accepted', installation_method: 'concealed_under_floor', points: [{ x: 200, y: 100 }, { x: 140, y: 140 }], device_attachments: [{ symbol_id: 'outlet', point_index: 0 }], junction_attachments: [{ junction_id: 'j1', point_index: 1 }] }
const run = { id: 'manual-route-0001', origin: 'generated', algorithm: 'astar', disposition: 'unresolved', assignment_state: 'unresolved', installation_method: 'concealed_under_floor', source_device_id: 'mark', target_id: 'panel', target_kind: 'device',
  points: [{ x: 140, y: 140 }, { x: 10, y: 140 }, { x: 10, y: 40 }], junction_attachments: [{ junction_id: 'j1', point_index: 0 }] }
const plan = (more = {}) => ({ symbols, wirings: [arrow, { ...run, ...more }], walls: [], rooms: [] })
const at = (draft, id) => draft.wirings.find(wire => wire.id === id)

describe('a homerun route that the software suggested', () => {
  it('reaches the panel from the mark and from the outlet, and says that it is suggested', () => {
    expect(routeToPanel({ draft: plan(), presentations, id: 'mark' })).toMatchObject({ length: 230, end: 'panel', suggested: true })
    expect(routeToPanel({ draft: plan(), presentations, id: 'outlet' })).toMatchObject({ end: 'panel', suggested: true })
    expect(routeToPanel({ draft: plan({ disposition: 'rejected' }), presentations, id: 'mark' })).toBeNull()
  })
  it('waits for a yes instead of counting as a loose end', () => {
    const problems = wiringProblems({ draft: plan(), presentations })
    expect(problems.find(({ key }) => key === 'suggested').items).toEqual([{ kind: 'wiring', id: run.id }])
    expect(problems.some(({ key }) => key === 'loose')).toBe(false)
    expect(wiringCheck([run], [], symbols, presentations)[0]).toMatchObject({ open: [], proposal: true })
  })
  it('is not a connection before it is accepted, also after another edit', () => {
    const next = applyWireEdits(plan(), [arrow, { ...run }])
    expect(at(next, run.id)).toMatchObject({ disposition: 'unresolved', assignment_state: 'unresolved' })
    expect(at(next, run.id).device_attachments).toBeUndefined()
  })
  it('is connected to the panel when it is accepted', () => {
    const next = acceptRoutes(plan(), [run.id], presentations), wire = at(next, run.id)
    expect(wire).toMatchObject({ disposition: 'accepted', assignment_state: null, device_attachments: [{ symbol_id: 'panel', point_index: 2 }] })
    expect(routeToPanel({ draft: next, presentations, id: 'mark' })).toMatchObject({ length: 230, end: 'panel', suggested: false })
  })
  it('keeps homeruns of different circuits apart at the panel', () => {
    const other = { ...run, id: 'manual-route-0002', source_device_id: 'mark-2', circuit_id: '2', junction_attachments: [], points: [{ x: 60, y: 40 }, { x: 10, y: 40 }] }
    const two = { ...plan({ junction_attachments: [], circuit_id: '1' }), symbols: [...symbols, { ...symbols[1], id: 'mark-2', center: { x: 60, y: 40 } }] }
    const next = acceptRoutes({ ...two, wirings: [two.wirings[1], other] }, [run.id, other.id], { ...presentations, 'mark-2': presentations.mark })
    expect(next.wirings.map(wire => [wire.circuit_id, wire.disposition, wire.device_attachments.at(-1).symbol_id])).toEqual([['1', 'accepted', 'panel'], ['2', 'accepted', 'panel']])
    expect(new Set(wiringComponents(next.wirings).values()).size).toBe(2)
  })
  it('leaves an end alone that a designer took off, that is elsewhere, or whose panel is gone', () => {
    expect(suggestedEnds({ ...run, auto_connect_disabled_endpoints: [2] }, symbols, presentations)).toEqual([])
    expect(suggestedEnds({ ...run, points: [run.points[0], { x: 10, y: 90 }] }, symbols, presentations)).toEqual([])
    expect(suggestedEnds(run, symbols.map(symbol => symbol.id === 'panel' ? { ...symbol, disposition: 'rejected' } : symbol), presentations)).toEqual([])
    expect(suggestedEnds({ ...run, source_device_id: 'outlet' }, symbols, presentations)).toEqual([]) // Not a homerun.
  })
  it('follows the panel when it is moved, and stays a suggestion', () => {
    const next = moveConnectedDevice(plan(), { ...symbols[2], center: { x: 10, y: 60 } }, null, presentations)
    expect(at(next, run.id)).toMatchObject({ disposition: 'unresolved', assignment_state: 'unresolved', points: [run.points[0], run.points[1], { x: 10, y: 60 }] })
  })
  it('takes the fresh path of an untouched suggestion, and keeps one that was changed', () => {
    const own = { ...run, origin: undefined, junction_attachments: [], device_attachments: [{ symbol_id: 'mark', point_index: 0, terminal_id: 'design-anchor' }] }, fresh = { ...own, points: [{ x: 100, y: 140 }, { x: 10, y: 40 }] }
    const load = saved => initialWiringDraft({ observed_wiring: [], generated_wiring: [fresh], review: { generated_wiring: [saved] } })[0].points
    expect(load(own)).toEqual(fresh.points)
    expect(load({ ...own, disposition: 'corrected' })).toEqual(own.points)
    expect(load({ ...own, auto_connect_disabled_endpoints: [2] })).toEqual(own.points)
  })
})

describe('a plan with several panels', () => {
  const second = { id: 'panel-2', center: { x: 300, y: 40 }, disposition: 'added' }
  const names = { ...presentations, 'panel-2': { name: 'Panelboard', family: 'panel', mapped: true }, alarm: { name: 'Fire alarm panelboard', family: 'panel' } }
  const two = { ...plan(), symbols: [...symbols, second, { ...second, id: 'alarm' }], wirings: [arrow] }

  it('asks which panel a homerun goes to until one is chosen or a route exists', () => {
    expect(powerPanels(two.symbols, names).map(panel => panel.id)).toEqual(['panel', 'panel-2'])
    expect(marksWithoutPanel(two, names).map(mark => mark.id)).toEqual(['mark'])
    expect(wiringProblems({ draft: two, presentations: names })[0]).toMatchObject({ key: 'panel', items: [{ kind: 'symbol', id: 'mark' }] })
    expect(marksWithoutPanel({ ...two, wirings: [arrow, run] }, names)).toEqual([])
    expect(marksWithoutPanel({ ...two, symbols }, names)).toEqual([])
    const chosen = choosePanel(two, ['mark'], 'panel-2')
    expect(marksWithoutPanel(chosen, names)).toEqual([])
    // Chosen, but no route yet (or walls close it off): it stays in the list until a route or a drawn wire is there.
    expect(wiringProblems({ draft: chosen, presentations: names })[0]).toMatchObject({ key: 'way', items: [{ id: 'mark' }] })
    expect(wiringProblems({ draft: { ...chosen, wirings: [{ ...arrow, device_attachments: [...arrow.device_attachments, { symbol_id: 'mark', point_index: 1 }] }] }, presentations: names }).map(problem => problem.key)).not.toContain('way')
    expect(marksWithoutPanel({ ...chosen, symbols: chosen.symbols.map(symbol => symbol.id === 'panel-2' ? { ...symbol, disposition: 'rejected' } : symbol) }, names)).toEqual([])
    expect(chosen.symbols.find(symbol => symbol.id === 'outlet')).not.toHaveProperty('homerun_panel_id')
  })
})
