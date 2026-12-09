import { mailDate } from './mailDate.js'
import './contact.css'

export function MessageReader({ message }) {
  const initials = (message.sender_name || 'VED').split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()
  return <article className="mail-message">
    <header><span className="mail-avatar" aria-hidden="true">{initials}</span><div><strong>{message.sender_name || 'VED Admin'}</strong>{message.sender_email && <small>{message.sender_email}</small>}<small>To: {message.recipient_name || 'You'}{message.recipient_email ? ' · ' + message.recipient_email : ''}</small></div><time dateTime={message.created_at || undefined}>{mailDate(message.created_at)}</time></header>
    <div className="mail-message-body">{message.message}</div>
  </article>
}
