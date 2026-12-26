/* @vitest-environment jsdom */
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('../../../api/demoInterpretation.js', () => ({ saveWorkingCopy: vi.fn(), discardWorkingCopy: vi.fn() }))
import { discardWorkingCopy, saveWorkingCopy } from '../../../api/demoInterpretation.js'
import { usableCopy, useAutoSave } from './useAutoSave.js'

const plan = name => ({ walls: [], rooms: [], symbols: [{ id: name }], wirings: [], openings: [] })
const wait = time => act(() => vi.advanceTimersByTimeAsync(time))
const saved = plan('saved')
function start(version = 0, shown = saved) {
  const hook = renderHook(props => useAutoSave({ floorPlanId: 3, processingJobId: 4, runId: 'run', base: 2, enabled: true, ...props }), { initialProps: { draft: shown, unsaved: shown !== saved } })
  act(() => hook.result.current.begin(shown, version))
  return hook
}
const asksBeforeLeaving = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

beforeEach(() => {
  vi.useFakeTimers()
  saveWorkingCopy.mockReset().mockImplementation(async (id, body) => ({ version: body.expected_version + 1 }))
  discardWorkingCopy.mockReset().mockResolvedValue(null)
})
afterEach(() => { cleanup(); vi.useRealTimers() })

it('keeps a change a moment after it, once, and only the last of several quick ones', async () => {
  const hook = start()
  await wait(5000)
  expect(saveWorkingCopy).not.toHaveBeenCalled()
  hook.rerender({ draft: plan('a'), unsaved: true }); await wait(300)
  const last = plan('b'); hook.rerender({ draft: last, unsaved: true })
  expect(asksBeforeLeaving()).toBe(true)
  await wait(1000)
  expect(saveWorkingCopy.mock.calls).toEqual([[3, { candidate_run_id: 'run', base_revision_number: 2, expected_version: 0, draft: last }]])
  expect(hook.result.current.kept.status).toBe('kept')
  expect(asksBeforeLeaving()).toBe(false)
  hook.rerender({ draft: plan('c'), unsaved: true }); await wait(1000)
  expect(saveWorkingCopy.mock.lastCall[1].expected_version).toBe(1)
})
it('removes the copy when everything is undone, and starts again from nothing after a save', async () => {
  const hook = start(6, plan('restored'))
  hook.rerender({ draft: saved, unsaved: false }); await wait(1000)
  expect(discardWorkingCopy).toHaveBeenCalledWith(3, { processingJobId: 4, version: 6 })
  hook.rerender({ draft: plan('a'), unsaved: true })
  await act(() => hook.result.current.hold())
  await wait(5000)
  expect(saveWorkingCopy).not.toHaveBeenCalled() // The plan itself is being saved.
  const next = plan('saved again')
  act(() => hook.result.current.begin(next)); hook.rerender({ draft: next, unsaved: false }); await wait(1000)
  expect(saveWorkingCopy).not.toHaveBeenCalled()
  expect(hook.result.current.kept.status).toBe('idle')
})
it('says so and tries again when the server cannot be reached, and asks before the page closes', async () => {
  saveWorkingCopy.mockRejectedValueOnce(new Error('offline'))
  const hook = start()
  hook.rerender({ draft: plan('a'), unsaved: true }); await wait(1000)
  expect(hook.result.current.kept.status).toBe('failed')
  expect(asksBeforeLeaving()).toBe(true)
  await wait(5500)
  expect(hook.result.current.kept.status).toBe('kept')
})
it('stops when another window has newer changes, instead of writing over them', async () => {
  saveWorkingCopy.mockRejectedValue(Object.assign(new Error('elsewhere'), { status: 409 }))
  const hook = start()
  hook.rerender({ draft: plan('a'), unsaved: true }); await wait(1000)
  hook.rerender({ draft: plan('b'), unsaved: true }); await wait(20000)
  expect(saveWorkingCopy).toHaveBeenCalledOnce()
  expect(hook.result.current.kept.status).toBe('elsewhere')
})
it('sends the last change at once when the editor closes', async () => {
  const hook = start(), last = plan('a')
  hook.rerender({ draft: last, unsaved: true })
  hook.unmount(); await wait(0)
  expect(saveWorkingCopy.mock.lastCall[1].draft).toBe(last)
})
it('opens only a copy that is whole', () => {
  expect(usableCopy({ version: 1, draft: plan('a') })).toBe(true)
  expect([null, { version: 1 }, { version: 1, draft: { walls: [] } }].map(usableCopy)).toEqual([false, false, false])
})
