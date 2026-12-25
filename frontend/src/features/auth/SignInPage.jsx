import { useId, useState } from 'react'

import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { AuthMessage, GoogleButton, OrDivider, PasswordField, TextField, mainButton, textLink } from './AuthFields.jsx'
import { AuthHeading } from './AuthLayout.jsx'
import { MESSAGES, failureMessage, returnedMessage } from './authMessages.js'

/** One step: email or username with the password, or Google. A wrong name and a wrong password look the same. */
export function SignInPage({ session, who, onWho }) {
  const messageId = useId()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(() => returnedMessage())
  const [invalid, setInvalid] = useState([])

  function refuse(form, next, fields, focus) {
    setMessage(next); setInvalid(fields); form.elements[focus].focus()
  }
  async function signIn(event) {
    event.preventDefault()
    const form = event.currentTarget, username = who.trim(), password = form.elements.password.value
    if (!username || !password) {
      refuse(form, MESSAGES.empty, [!username && 'username', !password && 'password'], username ? 'password' : 'username')
      return
    }
    setBusy(true); setMessage(null); setInvalid([])
    try {
      // AuthPages opens the app as soon as the session has its user (A-11).
      session.signedIn(await workflowRequest('/auth/password-login', { method: 'POST', body: { username, password } }))
    } catch (failure) {
      setBusy(false)
      // 422: a name no account can have, such as one with a space.
      if (failure.status === 401 || failure.status === 422) refuse(form, MESSAGES.incorrect, ['username', 'password'], 'password')
      else setMessage(failureMessage(failure))
    }
  }
  const field = (name) => ({ name, invalid: invalid.includes(name), describedBy: invalid.includes(name) ? messageId : undefined })

  return <>
    <AuthHeading>Sign in</AuthHeading>
    {session.status === 'error'
      ? <AuthMessage message={MESSAGES.unavailable}><Button variant="outline" className="mt-3" onClick={session.retry}>Try again</Button></AuthMessage>
      : <AuthMessage id={messageId} message={message}/>}
    <form noValidate className="flex flex-col gap-5" onSubmit={signIn}>
      <TextField {...field('username')} label="Email or username" value={who} onChange={(event) => onWho(event.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254}/>
      <PasswordField {...field('password')} label="Password" autoComplete="current-password"/>
      <a href="#/forgot" className="-mt-1.5 self-start py-1 font-medium underline underline-offset-3">Forgot your password?</a>
      <Button type="submit" className={mainButton} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
    </form>
    <OrDivider/>
    <GoogleButton/>
    <p className="mt-1.5 mb-0">New to VED? <a href="#/register" className={textLink}>Create an account</a></p>
  </>
}
