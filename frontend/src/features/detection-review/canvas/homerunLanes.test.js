import { expect, it } from 'vitest'
import { homerunLanes, homerunWires, labelPlace, lanePoints } from './homerunLanes.js'

const wire = (id, ...points) => ({ id, origin: 'generated', source_device_id: id, points: points.map(([x, y]) => ({ x, y })) })
const PANEL = [0, 0]
// Two share the last 100 pixels to the panel. The third comes from the other side.
const one = wire('a', [100, 50], [100, 0], PANEL), two = wire('b', [200, 80], [200, 0], PANEL), alone = wire('c', [-60, 90], [-60, 0], PANEL)

it('puts homeruns beside each other only where they lie on each other', () => {
  const lanes = homerunLanes([one, two, alone])
  expect(lanes.get('a')).toEqual([{ lane: 0, count: 1 }, { lane: 0, count: 2 }])
  expect(lanes.get('b')).toEqual([{ lane: 0, count: 1 }, { lane: 1, count: 2 }])
  expect(lanes.get('c')).toEqual([{ lane: 0, count: 1 }, { lane: 0, count: 1 }])
  expect(lanePoints(one, lanes.get('a'), 1)).toEqual([{ x: 100, y: 50 }, { x: 100, y: -2.5 }, { x: 0, y: -2.5 }])
  expect(lanePoints(two, lanes.get('b'), 2)).toEqual([{ x: 200, y: 80 }, { x: 200, y: 1.25 }, { x: 0, y: 1.25 }])
  expect(lanePoints(alone, lanes.get('c'), 1)).toEqual(alone.points)
  expect(one.points[1]).toEqual({ x: 100, y: 0 }) // The wire itself stays where it is.
})

it('keeps many of them within a narrow band, and leaves a slanted piece alone', () => {
  const many = Array.from({ length: 21 }, (_, index) => wire(`w${String(index).padStart(2, '0')}`, [100, 0], PANEL)), lanes = homerunLanes(many)
  const rows = many.map(item => lanePoints(item, lanes.get(item.id), 1)[0].y)
  expect([Math.min(...rows), Math.max(...rows)]).toEqual([-15, 15])
  const slanted = wire('s', [50, 70], PANEL)
  expect(lanePoints(slanted, homerunLanes([slanted, one]).get('s'), 1)).toEqual(slanted.points)
})

it('shows a length on the longest piece that is shared the least', () => {
  expect(labelPlace(two, homerunLanes([one, two]).get('b'))).toEqual({ x: 200, y: 40 })
  expect(labelPlace(two, homerunLanes([two]).get('b'))).toEqual({ x: 100, y: 0 })
})

it('takes only live wires that leave a homerun mark', () => {
  const symbols = ['a', 'b'].map(id => ({ id, disposition: 'accepted' })), names = { a: { name: 'Homerun' }, b: { name: 'Lamp' } }
  expect(homerunWires({ symbols, wirings: [one, two, { ...one, id: 'x', disposition: 'rejected' }, { ...one, id: 'y', origin: undefined }] }, names)).toEqual([one])
})
