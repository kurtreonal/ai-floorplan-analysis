import { describe, expect, it } from 'vitest'
import { connectTouchingWireEndpoints, moveConnectedWirePoint } from './deviceConnections.js'
import { reviewGeometryPayload } from './devicePresentation.js'
import { passagesOf, routeToPanel, wiringProblems } from './editor/planTodo.js'
import { acceptRoutes, chooseOtherFloor, choosePanel, isSuggestedRoute, marksWithoutPanel, routeKey } from './homerunRoutes.js'
import { wiringCheck } from './wiringCheck.js'

const presentations = { mark: { name: 'Homerun', family: 'annotation', mapped: true }, outlet: { name: 'Duplex outlet', family: 'outlet', mapped: true }, panel: { name: 'Panel board', family: 'panel', mapped: true }, 'panel-2': { name: 'Panel board', family: 'panel', mapped: true } }
const at = (id, x, y) => ({ id, center: { x, y }, disposition: 'added' })
const place = { floor_plan_id: 9, floor_plan_page_id: 19, panel_id: 'p1', center: { x: 100, y: 0 }, other_center: { x: 5, y: 5 } }
const run = { id: 'r1', origin: 'generated', algorithm: 'astar', disposition: 'unresolved', assignment_state: 'unresolved', source_device_id: 'mark', target_kind: 'other_floor', target_id: 'mark', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }],
  device_attachments: [{ symbol_id: 'mark', point_index: 0, terminal_id: 'design-anchor' }] }
const plan = { symbols: [{ ...at('mark', 0, 0), homerun_other_floor: place }, at('outlet', 101, 0)], wirings: [run], walls: [], rooms: [] }

describe('a homerun to another floor', () => {
  it('ends where it goes through: no loose end, and no device beside that place takes it', () => {
    expect(wiringCheck(plan.wirings, [], plan.symbols, presentations)[0].open).toEqual([])
    const done = acceptRoutes(plan, ['r1'], presentations)
    expect(done.wirings[0]).toMatchObject({ disposition: 'accepted', assignment_state: null, place_assumed: true, installation_method: 'concealed_in_ceiling' })
    expect(connectTouchingWireEndpoints(done, presentations).wirings[0].device_attachments).toHaveLength(1)
    expect(wiringCheck(done.wirings, [], done.symbols, presentations)[0].open).toEqual([])
    const astray = { ...done.wirings[0], points: [{ x: 0, y: 0 }, { x: 60, y: 0 }] }
    expect(wiringCheck([astray], [], done.symbols, presentations)[0].open).toEqual([1])
  })

  it('goes to a device of this plan once a designer connects its end to one', () => {
    const symbols = [plan.symbols[0], at('outlet', 100, 40)], next = moveConnectedWirePoint({ ...plan, symbols }, 'r1', 1, { x: 100, y: 40 }, 500, 500, { symbolId: 'outlet', point: { x: 100, y: 40 } }, presentations)
    expect(next.wirings[0]).toMatchObject({ target_kind: 'device', target_id: 'outlet' })
  })

  it('is a way to the panel, and says that it goes on', () => {
    expect(routeToPanel({ draft: plan, presentations, id: 'mark' })).toMatchObject({ length: 100, end: null, beyond: 'mark', suggested: true })
    expect(passagesOf(plan, presentations, [{ mark_id: 'mark', floor_name: 'Basement' }])).toEqual([{ x: 100, y: 0, text: 'To Basement' }])
  })

  it('asks for no panel here, and lists what is still missing on the other floor', () => {
    const problems = otherFloors => Object.fromEntries(wiringProblems({ draft: { ...plan, wirings: [] }, presentations, otherFloors }).map(({ key, items }) => [key, items]))
    expect(problems([{ mark_id: 'mark', state: 'height' }])).toEqual({ floors: [{ kind: 'symbol', id: 'mark' }] })
    expect(problems([{ mark_id: 'mark', state: 'ok' }])).toEqual({})
    expect(marksWithoutPanel({ symbols: [...plan.symbols, at('panel', 1, 1), at('panel-2', 2, 2)], wirings: [] }, presentations)).toEqual([])
  })

  it('is saved with the plan, and a new place asks for a new way', () => {
    expect(reviewGeometryPayload(plan).symbols[0].homerun_other_floor).toEqual(place)
    const other = { ...place, center: { x: 50, y: 50 } }, moved = chooseOtherFloor(plan, ['mark'], other)
    expect(routeKey(moved, presentations)).not.toBe(routeKey(plan, presentations))
    expect(isSuggestedRoute(run) && moved.wirings).toEqual([run])
    const accepted = { ...plan, wirings: [{ ...run, disposition: 'accepted', assignment_state: null }] }
    expect(chooseOtherFloor(accepted, ['mark'], other).wirings).toEqual([])
    expect(chooseOtherFloor(accepted, ['mark'], { ...place, panel_id: 'p2' }).wirings).toEqual(accepted.wirings)
  })

  it('can go to a panel of this plan after all', () => {
    const back = choosePanel(plan, ['mark'], 'panel')
    expect(back.symbols[0]).toMatchObject({ homerun_panel_id: 'panel', homerun_other_floor: null })
    expect(reviewGeometryPayload(back).symbols[0]).not.toHaveProperty('homerun_other_floor')
  })
})
