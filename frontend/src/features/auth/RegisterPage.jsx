import { useState } from 'react'

import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { cn } from '../../lib/utils.js'
import { AuthMessage, CodeField, GoogleButton, OrDivider, PasswordField, TextField, mainButton, quietButton, textLink } from './AuthFields.jsx'
import { AuthHeading } from './AuthLayout.jsx'
import { MESSAGES, failureMessage } from './authMessages.js'

const UNAVAILABLE = { title: 'VED cannot create your account right now.', text: MESSAGES.unavailable.text }
const PAIR = 'grid gap-5 min-[480px]:grid-cols-2 min-[480px]:gap-3.5'

// The same rules as the server (backend/app/api/routes/registration.py), in page order.
const CHECKS = [
  ['first_name', (value) => value.trim(), 'Enter your first name.'],
  ['last_name', (value) => value.trim(), 'Enter your last name.'],
  ['email', (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()), 'Enter an email address, for example liza@example.com.'],
  ['phone_number', (value) => /^[+0-9() .-]+$/.test(value.trim()) && value.replace(/\D/g, '').length >= 7, 'Enter a phone number with at least 7 digits.'],
  ['location', (value) => value.trim(), 'Enter your city or town.'],
  ['password', (value) => value.length >= 8, (value) => value ? 'This is too short.' : 'Choose a password.'],
]
const EMPTY = { first_name: '', middle_name: '', last_name: '', email: '', phone_number: '', location: '', password: '' }

/** Register: the form (or Google), then the code from the email, then wait for a VED admin. */
export function RegisterPage({ who, onWho }) {
  const [step, setStep] = useState('form') // form | code | waiting
  const [form, setForm] = useState({ ...EMPTY, email: who.includes('@') ? who : '' })
  const [challenge, setChallenge] = useState(null)
  const [changingEmail, setChangingEmail] = useState(false)
  const [resent, setResent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState(null)
  const email = form.email.trim()

  async function run(action) {
    setBusy(true); setErrors({}); setMessage(null)
    try { await action() }
    catch (failure) {
      // The server says why it can't send email; anything else it can't do is "unavailable".
      setMessage(failure.status === 503 ? { title: failure.message } : failureMessage(failure, UNAVAILABLE))
    }
    finally { setBusy(false) }
  }
  async function sendForm() {
    const details = Object.fromEntries(Object.entries(form).map(([name, value]) => [name, name === 'password' ? value : value.trim()]))
    setChallenge(await workflowRequest('/auth/register', { method: 'POST', body: { ...details, middle_name: details.middle_name || null } }))
  }
  function create(event) {
    event.preventDefault()
    const wrong = CHECKS.filter(([name, valid]) => !valid(form[name]))
    if (wrong.length) {
      setErrors(Object.fromEntries(wrong.map(([name, , text]) => [name, typeof text === 'function' ? text(form[name]) : text])))
      event.currentTarget.elements[wrong[0][0]].focus()
      return
    }
    run(async () => { await sendForm(); onWho(email); setResent(false); setStep('code') })
  }
  function confirm(event) {
    event.preventDefault()
    const input = event.currentTarget.elements.code, code = input.value.trim()
    if (!/^\d{5}$/.test(code)) { setErrors({ code: 'The code has 5 digits. Check your email and try again.' }); input.focus(); return }
    run(async () => {
      try {
        await workflowRequest('/auth/register/confirm', { method: 'POST', body: { challenge_id: challenge.challenge_id, code } })
        setForm(EMPTY); setStep('waiting')
      } catch (failure) {
        if (failure.status !== 400) throw failure
        if (/expired/i.test(failure.message)) setMessage(MESSAGES.codeExpired)
        else setErrors({ code: failure.message })
        input.focus()
      }
    })
  }
  const field = (name) => ({ name, value: form[name], error: errors[name], onChange: (event) => setForm({ ...form, [name]: event.target.value }) })

  if (step === 'waiting') return <>
    <AuthHeading focus intro="You can close this page. There is nothing more to do now.">Your account is waiting for VED</AuthHeading>
    <ol className="mt-2 mb-0 flex list-none flex-col gap-5.5 p-0">
      <Step state="done" title="Email confirmed">{who}</Step>
      <Step state="now" title="VED checks your details">A VED admin opens each account.</Step>
      <Step state="next" title="We email you">Then you can sign in and send your first request.</Step>
    </ol>
    <Button asChild variant="outline" className="mt-5.5 min-h-12 w-full"><a href="#/">Back to the home page</a></Button>
  </>
  if (step === 'code') return <>
    <AuthHeading focus intro={<>We sent a 5-digit code to <strong className="break-words">{email}</strong>. It works for 5 minutes.</>}>Check your email</AuthHeading>
    <AuthMessage message={message}/>
    <form noValidate className="flex flex-col gap-5" onSubmit={confirm}>
      <CodeField error={errors.code}/>
      <Button type="submit" className={mainButton} disabled={busy}>{busy ? 'Please wait…' : 'Confirm email'}</Button>
    </form>
    <div className="flex flex-wrap gap-x-5 gap-y-1">
      <Button variant="ghost" className={quietButton} disabled={busy} onClick={() => run(async () => { await sendForm(); setResent(true) })}>{resent ? 'New code sent' : 'Send a new code'}</Button>
      <Button variant="ghost" className={quietButton} disabled={busy} onClick={() => { setErrors({}); setMessage(null); setChangingEmail(true); setStep('form') }}>Use another email</Button>
    </div>
  </>
  return <>
    <AuthHeading intro="For VED clients. We check each new account before it opens.">Create your account</AuthHeading>
    <GoogleButton/>
    <OrDivider/>
    <form noValidate className="flex flex-col gap-5" onSubmit={create}>
      <div className={PAIR}>
        <TextField label="First name" {...field('first_name')} autoComplete="given-name" maxLength={80}/>
        <TextField label="Last name" {...field('last_name')} autoComplete="family-name" maxLength={80}/>
      </div>
      <TextField label="Middle name" optional {...field('middle_name')} autoComplete="additional-name" maxLength={80}/>
      <TextField label="Email" type="email" hint="We send a code here to confirm it is yours." {...field('email')} autoFocus={changingEmail} autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={254}/>
      <div className={PAIR}>
        <TextField label="Phone number" type="tel" {...field('phone_number')} autoComplete="tel" maxLength={64}/>
        <TextField label="City or town" {...field('location')} autoComplete="address-level2" maxLength={500}/>
      </div>
      <PasswordField label="Password" hint="At least 8 characters." {...field('password')} autoComplete="new-password"/>
      <AuthMessage message={message}/>
      <Button type="submit" className={mainButton} disabled={busy}>{busy ? 'Please wait…' : 'Create account'}</Button>
    </form>
    <p className="m-0">Already have an account? <a href="#/signin" className={textLink}>Sign in</a></p>
  </>
}

const STEP_MARK = { done: 'bg-success text-background', now: 'bg-primary', next: 'border-2 border-input' }

function Step({ state, title, children }) {
  return <li aria-current={state === 'now' ? 'step' : undefined} className="grid grid-cols-[30px_minmax(0,1fr)] gap-3.5">
    <span className={cn('grid size-7.5 place-items-center rounded-full', STEP_MARK[state])}>{state === 'done' && <Icon name="check" className="size-5"/>}</span>
    <div><p className="m-0 text-lg leading-7.5 font-semibold">{title}</p><p className="m-0 break-words text-muted-foreground">{children}</p></div>
  </li>
}
