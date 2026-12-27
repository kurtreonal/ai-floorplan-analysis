import { expect, it } from 'vitest'
import { nextManualId } from './editor/planDraft.js'
import { acceptProposals, placementQuestion, removeProposals } from './placementProposals.js'

const rule = { version: 2, id: 'made-up', description: 'Made up for a test', source: 'Test', status: 'reference' }
const suggested = (id, x = 10) => ({ id, disposition: 'unresolved', center: { x, y: 10 }, symbol_legend_id: 9, rule })
const draft = { walls: [], rooms: [], wirings: [], symbols: [{ id: 'manual-symbol-0001', disposition: 'added', center: { x: 1, y: 1 }, symbol_legend_id: 9 }],
  proposals: [suggested('manual-symbol-0002'), suggested('manual-symbol-0003', 20)],
  openings: [{ id: 'opening-0001', disposition: 'unresolved', kind: 'door', points: [{ x: 0, y: 0 }, { x: 5, y: 0 }], unsure: true }, { id: 'opening-0002', disposition: 'rejected', kind: 'door', points: [] }] }

it('makes a placed device of an accepted suggestion and leaves the rest waiting', () => {
  const next = acceptProposals(draft, ['manual-symbol-0003', 'unknown'])
  expect(next.symbols.at(-1)).toEqual({ id: 'manual-symbol-0003', center: { x: 20, y: 10 }, disposition: 'added', symbol_legend_id: 9 })
  expect(next.proposals.map(item => item.id)).toEqual(['manual-symbol-0002'])
  expect(draft.symbols).toHaveLength(1)
})
it('removes a suggestion without a trace and changes nothing for one that is not there', () => {
  expect(removeProposals(draft, ['manual-symbol-0002']).proposals).toHaveLength(1)
  expect(removeProposals(draft, ['other'])).toBe(draft)
  expect(acceptProposals({ ...draft, proposals: undefined }, ['other']).symbols).toBe(draft.symbols)
})
it('asks about the plan on screen, with the doors that have no answer yet', () => {
  const question = placementQuestion(draft, 'run', 7)
  expect(question).toMatchObject({ candidate_run_id: 'run', first_number: 7 })
  expect(question.openings).toEqual([{ id: 'opening-0001', disposition: 'unresolved', kind: 'door', points: [{ x: 0, y: 0 }, { x: 5, y: 0 }] }])
  expect(Object.keys(question).sort()).toEqual(['candidate_run_id', 'first_number', 'openings', 'rooms', 'symbols', 'walls'])
  expect(nextManualId([...draft.symbols, ...draft.proposals], 'manual-symbol')).toBe('manual-symbol-0004')
})
