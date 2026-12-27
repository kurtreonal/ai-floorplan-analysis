/* @vitest-environment jsdom */
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { StudioQuality } from './StudioQuality.jsx'

const seen = vi.hoisted(() => ({ frame: null, setDpr: null }))
vi.mock('@react-three/fiber', () => ({ useFrame: run => { seen.frame = run }, useThree: () => ({ setDpr: seen.setDpr, gl: { domElement: { setAttribute() {} } } }) }))
afterEach(cleanup)
const run = (fps, frames = 90) => { for (let i = 0; i < frames; i++) seen.frame(null, 1 / fps) }

it('puts the furniture away first on a slow computer, and only then draws less sharply', () => {
  seen.setDpr = vi.fn()
  const slow = vi.fn(), { rerender } = render(<StudioQuality onSlow={slow}/>)
  run(60); expect(slow).not.toHaveBeenCalled()
  run(20); expect(slow).toHaveBeenCalledOnce(); expect(seen.setDpr).not.toHaveBeenCalled()
  rerender(<StudioQuality/>)
  run(20); expect(seen.setDpr).toHaveBeenCalledExactlyOnceWith(1)
  run(20); expect(slow).toHaveBeenCalledOnce(); expect(seen.setDpr).toHaveBeenCalledOnce()
})
it('draws less sharply at once when there is no furniture', () => {
  seen.setDpr = vi.fn()
  render(<StudioQuality/>); run(20)
  expect(seen.setDpr).toHaveBeenCalledOnce()
})
