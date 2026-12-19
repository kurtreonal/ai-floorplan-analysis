import { useCallback, useEffect, useRef, useState } from 'react'

import { endLocalSession, fetchCurrentUser } from '../../api/auth.js'


const DISABLED_SESSION = {
  status: 'unauthenticated',
  user: null,
}


export function useAuthSession({ enabled = true } = {}) {
  const [refreshKey, setRefreshKey] = useState(0)
  const [session, setSession] = useState({
    status: 'loading',
    user: null,
  })
  const [signOutState, setSignOutState] = useState({
    isSigningOut: false,
    error: null,
  })
  const restoring = useRef(null)

  useEffect(() => {
    if (!enabled) {
      return undefined
    }

    const controller = new AbortController()
    restoring.current = controller

    async function restoreSession() {
      setSession({ status: 'loading', user: null })

      try {
        const user = await fetchCurrentUser({ signal: controller.signal })
        setSession({
          status: user ? 'authenticated' : 'unauthenticated',
          user,
        })
      } catch (error) {
        if (error.name !== 'AbortError') {
          setSession({ status: 'error', user: null })
        }
      }
    }

    restoreSession()
    return () => controller.abort()
  }, [enabled, refreshKey])

  const retry = useCallback(() => {
    setRefreshKey((currentKey) => currentKey + 1)
  }, [])

  // A password sign-in already returns the current user. Use it at once, so the
  // protected app never sees the stale "unauthenticated" state and redirects back to
  // sign-in (panel audit A-11). A restore still in flight must not overwrite it.
  const signedIn = useCallback((user) => {
    restoring.current?.abort()
    setSession({ status: 'authenticated', user })
  }, [])

  const signOut = useCallback(async () => {
    setSignOutState({ isSigningOut: true, error: null })

    try {
      await endLocalSession()
      setSession({ status: 'unauthenticated', user: null })
      setSignOutState({ isSigningOut: false, error: null })
      window.location.replace('#/signin')
    } catch {
      setSignOutState({
        isSigningOut: false,
        error: 'We couldn’t sign you out. Please try again.',
      })
    }
  }, [])

  return {
    ...(enabled ? session : DISABLED_SESSION),
    ...signOutState,
    retry,
    signedIn,
    signOut,
  }
}
