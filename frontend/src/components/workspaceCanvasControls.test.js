import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The older pages (Detection review, Layout editor, 3D page) still take their colors from here.
const css = readFileSync(new URL('./workspace.css', import.meta.url), 'utf8')

describe('colors of the older pages (A-12)', () => {
  it('pairs --white and --text-primary as card surface and text in both themes', () => {
    expect(css).toMatch(/--white:\s*var\(--surface-card\)/)
    // Both come from the theme, whose light and dark pairs ui/theme.test.js checks.
    expect(css).toMatch(/--surface-card:\s*var\(--ved-background\)/)
    expect(css).toMatch(/--text-primary:\s*var\(--ved-ink\)/)
  })
})
