import { useState } from 'react'
import { ArrowLeft, ArrowRight, ShieldCheck, UserRound } from 'lucide-react'

import { beginOAuthSignIn } from '../../api/auth.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import vedLogo from '../../assets/ved-logo.png'
import { PasswordRecovery } from './PasswordRecovery.jsx'
import './signIn.css'

function authErrorReason() {
  const query = window.location.hash.split('?')[1]
  if (!query) return null
  const parameters = new URLSearchParams(query)
  return parameters.get('auth_error') || (parameters.has('error') ? 'failed' : null)
}

// Google-style sign-in: 1. email or username, 2. password (or forgot password), or Google.
export function SignInPage({ session }) {
  const [step, setStep] = useState('identifier') // identifier | password | recover
  const [identifier, setIdentifier] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const authReason = authErrorReason()
  const isAuthenticated = session.status === 'authenticated'
  const hasError = Boolean(authReason) || session.status === 'error' || Boolean(session.error)

  function next(event) {
    event.preventDefault()
    setIdentifier(new FormData(event.currentTarget).get('identifier').trim())
    setError(''); setStep('password')
  }
  async function signIn(event) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const user = await workflowRequest('/auth/password-login', { method: 'POST', body: { username: identifier, password: new FormData(event.currentTarget).get('password') } })
      // Hand the signed-in user to the session before leaving, so #/app opens at once (A-11).
      session.signedIn(user); window.location.replace('#/app')
    } catch (e) { setError(e.message); setBusy(false) }
  }
  function google() { setBusy(true); beginOAuthSignIn() }
  function back() { setStep('identifier'); setError(''); setNotice('') }

  return (
    <main className="auth-shell auth-signin-shell">
      <a className="auth-brand" href="#/" aria-label="Return to VED home">
        <img src={vedLogo} alt="VED Electrical Services" />
        <span aria-hidden="true">VED <span>Electrical Services</span></span>
      </a>

      <section className="auth-card auth-signin-card" aria-labelledby="sign-in-title">
        <h1 id="sign-in-title">{isAuthenticated ? 'Welcome back' : step === 'recover' ? 'Reset your password' : 'Sign in to VED'}</h1>
        <p className="auth-intro">{isAuthenticated ? 'Pick up where you left off.' : step === 'recover' ? 'We will email a code to the address on your account.' : 'Use your email or username.'}</p>

        {hasError && (
          <div className={`auth-message${authReason === 'account-pending' ? '' : ' auth-message-error'}`} role={authReason === 'account-pending' ? 'status' : 'alert'}>
            {authReason === 'account-pending' ? 'Thanks for signing up. VED Admin will review your request; you can sign in with Google once your account is activated. Already have a VED account? Sign in with your password, then connect Google in User settings.'
              : authReason === 'account-not-provisioned' ? 'This Google account cannot sign in to VED. Sign in with your email or username, or contact VED Admin.'
              : session.status === 'error' ? 'The sign-in service is temporarily unavailable. Try again in a moment.'
                // A failed sign-out keeps the session; never present it as a sign-in failure.
                : isAuthenticated && session.error ? 'We couldn’t sign you out. Please try again.'
                  : 'Google sign-in did not finish. Try again or use your password.'}
          </div>
        )}
        {session.status === 'error' && session.retry && (
          // Rechecks the existing session only; it never starts a new OAuth request.
          <button className="btn btn-outline-dark" type="button" onClick={session.retry}>Try again</button>
        )}
        {session.status === 'loading' && (
          <div className="auth-message" role="status"><span className="auth-spinner" aria-hidden="true" />Checking your session…</div>
        )}
        {notice && <p className="auth-message" role="status">{notice}</p>}

        {isAuthenticated ? (
          <>
            <div className="signin-account">
              <span className="signin-account-icon"><UserRound size={20} aria-hidden="true" /></span>
              <div className="signin-account-identity"><span>Signed in as</span><strong>{session.user.display_name || session.user.email || 'a VED user'}</strong></div>
              <button className="signin-switch" type="button" disabled={session.isSigningOut} onClick={session.signOut}>{session.isSigningOut ? 'Signing out…' : 'Switch account'}</button>
            </div>
            <a className="btn btn-accent auth-primary" href="#/app">Open workspace <ArrowRight size={18} aria-hidden="true" /></a>
          </>
        ) : session.status === 'loading' ? null : step === 'recover' ? (
          <PasswordRecovery identifier={identifier} onCancel={() => setStep('password')}
            onComplete={() => { setStep('password'); setNotice('Password changed. Sign in with your new password.') }} />
        ) : step === 'password' ? (
          <form className="signin-password-form" onSubmit={signIn}>
            <div className="signin-account">
              <span className="signin-account-icon"><UserRound size={20} aria-hidden="true" /></span>
              <div className="signin-account-identity"><span>Signing in as</span><strong>{identifier}</strong></div>
              <button className="signin-switch" type="button" onClick={back} disabled={busy}>Change</button>
            </div>
            <label className="studio-field">Password<input name="password" type="password" required autoFocus autoComplete="current-password" maxLength={256} /></label>
            {error && <p role="alert">{error}</p>}
            <button className="btn btn-accent auth-primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
            <button className="signin-switch" type="button" disabled={busy} onClick={() => { setError(''); setNotice(''); setStep('recover') }}>Forgot password?</button>
          </form>
        ) : (
          <div>
            <form className="signin-password-form" onSubmit={next}>
              <label className="studio-field">Email or username<input name="identifier" defaultValue={identifier} required autoFocus autoComplete="username" minLength={3} maxLength={254} autoCapitalize="none" spellCheck={false} /></label>
              <button className="btn btn-accent auth-primary" type="submit">Next <ArrowRight size={18} aria-hidden="true" /></button>
            </form>
            <div className="signin-method-divider"><span>or</span></div>
            <button className="btn signin-google" type="button" disabled={busy} onClick={google}>
              {busy ? 'Connecting…' : 'Sign in with Google'}
              {!busy && <ArrowRight size={18} aria-hidden="true" />}
            </button>
            <p className="signin-access-note">New here? Sign in with Google to request a Client account; VED Admin activates it. Existing users can connect Google in User settings.</p>
          </div>
        )}

        <footer className="signin-footer">
          {step === 'identifier' || isAuthenticated
            ? <a className="auth-home-link" href="#/"><ArrowLeft size={14} aria-hidden="true" /> Back to home</a>
            : <button className="auth-home-link signin-switch" type="button" onClick={back}><ArrowLeft size={14} aria-hidden="true" /> Back</button>}
          <span><ShieldCheck size={14} aria-hidden="true" /> Secure sign-in</span>
        </footer>
      </section>
    </main>
  )
}
