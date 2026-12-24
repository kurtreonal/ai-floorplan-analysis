import { useId, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '../../components/ui/dialog.jsx'
import { Field, FieldDescription, FieldError, FieldLabel } from '../../components/ui/field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { RecipientPicker } from './RecipientPicker.jsx'

/** Starts a conversation with one person (Admin), or with VED's office (everyone else). `to` is the person, when known. */
export function NewMessageDialog({ admin, title, to = null, onSent, onClose }) {
  const id = useId()
  const [recipient, setRecipient] = useState(to)
  const [errors, setErrors] = useState({}), [failure, setFailure] = useState(''), [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const { subject = '', message = '', website = '' } = Object.fromEntries(new FormData(form))
    const found = {
      ...(admin && !recipient ? { to: 'Choose a person.' } : {}),
      ...(subject.trim().length < 2 ? { subject: 'Enter a subject.' } : {}),
      ...(message.trim().length < 10 ? { message: 'Write at least 10 characters.' } : {}),
    }
    setErrors(found); setFailure('')
    const [first] = Object.keys(found)
    if (first) { document.getElementById(`${id}-${first}`)?.focus(); return }
    setBusy(true)
    try { onSent(await workflowRequest('/contact', { method: 'POST', body: { subject, message, website, ...(admin ? { recipient_id: recipient.id } : {}) } })) }
    catch (problem) { setFailure(problem.message); setBusy(false) }
  }
  const field = name => ({ id: `${id}-${name}`, name, 'aria-invalid': Boolean(errors[name]) || undefined, 'aria-describedby': errors[name] ? `${id}-${name}-error` : undefined, onChange: () => setErrors(current => ({ ...current, [name]: undefined })) })
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
    <DialogContent>
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{admin ? 'To write to everyone in a project, use its conversation.' : 'VED’s office reads this. To write about a project, open its conversation.'}</DialogDescription>
      <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-4">
        {admin && <RecipientPicker id={`${id}-to`} value={recipient} error={errors.to} disabled={busy} onChange={person => { setRecipient(person); setErrors(current => ({ ...current, to: undefined })) }}/>}
        <Field><FieldLabel htmlFor={`${id}-subject`}>Subject</FieldLabel><Input maxLength={120} readOnly={busy} {...field('subject')}/><FieldError id={`${id}-subject-error`}>{errors.subject}</FieldError></Field>
        <Field><FieldLabel htmlFor={`${id}-message`}>Message</FieldLabel><Textarea rows={5} maxLength={2000} readOnly={busy} {...field('message')}/><FieldDescription>Leave out passwords and codes.</FieldDescription><FieldError id={`${id}-message-error`}>{errors.message}</FieldError></Field>
        <div hidden><label>Website<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
        <FieldError>{failure}</FieldError>
        <DialogFooter className="mt-1"><Button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send message'}</Button><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
