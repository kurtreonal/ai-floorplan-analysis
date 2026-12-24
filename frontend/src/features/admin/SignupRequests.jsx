import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'

const when = value => { const date = new Date(value); return Number.isNaN(date.getTime()) ? '' : date.toLocaleString() }

// People who asked for an account, with Google (T2.1) or with the register form (U3).
// Activating creates a Client account and emails its owner; rejecting keeps that Google
// account or email address out.
export function SignupRequests() {
  const [requests, setRequests] = useState(null), [busy, setBusy] = useState(null), [error, setError] = useState(''), [notice, setNotice] = useState('')
  useEffect(() => {
    const c = new AbortController()
    workflowRequest('/admin/signup-requests', { signal: c.signal }).then(setRequests).catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => c.abort()
  }, [])
  async function review(request, action) {
    setBusy(request.id); setError(''); setNotice('')
    try {
      const result = await workflowRequest(`/admin/signup-requests/${request.id}/${action}`, { method: 'POST' })
      setRequests(current => current.map(item => item.id === request.id ? { ...item, status: action === 'activate' ? 'activated' : 'rejected' } : item))
      if (action === 'activate') {
        setNotice(result.emailed ? `The account is open. We emailed ${request.email}.` : `The account is open, but no email was sent. Tell ${request.name || request.email || 'the client'} that they can sign in.`)
        window.dispatchEvent(new Event('ved:accounts-changed'))
      }
    } catch (e) { setError(e.message) } finally { setBusy(null) }
  }
  const pending = (requests || []).filter(item => item.status === 'pending')
  if (!requests && !error) return null
  return <section className="account-signup-requests" aria-labelledby="signup-requests-title">
    <h3 id="signup-requests-title">Sign-up requests{pending.length ? ` (${pending.length})` : ''}</h3>
    <p>People who registered, or signed in with Google, and have no VED account yet. Activate to open a Client account. They get an email when it is open.</p>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {!pending.length ? <p className="account-secondary">No pending sign-up requests.</p>
      : <ul className="account-email-list">{pending.map(item => <li key={item.id}>
          <div><strong>{item.name || item.email || 'Google user'}</strong><small className="account-secondary">{[item.email || 'No email shared', item.phone_number, item.location].filter(Boolean).join(' · ')}</small>
            <small className="account-secondary">{item.source === 'form' ? 'Registered' : 'Google, last tried'} {when(item.last_seen_at)}</small></div>
          <div className="account-actions">
            <Button aria-label={`Activate ${item.name || item.email || 'request'}`} disabled={busy !== null} onClick={() => review(item, 'activate')}>{busy === item.id ? 'Saving…' : 'Activate'}</Button>
            <Button aria-label={`Reject ${item.name || item.email || 'request'}`} variant="outline" disabled={busy !== null} onClick={() => review(item, 'reject')}>Reject</Button>
          </div>
        </li>)}</ul>}
  </section>
}
