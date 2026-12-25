/* @vitest-environment jsdom */
import { afterEach, expect, it, vi } from 'vitest'
import { deviceSign, lightPool, nameSign } from './planMarks.js'

afterEach(() => vi.restoreAllMocks())
it('draws nothing where the browser cannot draw', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  expect([deviceSign('outlet'), nameSign('Kitchen'), lightPool()]).toEqual([null, null, null])
})
it('draws each sign once and uses it for every device of its kind', () => {
  const words = [], c = new Proxy({ measureText: text => ({ width: text.length * 9 }), fillText: text => words.push(text), createRadialGradient: () => ({ addColorStop() {} }) }, { get: (own, key) => own[key] ?? (() => {}), set: () => true })
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(c)
  const sign = deviceSign('outlet')
  expect(deviceSign('outlet')).toBe(sign)
  expect(context).toHaveBeenCalledOnce()
  expect(deviceSign('outlet', 'selected')).not.toBe(sign)
  expect(deviceSign('something new')).toBe(deviceSign('unknown'))
  expect(words).toEqual([])
  deviceSign('switch', 'ask')
  expect(words).toEqual(['?'])
  expect(nameSign('Kitchen')).toMatchObject({ width: 77, height: 28 })
  expect(nameSign('A room with a very long name on this plan').width).toBe(260)
  expect(words.slice(1)).toEqual(['Kitchen', 'A room with a very long name on this plan'])
  expect(lightPool()).toBe(lightPool())
})
