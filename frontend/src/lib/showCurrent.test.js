// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { showCurrent } from './showCurrent.js'

const at = (left, width) => () => ({ left, width })
function row(html) { const nav = document.createElement('nav'); nav.innerHTML = html; nav.getBoundingClientRect = at(10, 300); return nav }

it('puts the open link of a sideways row in the middle, and does not move the page', () => {
  const nav = row('<a>One</a><a aria-current="page">Two</a>'), scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  nav.querySelector('[aria-current]').getBoundingClientRect = at(410, 100)
  showCurrent(nav)
  expect(nav.scrollLeft).toBe(300) // The link is now at 110, with 100 free on both sides.
  expect(scroll).not.toHaveBeenCalled()
})

it('leaves a row without an open link alone', () => {
  const nav = row('<a>One</a>')
  showCurrent(nav); showCurrent(null)
  expect(nav.scrollLeft).toBe(0)
})
