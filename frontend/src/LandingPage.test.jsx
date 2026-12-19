/* @vitest-environment jsdom */
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LandingPage } from './App.jsx'

afterEach(cleanup)

// Panel audit A-09: the landing page describes what the app does today. Detection
// suggests devices for review (it does not place them), routing drafts runs for review,
// and the estimate covers materials only (labor arrives with T3.4).
describe('landing page copy (panel audit A-09)', () => {
  it('makes no claims beyond the current features', () => {
    const { container } = render(<LandingPage authEnabled={false} session={null}/>)
    const text = container.textContent
    for (const overstated of ['routes every wire run', 'the AI places', 'full cost estimate', 'total cost'])
      expect(text).not.toContain(overstated)
    expect(text).toContain('VED suggests outlets, switches and lights for you to review')
    expect(text).toContain('materials cost estimate')
    expect(text).toContain('labor not included')
  })
})
