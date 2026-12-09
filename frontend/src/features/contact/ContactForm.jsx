import { useId, useState } from 'react'
import { Send } from 'lucide-react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { RecipientPicker } from './RecipientPicker.jsx'
import './contact.css'

export function ContactForm({ publicForm = false, adminCompose = false, onSent, onCancel, onBusyChange }) {
  const id = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [recipient, setRecipient] = useState(null)
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    if (adminCompose && !recipient) { setError('Choose a recipient before sending your message.'); return }
    if (adminCompose) values.recipient_id = recipient.id
    setBusy(true); setError(''); setSuccess('')
    onBusyChange?.(true)
    try {
      const result = await workflowRequest(publicForm ? '/contact/public' : '/contact', { method: 'POST', body: values })
      form.reset(); setSuccess(result.message); onSent?.(result)
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false); onBusyChange?.(false) }
  }
  return <form className="ved-contact-form" onSubmit={submit}>
    <fieldset disabled={busy}>
      <legend className="sr-only">{publicForm ? 'Contact VED Electrical Services' : adminCompose ? 'New VED message' : 'Message Admin'}</legend>
      {adminCompose && <RecipientPicker value={recipient} onChange={person => { setRecipient(person); setError('') }} disabled={busy}/>}
      {!publicForm && !adminCompose && <div className="mail-compose-to"><span>To</span><strong>VED Admin</strong></div>}
      {publicForm && <div className="contact-identity">
        <label htmlFor={`${id}-name`}>Your name<input id={`${id}-name`} name="name" autoComplete="name" minLength={2} maxLength={255} required/></label>
        <label htmlFor={`${id}-email`}>Email address<input id={`${id}-email`} type="email" name="email" autoComplete="email" maxLength={320} required/></label>
      </div>}
      <label htmlFor={`${id}-subject`}>Subject<input id={`${id}-subject`} name="subject" minLength={2} maxLength={120} placeholder="What can we help you with?" required/></label>
      <label htmlFor={`${id}-message`}>Message<textarea id={`${id}-message`} name="message" rows={4} minLength={10} maxLength={2000} placeholder={publicForm ? 'Tell us about your project or question.' : 'Describe your question. Include the project or floor-plan name if relevant.'} required/></label>
      <small>10–2,000 characters. Please leave out passwords and verification codes.</small>
      <div className="contact-honeypot" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
      <div className="mail-compose-actions"><Button type="submit" disabled={busy}><Send size={16} aria-hidden="true"/>{busy ? 'Sending…' : 'Send message'}</Button>{onCancel && <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>}</div>
    </fieldset>
    {error && <p role="alert" className="contact-error">{error}</p>}
    {success && <p role="status" className="contact-success">{success}</p>}
  </form>
}
