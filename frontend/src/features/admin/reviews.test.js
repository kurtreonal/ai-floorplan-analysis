import { beforeEach, describe, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { refreshMenuCounts } from '../../components/useMenuCounts.js'
import { money } from '../projects/projectSteps.js'
import { deviceOrigin, materialSums, planVersion, reviewView, sendDecision, sendingText, splitReviews, unsureDevices } from './reviews.js'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../../components/useMenuCounts.js', () => ({ refreshMenuCounts: vi.fn() }))
beforeEach(() => vi.resetAllMocks())

const ROW = { review_id: 31, project_id: 5, project_name: 'Synthetic house', client_name: 'Carla Cruz', designer_name: 'Dan Reyes', floor_plan_id: 7, floor_plan_name: 'Ground floor', revision_number: 2, status: 'submitted', action_id: 90, note: null, decided_at: '2026-12-20T09:00:00' }
const symbol = (id, disposition, x = 5, more = {}) => ({ id, disposition, center: { x, y: 5 }, ...more })
const names = ids => Object.fromEntries(ids.map(id => [id, { name: 'Outlet' }]))

describe('the list', () => {
  it('puts the plan that waited longest first, and the last approved one first', () => {
    const rows = [['a', 'submitted', 3], ['b', 'submitted', 1], ['c', 'approved', 2], ['d', 'approved', 4]].map(([review_id, status, day]) => ({ review_id, status, decided_at: `2026-12-0${day}T09:00:00` }))
    const { waiting, approved } = splitReviews(rows)
    expect([waiting, approved].map(list => list.map(row => row.review_id))).toEqual([['b', 'a'], ['d', 'c']])
  })

  it('names a plan, and only falls back to its number (panel audit A-13)', () => {
    expect(planVersion(ROW)).toBe('Ground floor, version 2')
    expect(planVersion({ ...ROW, floor_plan_name: null })).toBe('Plan 7, version 2')
  })
})

describe('sending a decision', () => {
  it('sends the comment and the version it was made on, then counts the menu again', async () => {
    workflowRequest.mockResolvedValue({ decided_at: '2026-12-25T10:00:00' })
    expect(await sendDecision(ROW, true, '  Good work. ')).toMatchObject({ status: 'approved', message: 'Good work.', decided_at: '2026-12-25T10:00:00', action_id: null })
    expect(workflowRequest).toHaveBeenCalledWith('/admin/draft-submissions/31', { method: 'POST', body: { approve: true, note: 'Good work.', expected_action_id: 90 } })
    expect(refreshMenuCounts).toHaveBeenCalledTimes(1)
  })

  it('counts nothing when the server refuses', async () => {
    workflowRequest.mockRejectedValue(new Error('Someone else decided first.'))
    await expect(sendDecision(ROW, false, 'Move the panel.')).rejects.toThrow('Someone else decided first.')
    expect(refreshMenuCounts).not.toHaveBeenCalled()
  })
})

describe('what the software was unsure about', () => {
  const rooms = [{ name: 'Kitchen', disposition: 'accepted', boundary: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }] }]

  it('lists the low scores, lowest first, with the room and what the designer did', () => {
    const symbols = [symbol('a', 'accepted'), symbol('b', 'corrected', 50), symbol('c', 'unresolved'), symbol('d', 'unresolved'), symbol('e', 'rejected'), symbol('f', 'added')]
    const marks = unsureDevices({ draft: { symbols, rooms }, scores: { a: .66, b: .58, c: .69, d: .7, e: .51 }, presentations: names(['a', 'b', 'c', 'd', 'e', 'f']), designer: 'Dan Reyes' })
    expect(marks.map(({ id, number, name, text }) => [id, number, name, text])).toEqual([
      ['b', 1, 'Outlet', 'Score 0.58. Dan Reyes changed it.'], ['a', 2, 'Outlet in Kitchen', 'Score 0.66. Dan Reyes confirmed it.'], ['c', 3, 'Outlet in Kitchen', 'Score 0.69. Dan Reyes left it as the software drew it.']])
  })

  it('never calls a score a percentage or a chance', () => {
    const [mark] = unsureDevices({ draft: { symbols: [symbol('a', 'accepted')], rooms: [] }, scores: { a: .6 }, presentations: names(['a']), designer: 'the designer' })
    expect(mark.text).toBe('Score 0.60. The designer confirmed it.')
    expect(mark.text).not.toMatch(/%|sure|confidence/)
  })

  it('says who put the devices on the plan', () => {
    const origin = (symbols, scores) => deviceOrigin({ draft: { symbols }, scores, designer: 'Dan Reyes' })
    expect(origin([symbol('a', 'accepted'), symbol('b', 'added')], { a: .9 })).toBe('The software found 1 device and Dan Reyes added 1.')
    expect(origin([symbol('a', 'accepted'), symbol('b', 'accepted')], { a: .9, b: .8 })).toBe('The software found 2 devices.')
    expect(origin([symbol('a', 'added')], {})).toBe('Dan Reyes placed every device by hand.')
    expect(origin([symbol('a', 'rejected')], { a: .9 })).toBe('There are no devices on this plan.')
  })
})

describe('the cost', () => {
  const item = (unit_price, cost = unit_price) => ({ name: 'Outlet', unit_price, cost })
  const BOM = { items: [item('200.00'), item(null), item('5.00', null)], totals: { PHP: '200.00' }, incomplete: true, unmeasured_count: 1 }

  it('counts what has no price and what has no measurement', () => {
    expect(materialSums(BOM)).toEqual({ lines: 3, unpriced: 1, unmeasured: 1, incomplete: true, amount: money(200) })
    expect(materialSums({ ...BOM, totals: {} }).amount).toBeNull()
    for (const unknown of [null, { problem: 'Save the plan first.' }]) expect(materialSums(unknown)).toBeNull()
  })

  it('is part of the last question before the client gets it', () => {
    expect(sendingText(ROW, materialSums(BOM), 0)).toBe(`Carla Cruz can then approve or reject the plan and its cost. The subtotal is ${money(200)}, and 1 item has no price yet, and 1 part is not fully measured.`)
    expect(sendingText(ROW, { lines: 1, unpriced: 0, unmeasured: 0, incomplete: false, amount: money(450) }, 0)).toBe(`Carla Cruz can then approve or reject the plan and its cost. The total is ${money(450)}.`)
    expect(sendingText({ ...ROW, client_name: null }, null, 0)).toBe('The client can then approve or reject the plan and its cost.')
    expect(sendingText(ROW, null, 2)).toBe('Carla Cruz can then approve or reject the plan and its cost. The cost of 2 other approved plans of this project is added to it.')
  })
})

describe('the card at the top', () => {
  const project = { id: 5, name: 'Synthetic house', client_name: 'Carla Cruz', designer_name: 'Dan Reyes', intake_status: 'assigned' }
  const card = (row, stage, marks) => reviewView({ row: { ...ROW, ...row }, project, workflow: stage && { stage, history: [] }, marks }).next

  it('says what to look at, and repeats the designer’s note', () => {
    expect(card({ note: 'The kitchen is new.' }, 'for_review', 2)).toMatchObject({ kind: 'next', title: 'Approve this plan or return it to Dan Reyes', text: 'Look at the drawing, the 2 marked devices and the cost. Dan Reyes wrote: “The kitchen is new.”' })
    expect(card({}, 'for_review', 0).text).toBe('Look at the drawing, the devices and the cost.')
  })

  it('says who VED waits for after the decision', () => {
    expect(card({ status: 'approved' }, 'for_approval')).toMatchObject({ kind: 'wait', lead: 'Waiting for Carla Cruz', title: 'The plan is with the client' })
    expect(card({ status: 'returned' }, 'for_design')).toMatchObject({ kind: 'wait', lead: 'Waiting for Dan Reyes', title: 'The plan is back with the designer' })
    expect(card({ status: 'approved' }, 'in_progress')).toMatchObject({ kind: 'wait', title: 'This plan is approved', text: 'The project is at “Work” now.' })
  })

  it('works without the project', () => {
    const { steps, next } = reviewView({ row: ROW, project: null, workflow: null, marks: 0 })
    expect(steps).toBeUndefined()
    expect(next.kind).toBe('next')
  })
})
