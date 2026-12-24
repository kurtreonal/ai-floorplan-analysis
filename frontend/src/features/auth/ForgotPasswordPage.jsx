import { useState } from 'react'

import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { AuthMessage, CodeField, PasswordField, TextField, mainButton, quietButton, textLink } from './AuthFields.jsx'
import { AuthHeading } from './AuthLayout.jsx'
import { MESSAGES, failureMessage } from './authMessages.js'

const UNAVAILABLE = { title: 'VED cannot reset your password right now.', text: MESSAGES.unavailable.text }

/** Forgot password: ask for a code, then enter it with the new password. */
export function ForgotPasswordPage({ who, onWho }) {
  const [step, setStep] = useState('request') // request | choose | done
  const [challenge, setChallenge] = useState(null)
  const [codeAccepted, setCodeAccepted] = useState(false)
  const [resent, setResent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState(null)

  async function run(action) {
    setBusy(true); setErrors({}); setMessage(null)
    try { await action() }
    catch (failure) {
      // The server says why it can't send email; anything else it can't do is "unavailable".
      setMessage(failure.status === 503 ? { title: failure.message } : failureMessage(failure, UNAVAILABLE))
    }
    finally { setBusy(false) }
  }
  async function sendCode() {
    setChallenge(await workflowRequest('/auth/recover', { method: 'POST', body: { identifier: who.trim() } }))
    setCodeAccepted(false)
  }
  function request(event) {
    event.preventDefault()
    if (who.trim().length < 3) { setErrors({ who: 'Enter your email or username.' }); event.currentTarget.elements.username.focus(); return }
    run(async () => { await sendCode(); setStep('choose') })
  }
  function save(event) {
    event.preventDefault()
    const form = event.currentTarget, code = form.elements.code.value.trim(), password = form.elements.password.value
    const wrong = {
      ...(!/^\d{5}$/.test(code) && { code: 'Enter the 5 numbers from the email.' }),
      ...(password.length < 8 && { password: password ? 'This is too short.' : 'Choose a password.' }),
    }
    if (wrong.code || wrong.password) { setErrors(wrong); form.elements[wrong.code ? 'code' : 'password'].focus(); return }
    run(async () => {
      try {
        // The server takes the code once. If only the password was refused, don't send the code again.
        if (!codeAccepted) await workflowRequest('/auth/verify-code', { method: 'POST', body: { challenge_id: challenge.challenge_id, code } })
        setCodeAccepted(true)
        await workflowRequest('/auth/reset-password', { method: 'POST', body: { password, confirm_password: password } })
        setStep('done')
      } catch (failure) {
        if (failure.status === 400 && !/expired/i.test(failure.message)) { setErrors({ code: failure.message }); form.elements.code.focus() }
        else if (failure.status === 400 || failure.status === 403) { setCodeAccepted(false); setMessage(MESSAGES.codeExpired) }
        else throw failure
      }
    })
  }

  if (step === 'done') return <>
    <AuthHeading focus intro="Sign in with the new one.">Your password was changed</AuthHeading>
    <Button asChild className={mainButton}><a href="#/signin">Sign in</a></Button>
  </>
  if (step === 'choose') return <>
    <AuthHeading focus intro="If the account exists, a 5-digit code is on its way. It works for 5 minutes.">Choose a new password</AuthHeading>
    <AuthMessage message={message}/>
    <form noValidate className="flex flex-col gap-5" onSubmit={save}>
      <CodeField error={errors.code}/>
      <PasswordField label="New password" hint="At least 8 characters." error={errors.password} autoComplete="new-password"/>
      <Button type="submit" className={mainButton} disabled={busy}>{busy ? 'Please wait…' : 'Save the new password'}</Button>
    </form>
    <div className="flex flex-wrap gap-x-5 gap-y-1">
      <Button variant="ghost" className={quietButton} disabled={busy} onClick={() => run(async () => { await sendCode(); setResent(true) })}>{resent ? 'New code sent' : 'Send a new code'}</Button>
      <Button asChild variant="ghost" className={quietButton}><a href="#/signin">Back to sign in</a></Button>
    </div>
  </>
  return <>
    <AuthHeading intro="Enter your email or username. If the account exists, we send a code to its email.">Reset your password</AuthHeading>
    <AuthMessage message={message}/>
    <form noValidate className="flex flex-col gap-5" onSubmit={request}>
      <TextField name="username" label="Email or username" value={who} onChange={(event) => onWho(event.target.value)} error={errors.who} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254}/>
      <Button type="submit" className={mainButton} disabled={busy}>{busy ? 'Please wait…' : 'Send the code'}</Button>
    </form>
    <a href="#/signin" className={`self-start py-1.5 ${textLink}`}>Back to sign in</a>
  </>
}
