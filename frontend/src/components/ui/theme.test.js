import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ICON_PATHS } from './iconPaths.js'

const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8')

function colors(start) {
  const from = css.indexOf(start)
  const block = css.slice(css.indexOf('{', from), css.indexOf('}', from))
  return Object.fromEntries([...block.matchAll(/--ved-([a-z-]+):\s*(#[0-9A-F]{6})/gi)].map(([, name, value]) => [name, value]))
}
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

describe.each([['light', ':root,\n[data-theme="light"]'], ['dark', '[data-theme="dark"] {\n']])('%s theme', (name, start) => {
  const theme = colors(start.replace(/\n/g, css.includes('\r\n') ? '\r\n' : '\n'))
  it.each([
    ['ink', 'background'], ['ink', 'popover'], ['ink', 'cream'], ['ink', 'cream-deep'], ['on-ink', 'ink'], ['on-ink', 'ink-hover'],
    ['muted', 'background'], ['muted', 'popover'], ['muted', 'cream'], ['muted-strong', 'cream-deep'],
    ['brown', 'orange-soft'], ['green', 'green-soft'], ['red', 'red-soft'], ['red', 'background'],
    ['ink', 'orange-soft'], ['ink', 'green-soft'], ['ink', 'red-soft'],
  ])('shows %s text on %s clearly (4.5 to 1)', (text, surface) => {
    expect(contrast(theme[text], theme[surface])).toBeGreaterThanOrEqual(4.5)
  })
  it('shows the edge of a field clearly (3 to 1) and black text on orange', () => {
    expect(contrast(theme.edge, theme.background)).toBeGreaterThanOrEqual(3)
    expect(contrast('#151515', theme.orange)).toBeGreaterThanOrEqual(4.5)
    expect(contrast('#151515', theme['orange-hover'])).toBeGreaterThanOrEqual(4.5)
  })
})

it('has a drawing for every icon name used in the app', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const used = readdirSync(root, { recursive: true }).filter(file => /\.jsx$/.test(file) && !/\.test\.jsx$/.test(file))
    .flatMap(file => [...readFileSync(root + file, 'utf8').matchAll(/<Icon\b[^>]*?\bname="([^"]+)"/g)].map(match => match[1]))
  expect(used.length).toBeGreaterThan(0)
  expect(used.filter(name => !ICON_PATHS[name])).toEqual([])
})
