import { useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Alert, AlertDescription, AlertTitle } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { cn } from '../../lib/utils.js'
import { TextField } from '../auth/AuthFields.jsx'
import { HALVES, Rise, Section, Title } from './LandingSections.jsx'

// The same rules as the server (backend/app/api/routes/contact.py), in page order.
const CHECKS = [
  ['name', (value) => value.length >= 2, 'Enter your name.'],
  ['email', (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Enter an email address, for example mara@example.com.'],
  ['subject', (value) => value.length >= 2, 'Write what it is about.'],
  ['message', (value) => value.length >= 10, 'Write at least 10 characters.'],
]
const EMPTY = { name: '', email: '', subject: '', message: '' }

/** A question for the VED admins from someone without an account. */
export function AskVed() {
  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [again, setAgain] = useState(false)
  const done = useRef(null)
  useEffect(() => { if (sent) done.current.focus() }, [sent])

  async function send(event) {
    event.preventDefault()
    const { elements } = event.currentTarget, values = Object.fromEntries(Object.entries(form).map(([name, value]) => [name, value.trim()]))
    const wrong = CHECKS.filter(([name, valid]) => !valid(values[name]))
    setErrors(Object.fromEntries(wrong.map(([name, , text]) => [name, text]))); setFailure('')
    if (wrong.length) { elements[wrong[0][0]].focus(); return }
    setBusy(true)
    try { await workflowRequest('/contact/public', { method: 'POST', body: { ...values, website: elements.website.value } }); setSent(true) }
    catch (problem) { setFailure(problem.message) }
    finally { setBusy(false) }
  }
  const field = (name) => ({ name, value: form[name], error: errors[name], onChange: (event) => setForm({ ...form, [name]: event.target.value }) })

  return <Section id="contact" className="bg-muted"><Rise className={cn(HALVES, 'gap-[clamp(28px,6vw,90px)]')}>
    <div><Title>Ask VED a question</Title><p className="mt-3.5 mb-0 max-w-[28em] text-lg">You do not need an account. VED replies by email.</p></div>
    {sent
      ? <div ref={done} tabIndex={-1} className="self-start rounded-lg border border-border bg-background p-7 outline-none">
        <h3 className="text-2xl leading-tight font-semibold">Your message was sent</h3>
        <p className="mt-2 mb-4.5 break-words">VED replies to {form.email.trim()}.</p>
        <Button variant="outline" onClick={() => { setForm({ ...form, subject: '', message: '' }); setAgain(true); setSent(false) }}>Write another message</Button>
      </div>
      : <form noValidate aria-label="Ask VED a question" className="relative flex flex-col gap-4.5" onSubmit={send}>
        <div className="grid grid-cols-2 gap-4.5 max-[600px]:grid-cols-1">
          <TextField label="Your name" {...field('name')} autoComplete="name" maxLength={255}/>
          <TextField label="Email address" type="email" {...field('email')} autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={320}/>
        </div>
        <TextField label="Subject" {...field('subject')} autoFocus={again} maxLength={120}/>
        <TextField label="Message" {...field('message')} maxLength={2000} placeholder="Tell us about your project or question.">{(control) => <Textarea {...control} rows={4}/>}</TextField>
        {/* Only programs that fill in every field find this one. The server drops their messages. */}
        <label aria-hidden="true" className="sr-only">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
        {failure && <Alert variant="destructive"><AlertTitle>Your message was not sent.</AlertTitle><AlertDescription>{failure}</AlertDescription></Alert>}
        <Button type="submit" variant="secondary" className="self-start" disabled={busy}>{busy ? 'Sending…' : 'Send message'}</Button>
      </form>}
  </Rise></Section>
}
