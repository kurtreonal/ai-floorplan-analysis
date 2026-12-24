import { useCallback, useState } from 'react'

/** Runs one request at a time and keeps what went wrong. `run` answers true when it worked. */
export function useSend() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const run = useCallback(async request => {
    setBusy(true); setError('')
    try { await request(); return true } catch (problem) { setError(problem.message || 'That did not work. Try again.'); return false } finally { setBusy(false) }
  }, [])
  return { busy, error, setError, run }
}
