import { expect, it } from 'vitest'
import { leftOut, placeable, quickChoices } from './deviceChoices.js'

const legends = [{ id: 1, class_id: 1, name: 'Duplex outlet' }, { id: 2, class_id: 2, name: 'Weatherproof outlet' }, { id: 3, class_id: 3, name: 'Single switch' }, { id: 4, class_id: 4, name: 'LED downlight' }, { id: 5, class_id: 5, name: 'Panel board' }, { id: 6, class_id: 6, name: 'Smoke detector' },
  { id: 7, class_id: 7, name: 'Raceway conduit concealed in ceiling [pdf-1:p1:L10]' }, { id: 8, class_id: 8, name: 'Old outlet', is_active: false }]
const names = items => items.map(item => item.name)

it('offers only the types this kind of plan may use: no wires, and none that VED switched off', () => {
  expect(names(placeable(legends, [1, 6, 7, 8])).sort()).toEqual(['Duplex outlet', 'Smoke detector'])
})
it('keeps the outlet, switch, light, panel and smoke detector this plan uses most close by, then those someone looked up', () => {
  const choices = placeable(legends, [1, 2, 3, 4, 5, 6]), draft = { symbols: [{ symbol_legend_id: 2 }, { symbol_legend_id: 2 }, { symbol_legend_id: 1 }, { symbol_legend_id: 1, disposition: 'rejected' }, { symbol_legend_id: 1, disposition: 'rejected' }] }
  expect(names(quickChoices({ choices, draft, picked: ['6', '2'] }))).toEqual(['Weatherproof outlet', 'Single switch', 'LED downlight', 'Panel board', 'Smoke detector', 'Duplex outlet'])
})
it('puts the plain duplex outlet first when the plan has no outlet yet, and says what a type the plan leaves out needs', () => {
  const others = leftOut(legends, { 1: 'power', 2: 'power', 6: 'data', 8: 'power' })
  expect(others.map(item => [item.name, item.layout])).toEqual([['Duplex outlet', 'power'], ['Smoke detector', 'data'], ['Weatherproof outlet', 'power']])
  expect(names(quickChoices({ choices: placeable(legends, [3, 4]), others, draft: { symbols: [] }, picked: [] }))).toEqual(['Duplex outlet', 'Single switch', 'LED downlight', 'Smoke detector'])
  expect(leftOut(legends, undefined)).toEqual([])
})
