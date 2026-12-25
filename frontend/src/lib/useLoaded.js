import { useCallback, useEffect, useRef, useState } from 'react'

const STALE = 60000

/** Loads the data of a page, and again when someone comes back to it after a minute. What is on
 *  screen stays until the new answer is in. `load` gets a signal and must stay the same function. */
export function useLoaded(load) {
  const [result, setResult] = useState({ data: null, state: 'loading' })
  const request = useRef(null), started = useRef(0)
  const reload = useCallback(async () => {
    request.current?.abort()
    const { signal } = request.current = new AbortController()
    started.current = Date.now()
    try {
      const data = await load(signal)
      if (!signal.aborted) setResult({ data, state: 'ready' })
    } catch (failure) {
      if (signal.aborted) return
      if (failure.status === 401) { window.location.replace('#/signin?reason=session-expired'); return }
      setResult(current => current.data ? current : { data: null, state: 'error' })
    }
  }, [load])
  useEffect(() => {
    reload()
    const again = () => { if (!document.hidden && Date.now() - started.current > STALE) reload() }
    for (const event of ['focus', 'visibilitychange']) window.addEventListener(event, again)
    return () => { request.current?.abort(); for (const event of ['focus', 'visibilitychange']) window.removeEventListener(event, again) }
  }, [reload])
  const retry = useCallback(() => { setResult({ data: null, state: 'loading' }); reload() }, [reload])
  return { ...result, retry, reload }
}
