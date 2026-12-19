/* @vitest-environment jsdom */

import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchCurrentUser } from '../../api/auth.js'
import { useAuthSession } from './useAuthSession.js'

vi.mock('../../api/auth.js', () => ({ fetchCurrentUser: vi.fn(), endLocalSession: vi.fn() }))

const USER = { id: 7, display_name: 'Synthetic Designer', role: 'DESIGNER' }

afterEach(() => vi.clearAllMocks())

describe('useAuthSession.signedIn (A-11)', () => {
  it('becomes authenticated at once with the user the sign-in returned', async () => {
    fetchCurrentUser.mockResolvedValueOnce(null)
    const { result } = renderHook(() => useAuthSession())
    await waitFor(() => expect(result.current.status).toBe('unauthenticated'))
    act(() => result.current.signedIn(USER))
    expect(result.current.status).toBe('authenticated')
    expect(result.current.user).toEqual(USER)
    expect(fetchCurrentUser).toHaveBeenCalledTimes(1)  // no extra /me round trip
  })

  it('is not overwritten by a session restore that was still in flight', async () => {
    let answer
    fetchCurrentUser.mockImplementationOnce(({ signal }) => new Promise((resolve, reject) => {
      answer = resolve
      signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
    }))
    const { result } = renderHook(() => useAuthSession())
    expect(result.current.status).toBe('loading')
    act(() => result.current.signedIn(USER))
    await act(async () => { answer(null) })  // a stale "not signed in" answer arrives late
    expect(result.current.status).toBe('authenticated')
    expect(result.current.user).toEqual(USER)
  })
})
