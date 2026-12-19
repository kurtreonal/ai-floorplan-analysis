import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Panel audit A-12: the plan canvas card is always white (detectionReview.css), while the
// zoom buttons take the theme's text colour. In the dark theme that put near-white text on
// white in the Client's published layout. The zoom bar must carry the themed surface.
const css = readFileSync(new URL('./workspace.css', import.meta.url), 'utf8')

function declarations(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`))
  return match ? match[1] : null
}

describe('canvas zoom bar contrast (A-12)', () => {
  it('gives the zoom bar the themed surface behind the themed button text', () => {
    const bar = declarations('.studio-preferences-root .demo-canvas-viewport-controls')
    expect(bar).toMatch(/background:\s*var\(--white\)/)
    expect(bar).toMatch(/color:\s*var\(--text-primary\)/)
    const button = declarations('.studio-preferences-root .btn-canvas-mini')
    expect(button).toMatch(/background:\s*transparent/)
    expect(button).toMatch(/color:\s*var\(--text-primary\)/)
  })

  it('pairs --white and --text-primary as card surface and text in both themes', () => {
    expect(css).toMatch(/--white:\s*var\(--surface-card\)/)
    const dark = css.slice(css.indexOf('.studio-preferences-root[data-theme="dark"]'))
    expect(dark).toMatch(/--surface-card:\s*var\(--slate-card\)/)
    expect(dark).toMatch(/--text-primary:\s*var\(--mist-primary\)/)
  })
})
