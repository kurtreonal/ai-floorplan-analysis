import { useCallback, useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { refreshMenuCounts } from '../../components/useMenuCounts.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Badge } from '../../components/ui/badge.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { Skeleton } from '../../components/ui/skeleton.jsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs.jsx'
import { cn } from '../../lib/utils.js'
import { getMessagesHref } from '../../routes/projectRoutes.js'
import { messageDay } from './messageDate.js'
import { NewMessageDialog } from './NewMessageDialog.jsx'
import { OfficeConversation } from './OfficeConversation.jsx'
import { ProjectMessagesPanel } from './ProjectMessagesPanel.jsx'
import { useProjectMessages } from './projectMessagesContext.js'

const KINDS = [['all', 'All'], ['project', 'Projects'], ['contact', 'VED office']]
const EMPTY = { all: 'No messages yet.', project: 'No project has messages yet. Start one from the project’s page.', contact: 'No messages with VED’s office yet.' }

/** Every conversation of the signed-in person: their projects, and VED's office. The open one is in the address. */
export function MessagesPage({ user, conversation, compose = false }) {
  const admin = user.role === 'ADMIN'
  const { apply } = useProjectMessages()
  const [kind, setKind] = useState('all'), [feed, setFeed] = useState(null), [error, setError] = useState('')
  const [more, setMore] = useState(false), [writing, setWriting] = useState(compose), [sent, setSent] = useState('')
  const request = useRef(0)
  const load = useCallback(async before => {
    const current = ++request.current
    const query = new URLSearchParams({ ...(kind === 'all' ? {} : { kind }), ...(before ? { before } : {}) }).toString()
    try {
      const page = await workflowRequest(`/conversations${query ? `?${query}` : ''}`)
      if (current !== request.current) return
      setFeed(shown => before ? { ...page, items: [...shown.items, ...page.items] } : page); setError('')
    } catch (failure) { if (current === request.current) setError(failure.message) }
  }, [kind])
  useEffect(() => {
    const update = () => { if (!document.hidden) load() }
    queueMicrotask(load)
    const timer = window.setInterval(update, 60000)
    window.addEventListener('focus', update)
    return () => { request.current += 1; window.clearInterval(timer); window.removeEventListener('focus', update) }
  }, [load])
  const changed = useCallback(() => { load(); refreshMenuCounts() }, [load])
  const readProject = useCallback(result => { apply?.(result); changed() }, [apply, changed])
  async function showOlder() { setMore(true); await load(feed.next_before); setMore(false) }
  function back() { window.location.assign(getMessagesHref()) }
  const newLabel = admin || user.role === 'DESIGNER' ? 'New message' : 'Ask VED'

  return <section aria-label="Messages">
    <PageHeading title="Messages"><Button variant="outline" onClick={() => { setSent(''); setWriting(true) }}>{newLabel}</Button></PageHeading>
    {sent && <Alert variant="success" className="mb-4">{sent}</Alert>}
    <div className="grid min-h-140 grid-cols-[minmax(260px,350px)_minmax(0,1fr)] wide:grid-cols-[440px_minmax(0,1fr)] overflow-hidden rounded-xl border border-border min-[861px]:h-[calc(100dvh-160px)] phone:min-h-0 phone:grid-cols-1">
      <section aria-label="Conversations" className={cn('flex min-h-0 min-w-0 flex-col border-r border-border bg-muted phone:border-r-0', conversation && 'phone:hidden')}>
        <Tabs value={kind} onValueChange={value => { setKind(value); setFeed(null) }} className="flex min-h-0 flex-1 flex-col">
          <TabsList aria-label="Filter the conversations" className="shrink-0 gap-5 px-4">{KINDS.map(([value, label]) => <TabsTrigger key={value} value={value}>{label}</TabsTrigger>)}</TabsList>
          <TabsContent value={kind} tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {error && <div className="p-4"><p role="alert" className="mt-0 mb-3 text-destructive">{error}</p><Button variant="outline" onClick={() => load()}>Try again</Button></div>}
            {!feed && !error && <Loading label="Loading conversations" className="p-4">{[1, 2, 3, 4].map(row => <Skeleton key={row} className="h-14"/>)}</Loading>}
            {feed && !feed.items.length && <p className="m-0 p-4 text-muted-foreground">{EMPTY[kind]}</p>}
            <ul className="m-0 list-none p-0">{feed?.items.map(item => {
              const open = conversation?.kind === item.kind && conversation.id === item.id
              return <li key={`${item.kind}-${item.id}`}><a data-slot="conversation" href={getMessagesHref(item)} aria-current={open || undefined} onClick={() => setSent('')} className="block border-b border-border px-4 py-3.5 text-foreground no-underline transition-colors duration-150 hover:bg-accent focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring aria-[current=true]:bg-background">
                <span className="flex items-baseline justify-between gap-3"><span className={cn('truncate', item.unread ? 'font-bold' : 'font-medium')}>{item.title}</span><time dateTime={item.updated_at} className="shrink-0 text-[15px] text-muted-foreground">{messageDay(item.updated_at)}</time></span>
                <span className="mt-0.75 flex items-baseline justify-between gap-3"><span className={cn('truncate text-[15px]', item.unread && 'font-semibold')}>{item.last_mine ? 'You' : item.last_sender_name}: {item.preview}</span>{item.unread > 0 && <Badge variant="warning">New</Badge>}</span>
              </a></li>
            })}</ul>
            {feed?.next_before && <div className="p-4"><Button variant="outline" disabled={more} onClick={showOlder}>{more ? 'Loading…' : 'Show older conversations'}</Button></div>}
          </TabsContent>
        </Tabs>
      </section>
      <section aria-labelledby={conversation ? 'conversation-title' : undefined} aria-label={conversation ? undefined : 'Conversation'} className={cn('flex min-h-0 min-w-0 flex-col gap-4.5 px-6.5 pt-5.5 pb-6.5 phone:px-4 phone:pt-3 phone:pb-5', !conversation && 'phone:hidden')}>
        {!conversation && <div className="m-auto max-w-80 text-center text-muted-foreground"><Icon name="message" className="mx-auto mb-3 size-9"/><p className="m-0">Choose a conversation to read it.</p></div>}
        {conversation?.kind === 'project' && <ProjectMessagesPanel key={`project-${conversation.id}`} projectId={conversation.id} heading linkToProject={user.role !== 'CLIENT'} onRead={readProject} onSent={changed} onBack={back}/>}
        {conversation?.kind === 'contact' && <OfficeConversation key={`contact-${conversation.id}`} id={conversation.id} user={user} onRead={changed} onBack={back}/>}
      </section>
    </div>
    {writing && <NewMessageDialog admin={admin} title={newLabel} onClose={() => { setWriting(false); if (compose) window.location.replace(getMessagesHref()) }} onSent={result => { setWriting(false); setSent('Your message was sent.'); changed(); window.location.assign(getMessagesHref({ kind: 'contact', id: result.id })) }}/>}
  </section>
}
