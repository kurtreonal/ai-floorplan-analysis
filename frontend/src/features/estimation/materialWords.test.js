import { expect, it } from 'vitest'
import { byBrand, isSingleWire, priceOf, unitWord } from './materialWords.js'

it('writes prices with their unit, and says when there is none', () => {
  expect([unitWord('meter'), unitWord('metres'), unitWord('piece'), unitWord()]).toEqual(['m', 'm', 'piece', 'piece'])
  expect(priceOf({ unit_price: '12.5', unit: 'meter' })).toMatch(/12\.50 per m$/)
  expect([priceOf(null), priceOf({ name: 'Box' })]).toEqual(['No price yet', 'No price yet'])
})
it('tells single wires from cables', () => {
  expect(['THHN 3.5 mm²', 'Single-core copper wire', 'NM cable 2C', undefined].map(name => isSingleWire({ name }))).toEqual([true, true, false, false])
})
it('lists choices brand by brand', () => {
  const list = byBrand([{ id: 1, name: 'A', brand: 'Zeta' }, { id: 2, name: 'B' }, { id: 3, name: 'C', brand: 'Alpha', unit_price: 1 }])
  expect(list.map(({ id, group }) => [id, group])).toEqual([['3', 'Alpha'], ['2', 'No brand'], ['1', 'Zeta']])
})
