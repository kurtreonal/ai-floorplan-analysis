import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'

const when = value => { const date = new Date(value); return Number.isNaN(date.getTime()) ? '' : date.toLocaleString() }

// Google sign-up requests (T2.1). Activating creates a Client account linked to that
// Google identity; rejecting keeps the Google account unable to sign in.
export function SignupRequests() {
  const [requests, setRequests] = useState(null), [busy, setBusy] = useState(null), [error, setError] = useState('')
  useEffect(() => {
    const c = new AbortController()
    workflowRequest('/admin/signup-requests', { signal: c.signal }).then(setRequests).catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => c.abort()
  }, [])
  async function review(request, action) {
    setBusy(request.id); setError('')
    try {
      await workflowRequest(`/admin/signup-requests/${request.id}/${action}`, { method: 'POST' })
      setRequests(current => current.map(item => item.id === request.id ? { ...item, status: action === 'activate' ? 'activated' : 'rejected' } : item))
      if (action === 'activate') window.dispatchEvent(new Event('ved:accounts-changed'))
    } catch (e) { setError(e.message) } finally { setBusy(null) }
  }
  const pending = (requests || []).filter(item => item.status === 'pending')
  if (!requests && !error) return null
  return <section className="account-signup-requests" aria-labelledby="signup-requests-title">
    <h3 id="signup-requests-title">Sign-up requests{pending.length ? ` (${pending.length})` : ''}</h3>
    <p>People who signed in with Google but have no VED account. Activate to create a Client account; they can set a password later with “Forgot password”.</p>
    {error && <p role="alert">{error}</p>}
    {!pending.length ? <p className="account-secondary">No pending sign-up requests.</p>
      : <ul className="account-email-list">{pending.map(item => <li key={item.id}>
          <div><strong>{item.name || item.email || 'Google user'}</strong><small className="account-secondary">{item.email || 'No email shared'} · last tried {when(item.last_seen_at)}</small></div>
          <div className="account-actions">
            <Button aria-label={`Activate ${item.name || item.email || 'request'}`} disabled={busy !== null} onClick={() => review(item, 'activate')}>{busy === item.id ? 'Saving…' : 'Activate'}</Button>
            <Button aria-label={`Reject ${item.name || item.email || 'request'}`} variant="outline" disabled={busy !== null} onClick={() => review(item, 'reject')}>Reject</Button>
          </div>
        </li>)}</ul>}
  </section>
}
