import { describe, expect, it } from 'vitest'
import { isLamp, isLit, LAMPS_OFF, LAMPS_ON, lampPlaces, lampsFor, switchLamp } from './lamps.js'

const lamp = (id, x) => ({ id, position: [x, 2.5, 0] })

describe('the lamps of a plan in 3D', () => {
  it('knows a lamp from another device', () => {
    expect(['Troffer lights', 'Recessed downlight', '2x40 watts fluorescent lamp'].map(name => isLamp({ classification: { name } }))).toEqual([true, true, true])
    expect(isLamp({ presentation: { family: 'outlet' } })).toBe(false)
    expect(isLamp(undefined)).toBe(false)
  })
  it('switches one lamp or all of them, and a new lamp follows all', () => {
    const one = switchLamp(LAMPS_OFF, 'a')
    expect([isLit(one, 'a'), isLit(one, 'b'), isLit(null, 'a')]).toEqual([true, false, false])
    expect(switchLamp(one, 'a')).toEqual(LAMPS_OFF)
    const others = switchLamp(LAMPS_ON, 'a')
    expect([isLit(others, 'a'), isLit(others, 'new')]).toEqual([false, true])
  })
  it('turns the lamps on for the night, but leaves those that someone switched', () => {
    expect(lampsFor(LAMPS_OFF, true)).toBe(LAMPS_ON)
    expect(lampsFor(LAMPS_ON, false)).toBe(LAMPS_OFF)
    const chosen = switchLamp(LAMPS_OFF, 'a')
    expect(lampsFor(chosen, true)).toBe(chosen)
  })
  it('gives real light to the nearest lamps, and a lamp keeps its place while it is near', () => {
    const lamps = [lamp('a', 0), lamp('b', 5), lamp('c', 10)]
    const first = lampPlaces([null, null], lamps, [0, 0, 0])
    expect(first).toEqual(['a', 'b'])
    expect(lampPlaces(first, lamps, [10, 0, 0])).toEqual(['c', 'b'])
    expect(lampPlaces(first, [lamps[1]], [0, 0, 0])).toEqual([null, 'b'])
  })
})
