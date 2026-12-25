import { expect, it } from 'vitest'
import { detectorScores, roomAround, roomAt } from './deviceScores.js'

it('reads the score of each device from the warnings of the analysis, and nothing else', () => {
  const warnings = [{ code: 'experimental_detector_score', message: 'Reviewed symbol; score 0.5812 is not proof.', entity_refs: ['symbol:s1', 'wall:w1'] },
    { code: 'experimental_detector_score', message: 'No number here', entity_refs: ['symbol:s2'] }, { code: 'other', message: '; score 0.9000 x', entity_refs: ['symbol:s3'] }, { code: 'experimental_detector_score' }]
  expect(detectorScores({ candidate: { payload: { warnings } } })).toEqual({ s1: .5812 })
  expect([detectorScores(null), detectorScores({ candidate: { payload: {} } })]).toEqual([{}, {}])
})
it('finds the room around a point, also in a room with a corner cut out', () => {
  const points = list => list.map(([x, y]) => ({ x, y })), hall = { id: 'hall', name: 'Hall', boundary: points([[0, 0], [100, 0], [100, 50], [50, 50], [50, 100], [0, 100]]) }
  const store = { id: 'store', name: null, boundary: points([[0, 0], [20, 0], [20, 20], [0, 20]]) }, gone = { ...hall, id: 'gone', name: 'Old', disposition: 'rejected' }
  const rooms = [hall, store, gone]
  expect([roomAt({ x: 75, y: 25 }, rooms), roomAt({ x: 75, y: 75 }, rooms)]).toEqual(['Hall', null])
  expect(roomAround({ x: 10, y: 10 }, rooms).id).toBe('store')
  expect(roomAt({ x: 10, y: 10 }, rooms)).toBe('Hall') // A room without a name does not hide the one around it.
})
