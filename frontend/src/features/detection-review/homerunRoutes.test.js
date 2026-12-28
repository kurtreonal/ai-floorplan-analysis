import { describe, expect, it } from 'vitest'
import { moveConnectedDevice } from './deviceConnections.js'
import { deviceTitles, routeToPanel, uncountedHomeruns, wiringProblems } from './editor/planTodo.js'
import { acceptRoutes, choosePanel, confirmPanels, isGuess, isPlaceAssumed, isSuggestedRoute, marksWithoutPanel, powerPanels, routeKey, suggestedEnds, whyNoRoute, withoutSuggestions, withRoutes } from './homerunRoutes.js'
import { initialWiringDraft } from './observedWiringDraft.js'
import { wiringCheck } from './wiringCheck.js'
import { wiringComponents } from './connectedWiring.js'
import { withWiringMethod } from './wireDrawing.js'
import { applyWireEdits, updateWireNetwork } from './wireJunctions.js'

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
  it('goes in the ceiling, as an estimate, when the drawing does not say where it runs, and so does the wire it continues', () => {
    const open = { ...plan({ installation_method: 'unknown' }) }
    open.wirings = open.wirings.map(wire => ({ ...wire, installation_method: 'unknown' }))
    expect(isPlaceAssumed(at(open, run.id))).toBe(true)
    const next = acceptRoutes(open, [run.id], presentations)
    for (const id of [arrow.id, run.id]) expect(at(next, id)).toMatchObject({ installation_method: 'concealed_in_ceiling', place_assumed: true })
    // The designer's own answer ends the estimate, for all of the wire.
    const told = updateWireNetwork(next, withWiringMethod(at(next, run.id), 'concealed_under_floor'))
    for (const id of [arrow.id, run.id]) { expect(at(told, id)).toMatchObject({ installation_method: 'concealed_under_floor', place_assumed: false }); expect(isPlaceAssumed(at(told, id))).toBe(false) }
    expect(withWiringMethod({ id: 'w' }, 'concealed_in_ceiling')).not.toHaveProperty('place_assumed')
  })
  it('keeps the place that the drawing gives', () => {
    const known = plan({ installation_method: 'concealed_under_floor' })
    known.wirings = known.wirings.map(wire => ({ ...wire, installation_method: 'concealed_under_floor' }))
    expect(at(acceptRoutes(known, [run.id], presentations), run.id)).toMatchObject({ installation_method: 'concealed_under_floor' })
    expect(at(acceptRoutes(known, [run.id], presentations), run.id)).not.toHaveProperty('place_assumed')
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

describe('a panel that the software guessed', () => {
  const second = { id: 'panel-2', center: { x: 300, y: 40 }, disposition: 'added' }, names = { ...presentations, 'panel-2': presentations.panel }
  const guess = { ...run, panel_guess: true }, two = { ...plan(), symbols: [...symbols, second], wirings: [arrow, guess] }
  const answer = draft => draft.symbols.find(symbol => symbol.id === 'mark').homerun_panel_id

  it('is asked about on its own and cannot be counted before the answer', () => {
    expect(isGuess(guess)).toBe(true)
    expect(wiringProblems({ draft: two, presentations: names }).filter(({ key }) => ['guess', 'suggested', 'panel'].includes(key))).toMatchObject([{ key: 'guess', items: [{ kind: 'symbol', id: 'mark', wire: run.id }] }])
    expect(uncountedHomeruns({ draft: two, presentations: names, scale: 10 })).toMatchObject({ waiting: [guess], guessed: [guess], ready: [] })
  })
  it('is confirmed for one mark or for all, and the route still waits', () => {
    const next = confirmPanels(two, ['mark'])
    expect(answer(next)).toBe('panel')
    expect(at(next, run.id)).toMatchObject({ panel_guess: false, disposition: 'unresolved', assignment_state: 'unresolved' })
    expect(uncountedHomeruns({ draft: next, presentations: names, scale: 10 })).toMatchObject({ guessed: [], ready: [{ id: run.id }] })
    expect(answer(confirmPanels(two, ['outlet']))).toBeUndefined()
  })
  it('is confirmed by accepting its route', () => {
    const next = acceptRoutes(two, [run.id], names)
    expect(answer(next)).toBe('panel')
    expect(at(next, run.id)).toMatchObject({ panel_guess: false, disposition: 'accepted', assignment_state: null })
  })
  it('makes room for a new route when a changed one ends at the wrong panel', () => {
    const changed = { ...guess, disposition: 'corrected' }
    expect(choosePanel({ ...two, wirings: [changed] }, ['mark'], 'panel-2').wirings).toEqual([])
    expect(choosePanel({ ...two, wirings: [changed] }, ['mark'], 'panel').wirings).toEqual([{ ...changed, panel_guess: false }])
    const accepted = { ...changed, assignment_state: null }
    expect(choosePanel({ ...two, wirings: [accepted] }, ['mark'], 'panel-2').wirings).toEqual([accepted])
  })
  it('takes over the server\'s new answer about the panel, also when the way is the same', () => {
    const own = { ...guess, device_attachments: [{ symbol_id: 'mark', point_index: 0, terminal_id: 'design-anchor' }] }
    expect(at(withRoutes({ ...two, wirings: [{ ...own, panel_guess: false }] }, { routes: [own] }), run.id).panel_guess).toBe(true)
  })
})

describe('homeruns without a route', () => {
  it('counts them together when the plan has no panel', () => {
    for (const wirings of [[], [arrow]]) expect(wiringProblems({ draft: { ...plan(), symbols: symbols.slice(0, 2), wirings }, presentations }).filter(({ key }) => ['nopanel', 'panel', 'way'].includes(key))).toMatchObject([{ key: 'nopanel', items: [{ kind: 'symbol', id: 'mark' }] }])
  })
  it.each([['no permitted orthogonal route to the panel.', 'closed'], ['select a plan containing one compatible power panel before proposing its homerun.', 'panel'], ['there was no time left to route this homerun.', 'late'],
    ['choose the intended homerun terminal before routing.', 'arrows'], ['written panel identity is not resolved; no panel was guessed.', 'name'], ['this homerun crosses 2 wall(s), above the ceiling or under the floor.', null]])('knows the reason: %s', (said, why) => {
    expect(whyNoRoute(['mark-2: no permitted', `mark: ${said}`], 'mark')).toBe(why)
  })
  it('calls a panel by its own name', () => {
    const named = symbols.map(symbol => symbol.id === 'panel' ? { ...symbol, panel_name: 'LP' } : symbol)
    expect(deviceTitles({ draft: { ...plan(), symbols: named }, presentations })).toMatchObject({ panel: 'LP', outlet: 'Duplex outlet 1' })
  })
})

describe('suggested routes that follow the plan on screen', () => {
  const start = { symbol_id: 'mark', point_index: 0, terminal_id: 'design-anchor' }
  const own = { ...run, junction_attachments: [], device_attachments: [start], points: [{ x: 100, y: 140 }, { x: 10, y: 140 }, { x: 10, y: 40 }] }
  const draft = { ...plan(), wirings: [arrow, own] }, key = more => routeKey({ ...draft, ...more }, presentations)

  it('knows a route nobody answered or changed yet', () => {
    expect([own, { ...own, disposition: 'accepted' }, { ...own, disposition: 'corrected' }, { ...own, disposition: 'rejected' }, { ...own, auto_connect_disabled_endpoints: [2] },
      { ...own, device_attachments: [start, { symbol_id: 'panel', point_index: 2 }] }, arrow].map(isSuggestedRoute)).toEqual([true, false, false, false, false, false, false])
  })
  it('is out of date when a mark, a panel, a wall, a room or a decided route changes, and not for anything else', () => {
    const moved = id => symbols.map(symbol => symbol.id === id ? { ...symbol, center: { x: 5, y: 5 } } : symbol), wall = { id: 'w', start: { x: 0, y: 0 }, end: { x: 9, y: 0 } }
    for (const change of [{ symbols: moved('mark') }, { symbols: moved('panel') }, { symbols: choosePanel(draft, ['mark'], 'panel').symbols }, { walls: [wall] }, { rooms: [{ id: 'r', boundary: [{ x: 0, y: 0 }] }] }, { wirings: [arrow, { ...own, disposition: 'accepted' }] }]) expect(key(change)).not.toBe(key())
    for (const change of [{ symbols: moved('outlet') }, { walls: [{ ...wall, disposition: 'rejected' }] }, { wirings: [arrow, { ...own, points: own.points.slice(1) }] }, { wirings: [arrow] }]) expect(key(change)).toBe(key())
    expect(routeKey({ ...draft, symbols: symbols.slice(0, 1) }, presentations)).toBeNull()
  })
  it('takes the new routes over and leaves decided ones and an unchanged plan alone', () => {
    const fresh = { ...own, origin: undefined, points: [own.points[0], { x: 100, y: 40 }, { x: 10, y: 40 }] }, added = { ...fresh, id: 'manual-route-0002' }
    const next = withRoutes(draft, { routes: [fresh, added], joined: [{ wire_id: arrow.id, junction_attachments: [{ junction_id: 'j2', point_index: 1 }] }] })
    expect(next.wirings.map(wire => [wire.id, wire.origin, wire.points.length])).toEqual([[arrow.id, undefined, 2], [own.id, 'generated', 3], [added.id, 'generated', 3]])
    expect(at(next, own.id).points[1]).toEqual({ x: 100, y: 40 })
    expect(at(next, arrow.id).junction_attachments[0].junction_id).toBe('j2')
    expect(withRoutes(draft, { routes: [{ ...own, origin: undefined }] })).toBe(draft)
    expect(withRoutes(draft, { routes: [], dropped: [own.id] }).wirings).toEqual([arrow])
    const kept = { ...draft, wirings: [arrow, { ...own, disposition: 'accepted' }] }
    expect(withRoutes(kept, { routes: [fresh], dropped: [own.id] })).toBe(kept)
  })
  it('stays a suggestion when its mark is moved, also onto one of its corners', () => {
    const move = center => at(moveConnectedDevice(draft, { ...symbols[1], center }, null, presentations), own.id)
    expect(move({ x: 100, y: 160 })).toMatchObject({ disposition: 'unresolved', points: [{ x: 100, y: 160 }, own.points[1], own.points[2]] })
    expect(move({ x: 10, y: 140 })).toMatchObject({ disposition: 'unresolved', points: [{ x: 10, y: 140 }, { x: 10, y: 40 }] })
    expect(at(moveConnectedDevice({ ...draft, wirings: [{ ...own, disposition: 'accepted' }] }, { ...symbols[1], center: { x: 100, y: 160 } }, null, presentations), own.id).disposition).toBe('corrected')
  })
  it('goes with the mark or the panel that is taken off the plan', () => {
    expect(withoutSuggestions(draft, 'mark').wirings).toEqual([arrow])
    expect(withoutSuggestions(draft, 'panel').wirings).toEqual([arrow])
    expect(withoutSuggestions(draft, 'outlet').wirings).toEqual(draft.wirings)
    expect(initialWiringDraft({ observed_wiring: [], generated_wiring: [], review: { generated_wiring: [own] } })).toEqual([])
  })
  it('never takes away an older suggestion that is no way to a panel', () => {
    for (const older of [{ ...own, device_attachments: [], source_device_id: 'outlet', assignment_state: undefined }, { ...own, device_attachments: [], source_device_id: 'outlet', target_id: arrow.id, target_kind: 'visible_trace', assignment_state: undefined }]) {
      expect(isSuggestedRoute(older)).toBe(false)
      expect(withoutSuggestions({ ...draft, wirings: [older] }, 'outlet').wirings).toEqual([older])
      expect(withRoutes({ ...draft, wirings: [older] }, { routes: [], dropped: [older.id] }).wirings).toEqual([older])
      expect(initialWiringDraft({ observed_wiring: [], generated_wiring: [], review: { generated_wiring: [older] } })).toEqual([older])
    }
  })
})
