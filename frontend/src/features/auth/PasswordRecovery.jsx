import { useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { PasswordFields } from '../settings/PasswordFields.jsx'

// Forgot password: send a code to the account email, enter it, choose a new password.
export function PasswordRecovery({ identifier = '', onCancel, onComplete }) {
  const [stage, setStage] = useState('request') // request | code | password
  const [challenge, setChallenge] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('')
    const data = Object.fromEntries(new FormData(event.currentTarget))
    try {
      if (stage === 'request') {
        setChallenge(await workflowRequest('/auth/recover', { method: 'POST', body: { identifier: data.identifier } })); setStage('code')
      } else if (stage === 'code') {
        await workflowRequest('/auth/verify-code', { method: 'POST', body: { challenge_id: challenge.challenge_id, code: data.code } }); setStage('password')
      } else {
        await workflowRequest('/auth/reset-password', { method: 'POST', body: { password: data.password, confirm_password: data.confirm_password } }); onComplete()
      }
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return <form className="signin-password-form" onSubmit={submit} key={stage}>
    {stage === 'request' && <label className="studio-field">Email or username<input name="identifier" defaultValue={identifier} required autoFocus autoComplete="username" minLength={3} maxLength={254} autoCapitalize="none" spellCheck={false}/></label>}
    {stage === 'code' && <>
      <p className="signin-access-note">If the account exists, we emailed a 5-digit code to the address on it. Check your inbox and spam folder. The code expires in 5 minutes.</p>
      <label className="studio-field">5-digit code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{5}" minLength={5} maxLength={5} required autoFocus/></label>
      <button className="signin-switch" type="button" disabled={busy} onClick={() => setStage('request')}>Send another code</button>
    </>}
    {stage === 'password' && <PasswordFields passwordLabel="New password" confirmLabel="Confirm new password" disabled={busy}/>}
    {error && <p role="alert">{error}</p>}
    <button className="btn btn-accent auth-primary" disabled={busy}>{busy ? 'Please wait…' : stage === 'request' ? 'Send code' : stage === 'code' ? 'Verify code' : 'Change password'}</button>
    <button className="signin-switch" type="button" onClick={onCancel} disabled={busy}>Back to sign-in</button>
  </form>
}
