/* @vitest-environment jsdom */
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { FURNITURE, furniturePiece } from './catalog.js'
import { FurnitureSymbol } from './FurnitureSymbol.jsx'

afterEach(cleanup)
const picture = id => render(<FurnitureSymbol piece={furniturePiece(id)} className="size-16"/>).container.firstChild

it('shows a piece around its middle, a little smaller than the picture', () => {
  for (const { id, size: [wide, deep] } of FURNITURE) {
    const [left, top, across, down] = picture(id).getAttribute('viewBox').split(' ').map(Number)
    expect(left + across / 2).toBeCloseTo(0, 3)
    expect(top + down / 2).toBeCloseTo(0, 3)
    expect(across).toBeGreaterThan(wide)
    expect(down).toBeGreaterThan(deep)
    expect(Math.max(across / wide, down / deep)).toBeLessThan(1.5)
  }
})
it('draws outlines on white, thin lines, and dashes for what is above', () => {
  const deck = [...picture('bed_double_deck').querySelectorAll('path')], sofa = [...picture('sofa').querySelectorAll('path')]
  expect(deck.map(line => line.getAttribute('fill'))).toEqual(['#ffffff', '#ffffff', 'none', 'none'])
  expect(deck.map(line => line.getAttribute('stroke-dasharray'))).toEqual([null, null, null, '4 3'])
  expect(sofa.map(line => line.getAttribute('fill'))).toEqual(['#ffffff', 'none'])
  expect(sofa.every(line => line.getAttribute('vector-effect') === 'non-scaling-stroke')).toBe(true)
})
it('is a picture beside a name, so a screen reader skips it', () => expect(picture('toilet').getAttribute('aria-hidden')).toBe('true'))
