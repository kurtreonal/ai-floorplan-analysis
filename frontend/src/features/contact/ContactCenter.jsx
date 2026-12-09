import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Inbox, Mail, PenLine, RefreshCw, Send } from 'lucide-react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { AccountDialog } from '../settings/AccountDialog.jsx'
import { Button } from '../../components/ui/button.jsx'
import { ContactForm } from './ContactForm.jsx'
import { MessageReader } from './MessageReader.jsx'
import { mailDate } from './mailDate.js'

export function ContactCenter({ isAdmin = false }) {
  const [open, setOpen] = useState(false), [mode, setMode] = useState('list')
  const [folder, setFolder] = useState('inbox'), [feed, setFeed] = useState(null)
  const [selected, setSelected] = useState(null), [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const loadSequence = useRef(0), detailSequence = useRef(0)
  const load = useCallback(async (signal, before) => {
    const request = ++loadSequence.current
    setLoading(true)
    try {
      const data = await workflowRequest('/contact?folder=' + folder + (before ? '&before=' + before : ''), { signal })
      if (!signal?.aborted && request === loadSequence.current) {
        setFeed(previous => before ? { ...data, items: [...new Map([...(previous?.items || []), ...data.items].map(item => [item.id, item])).values()] } : data)
        setError('')
      }
    } catch (failure) { if (!signal?.aborted && request === loadSequence.current) setError(failure.message) }
    finally { if (!signal?.aborted && request === loadSequence.current) setLoading(false) }
  }, [folder])
  useEffect(() => {
    const controller = new AbortController()
    queueMicrotask(() => { if (!controller.signal.aborted) load(controller.signal) })
    const timer = setInterval(() => { if (!document.hidden && !open) load(controller.signal) }, 60000)
    const refresh = () => load(controller.signal)
    window.addEventListener('ved:refresh-admin-inbox', refresh)
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener('ved:refresh-admin-inbox', refresh) }
  }, [load, open])
  useEffect(() => {
    if (!isAdmin) return
    const show = () => { if (!busy) { setOpen(true); setMode('list'); setSelected(null) } }
    window.addEventListener('ved:open-admin-inbox', show)
    return () => window.removeEventListener('ved:open-admin-inbox', show)
  }, [isAdmin, busy])
  function back() { ++detailSequence.current; setMode('list'); setSelected(null); setError('') }
  function changeFolder(next) {
    setNotice('')
    if (next === folder) { load(); return }
    setFeed(null); setFolder(next)
  }
  function close() { ++detailSequence.current; setOpen(false); setError(''); setNotice('') }
  async function select(item) {
    const request = ++detailSequence.current
    setMode('thread'); setSelected({ ...item, loading: true }); setError(''); setNotice('')
    try {
      const data = await workflowRequest('/contact/' + item.id + '/read', { method: 'POST' })
      if (request === detailSequence.current) {
        setSelected(data); await load()
        window.dispatchEvent(new Event('ved:contact-changed'))
      }
    } catch (failure) { if (request === detailSequence.current) { setSelected({ ...item, loading: false }); setError(failure.message) } }
  }
  async function reply(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget, message = new FormData(form).get('message')
    setBusy(true); setError(''); setNotice('')
    try {
      const data = await workflowRequest('/contact/' + selected.id + '/reply', { method: 'POST', body: { message } })
      setSelected(data); form.reset(); setNotice('Reply sent.')
      await load(); window.dispatchEvent(new Event('ved:contact-changed'))
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }
  function sent(result) {
    setMode('list'); setFolder('sent'); setNotice(result.message); setError('')
    if (folder === 'sent') load()
    window.dispatchEvent(new Event('ved:contact-changed'))
  }
  const title = mode === 'compose' ? 'New message' : mode === 'thread' ? selected?.subject || 'Message' : isAdmin ? 'Inbox' : 'Your messages'
  return <>
    <Button variant="outline" className="contact-trigger" onClick={() => { setOpen(true); back() }}><Mail size={17} aria-hidden="true"/>{isAdmin ? 'Inbox' : 'Messages'}{feed?.unread > 0 && <span aria-label={feed.unread + ' unread messages'}>{feed.unread}</span>}</Button>
    {open && <AccountDialog title={title} description={mode === 'compose' ? 'Send a message within VED.' : mode === 'thread' ? 'Conversation details and replies.' : 'Open a conversation to read the full message.'} className={'mail-dialog mail-dialog-' + mode} busy={busy} onClose={close}>
      <div className="contact-center">
        {error && <p role="alert" className="contact-error">{error}</p>}
        {notice && <p role="status" className="contact-success">{notice}</p>}
        {mode === 'compose' ? <ContactForm adminCompose={isAdmin} onSent={sent} onCancel={back} onBusyChange={setBusy}/> : mode === 'thread' ? <>
          <div className="mail-reader-toolbar"><Button variant="ghost" disabled={busy} onClick={back}><ArrowLeft size={16}/>Back to messages</Button><Button variant="ghost" disabled={busy || selected?.loading} onClick={() => select(selected)}><RefreshCw size={15}/>Refresh</Button></div>
          {selected?.loading && <p role="status">Loading conversation…</p>}
          {selected?.messages?.map(message => <MessageReader key={message.id} message={message}/>)}
          {selected?.can_reply && <form onSubmit={reply} className="ved-contact-form mail-reply-form">
            <label htmlFor="ved-mail-reply">Reply<textarea id="ved-mail-reply" name="message" rows={4} minLength={10} maxLength={2000} required disabled={busy} placeholder="Write your reply…"/></label><small>10–2,000 characters.</small>
            <Button type="submit" disabled={busy}><Send size={16}/>{busy ? 'Sending…' : 'Send reply'}</Button>
          </form>}
          {selected?.source === 'landing' && !selected?.loading && <p>This sender is a website visitor. <a href={'mailto:' + encodeURIComponent(selected.sender_email)}>Reply using email</a>.</p>}
        </> : <div className="mail-layout">
          <nav className="mail-folders" aria-label="Message folders">
            <Button onClick={() => { setMode('compose'); setError(''); setNotice('') }}><PenLine size={17}/>Compose</Button>
            <Button type="button" variant="ghost" aria-current={folder === 'inbox' ? 'page' : undefined} onClick={() => changeFolder('inbox')}><Inbox size={17}/>Inbox{feed?.unread > 0 && <span>{feed.unread}</span>}</Button>
            <Button type="button" variant="ghost" aria-current={folder === 'sent' ? 'page' : undefined} onClick={() => changeFolder('sent')}><Send size={16}/>Sent</Button>
          </nav>
          <section className="mail-list" aria-label={folder === 'inbox' ? 'Inbox conversations' : 'Sent conversations'}>
            <header className="mail-list-toolbar"><strong>{folder === 'inbox' ? 'Inbox' : 'Sent'}</strong><span>{feed ? feed.items.length + (feed.items.length === 1 ? ' conversation shown' : ' conversations shown') : 'Loading…'}</span><Button variant="ghost" disabled={loading} onClick={() => load()} aria-label="Refresh messages"><RefreshCw size={16}/></Button></header>
            <div className="mail-column-headings" aria-hidden="true"><span>{folder === 'inbox' ? 'Sender' : 'To / conversation'}</span><span>Subject and preview</span><span>Updated</span></div>
            {loading && !feed && <p role="status" className="mail-empty">Loading messages…</p>}
            {feed?.items.length === 0 && <div className="mail-empty"><Inbox size={30} aria-hidden="true"/><strong>{folder === 'inbox' ? 'No messages in your inbox' : 'No sent messages yet'}</strong><p>{folder === 'inbox' ? 'New messages and replies will appear here.' : 'Use Compose to start a conversation.'}</p></div>}
            <ul className="mail-rows">{feed?.items.map(item => <li key={item.id}><button type="button" className={'mail-row' + (!item.is_read ? ' is-unread' : '')} onClick={() => select(item)}>
              <span className="mail-sender">{!item.is_read && <span className="mail-unread-dot" aria-label="Unread"/>}{item.correspondent_name || item.sender_name}</span><span className="mail-excerpt"><strong>{item.subject}</strong><span>{item.preview || item.message}</span></span><time dateTime={item.updated_at} title={mailDate(item.updated_at)}>{mailDate(item.updated_at, true)}</time>
            </button></li>)}</ul>
            {feed?.next_before && <Button variant="outline" disabled={loading} onClick={() => load(undefined, feed.next_before)}>{loading ? 'Loading…' : 'Older conversations'}</Button>}
          </section>
        </div>}
      </div>
    </AccountDialog>}
  </>
}

