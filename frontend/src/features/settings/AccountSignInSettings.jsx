import { useEffect, useState } from 'react'
import { KeyRound, Link2, Mail } from 'lucide-react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { beginOAuthSignIn } from '../../api/auth.js'
import { Button } from '../../components/ui/button.jsx'
import { AccountDialog } from './AccountDialog.jsx'
import { PasswordFields } from './PasswordFields.jsx'

const CODE_INPUT = { name: 'code', inputMode: 'numeric', autoComplete: 'one-time-code', pattern: '[0-9]{5}', minLength: 5, maxLength: 5, required: true, autoFocus: true }

// Sign-in settings. Changing the password or email needs a code sent by email, never the old password.
export function AccountSignInSettings() {
  const [methods, setMethods] = useState(null)
  const [editing, setEditing] = useState(null) // password | email | google
  const [challenge, setChallenge] = useState(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  useEffect(() => { const c = new AbortController(); workflowRequest('/auth/methods', { signal: c.signal }).then(setMethods).catch(e => { if (e.name !== 'AbortError') setError(e.message) }); return () => c.abort() }, [])

  async function run(action) {
    setBusy(true); setError('')
    try { await action() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  function open(value) { setError(''); setNotice(''); setChallenge(null); setEditing(value) }
  function close() { setEditing(null); setChallenge(null); setError('') }
  const sendPasswordCode = () => run(async () => setChallenge(await workflowRequest('/auth/password-code', { method: 'POST' })))

  function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    run(async () => {
      if (editing === 'password') {
        await workflowRequest('/auth/credentials', { method: 'PUT', body: { username: values.username, password: values.password, confirm_password: values.confirm_password, challenge_id: challenge.challenge_id, code: values.code } })
        setMethods(current => ({ ...current, username: values.username })); close(); setNotice('Password changed. Your other sessions were signed out.')
      } else if (editing === 'email' && !challenge) {
        setChallenge(await workflowRequest('/auth/emails', { method: 'POST', body: { email: values.email } }))
      } else if (editing === 'email') {
        const result = await workflowRequest('/auth/verify-code', { method: 'POST', body: { challenge_id: challenge.challenge_id, code: values.code } })
        setMethods(current => ({ ...current, email: result.email })); close(); setNotice('Email changed. Codes now go to the new address.')
      } else if (methods.google_linked) {
        await workflowRequest('/auth/link-google', { method: 'DELETE' })
        setMethods(current => ({ ...current, google_linked: false })); close(); setNotice('Google disconnected. Sign in with your password.')
      } else {
        await workflowRequest('/auth/link-google', { method: 'POST' }); beginOAuthSignIn()
      }
    })
  }

  const noEmail = methods && !methods.email
  const titles = { password: methods?.username ? 'Change password' : 'Set password', email: 'Change email', google: methods?.google_linked ? 'Google sign-in' : 'Connect Google' }
  const descriptions = {
    password: challenge ? `Enter the code sent to ${challenge.destination}, then choose a new password (at least 8 characters).` : noEmail ? 'Your account has no email address, so a code cannot be sent. Ask Admin to add one.' : `We will email a 5-digit code to ${methods?.email}. You do not need your current password.`,
    email: challenge ? `Enter the code sent to ${challenge.destination}.` : 'We will email a code to the new address to confirm it.',
    google: methods?.google_linked ? 'You can disconnect Google. Your VED account and projects stay.' : 'Choose your Google account in the Google window.',
  }
  const submitLabel = editing === 'password' ? 'Change password' : editing === 'email' ? (challenge ? 'Verify email' : 'Send code') : methods?.google_linked ? 'Disconnect Google' : 'Continue to Google'

  return <section className="account-methods" aria-labelledby="signin-methods-title"><h2 id="signin-methods-title">Sign-in methods</h2>
    <p>Sign in with your email or username and password, or with Google.</p>
    {!methods && !error && <p role="status">Loading sign-in methods…</p>}
    {methods && <div className="account-method-list">
      <div className="account-method-row"><Mail size={22} aria-hidden="true"/><div><strong>Email</strong><p>{methods.email || 'No email address'}</p><small className="account-secondary">Password codes are sent here.</small></div><Button variant="outline" onClick={() => open('email')}>Change email</Button></div>
      <div className="account-method-row"><KeyRound size={22} aria-hidden="true"/><div><strong>Password</strong><p>{methods.username ? `Username · ${methods.username}` : 'Not set'}</p></div><Button variant="outline" onClick={() => open('password')}>{titles.password}</Button></div>
      <div className="account-method-row"><Link2 size={22} aria-hidden="true"/><div><strong>Google</strong><p>{methods.google_linked ? 'Connected' : 'Not connected'}</p></div><Button variant="outline" onClick={() => open('google')}>{methods.google_linked ? 'Manage Google' : 'Connect Google'}</Button></div>
      {!methods.email_delivery && <p className="account-warning">Email is not set up on this server, so codes cannot be sent. Ask Admin.</p>}
    </div>}
    {notice && <p className="account-notice" role="status">{notice}</p>}{error && !editing && <p role="alert">{error}</p>}
    {editing && <AccountDialog busy={busy} onClose={close} title={titles[editing]} description={descriptions[editing]}>
      {editing === 'password' && !challenge
        ? <div className="account-form">{error && <p role="alert">{error}</p>}<footer className="account-actions"><Button variant="outline" type="button" onClick={close} disabled={busy}>Cancel</Button><Button type="button" onClick={sendPasswordCode} disabled={busy || noEmail || !methods.email_delivery}>{busy ? 'Sending…' : 'Send code'}</Button></footer></div>
        : <form className="account-form" onSubmit={submit}>
          {editing === 'password' && <>
            <label>5-digit code<input {...CODE_INPUT}/></label>
            <label>Username<input name="username" defaultValue={methods.username || ''} required minLength={3} maxLength={80} pattern="[A-Za-z0-9._@+\-]+" autoComplete="username"/></label>
            <PasswordFields passwordLabel="New password" confirmLabel="Confirm new password" disabled={busy}/>
            <Button variant="ghost" size="sm" className="justify-self-start underline underline-offset-3" disabled={busy} onClick={sendPasswordCode}>Send another code</Button>
          </>}
          {editing === 'email' && (challenge ? <label>5-digit code<input {...CODE_INPUT}/></label>
            : <label>New email address<input name="email" type="email" required maxLength={254} defaultValue={methods.email || ''} autoComplete="email"/></label>)}
          {editing === 'google' && methods.google_linked && <p className="account-warning">{methods.username ? 'Disconnecting signs out your other sessions. Your password still works.' : 'Set a password first so you do not lose access.'}</p>}
          {error && <p role="alert">{error}</p>}
          <footer className="account-actions"><Button variant="outline" type="button" onClick={close} disabled={busy}>Cancel</Button><Button type="submit" disabled={busy || (editing === 'email' && !challenge && !methods.email_delivery) || (editing === 'google' && methods.google_linked && !methods.username)}>{busy ? 'Please wait…' : submitLabel}</Button></footer>
        </form>}
    </AccountDialog>}
  </section>
}
