import { useCallback, useEffect, useRef, useState } from 'react'
import * as Popup from '@radix-ui/react-dialog'
import { workflowRequest } from '../api/clientWorkflow.js'
import { messageTime } from '../features/messages/messageDate.js'
import { useProjectMessages } from '../features/messages/projectMessagesContext.js'
import { money } from '../features/projects/projectSteps.js'
import { displayUnit } from '../utils/displayUnits.js'
import { MenuCount } from './MenuCount.jsx'
import { Button } from './ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from './ui/dialog.jsx'
import { Icon } from './ui/icon.jsx'
import { Loading } from './ui/loading.jsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs.jsx'

const NAMES = { system: 'Changes', comments: 'Comments', messages: 'Messages' }
const NOTHING = {
  system: ['Nothing new', 'What VED changes in your projects, the prices or the devices shows here.'],
  comments: ['No comments yet', 'What VED says about your plans, and the instructions for your projects, show here.'],
  messages: ['No new messages', 'Earlier ones are on the Messages page.'],
}
const PAGE = 50, WIDTH = 400
const body = 'flex min-h-40 flex-1 flex-col overflow-auto overscroll-contain focus-visible:-outline-offset-3'
const heading = 'm-0 border-t border-border bg-muted px-5 py-2 text-[15px] font-semibold'

const ByAt = ({ by, at }) => <>{by}{by && at && ', '}{at && <time dateTime={at}>{messageTime(at)}</time>}</>

/** One line of a list. The dot marks what is new. */
function Row({ title, about, text, by, at, unread, onClick }) {
  return <li><button type="button" onClick={onClick} className="relative block w-full cursor-pointer border-0 border-t border-border bg-transparent py-3.5 pr-5 pl-10 text-left text-[15px] leading-snug transition-colors duration-150 hover:bg-accent focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring">
    {unread && <span className="absolute top-5 left-4.5 size-2.5 rounded-full bg-primary"><span className="sr-only">New: </span></span>}
    <strong className="block text-base font-semibold">{title}</strong>
    {about && <span className="block">{about}</span>}
    <span className="mt-1 line-clamp-2 break-words whitespace-pre-wrap text-muted-foreground">{text}</span>
    {(by || at) && <span className="mt-1 block text-sm text-muted-foreground"><ByAt by={by} at={at}/></span>}
  </button></li>
}

/** The whole text of one update. */
function Report({ report, error, back, onBack, onLeave }) {
  const said = report.kind === 'comments'
  return <Dialog open onOpenChange={open => { if (!open) onBack() }}><DialogContent>
    <DialogTitle>{report.title}</DialogTitle>
    <DialogDescription>{report.context || (said ? 'A comment from VED' : 'A change by VED')}</DialogDescription>
    <div className="mt-4 flex flex-col gap-4">
      {error ? <p role="alert" className="m-0">{error}</p> : report.loading ? <Loading label="Loading the update…" plain/> : said
        ? report.changes.map(change => <div key={change.id}><p className="m-0 text-[15px] text-muted-foreground"><ByAt by={report.author} at={change.created_at || report.created_at}/></p><p className="m-0 mt-1 break-words whitespace-pre-wrap">{change.description}</p></div>)
        : <>
          <p className="m-0 text-[15px] text-muted-foreground"><ByAt by={report.author} at={report.created_at}/></p>
          {report.effect && <p className="m-0">{report.effect}</p>}
          <ul className="m-0 list-none p-0">{report.changes.map(change => <li key={change.id} className="border-t border-border py-3">
            <strong className="block font-semibold">{change.title}</strong>
            {change.item_number && <span className="block text-[15px] text-muted-foreground">{change.item_number}</span>}
            <p className="m-0 mt-1 break-words whitespace-pre-wrap">{change.description}</p>
            {change.current_price && <p className="m-0 mt-1 text-[15px] text-muted-foreground">Price now: {money(change.current_price.amount, change.current_price.currency)} for one {displayUnit(change.current_price.unit)}</p>}
          </li>)}</ul>
        </>}
    </div>
    <DialogFooter>
      {report.href && said && <Button asChild><a href={report.href} onClick={onLeave}>{report.href.includes('/interpretation/') ? 'Open the plan' : 'Open the project'}</a></Button>}
      <Button variant="outline" onClick={onBack}>Back to {back}</Button>
    </DialogFooter>
  </DialogContent></Dialog>
}

// The bell in the plan editor shows unread project messages to every role (T5.1), and changes and
// comments from VED to Designers. On the Designer's home page (updates) it is the "Updates" button,
// without the messages, which have their own page.
export function NotificationCenter({ role = 'DESIGNER', updates = false }) {
  const designer = role === 'DESIGNER', kinds = updates ? ['system', 'comments'] : designer ? ['system', 'comments', 'messages'] : ['messages']
  const messages = useProjectMessages(), title = updates ? 'Updates' : 'Notifications'
  const [open, setOpen] = useState(false), [kind, setKind] = useState(kinds[0]), [position, setPosition] = useState({ top: 70, left: 16, maxHeight: 520 })
  const [feed, setFeed] = useState(null), [error, setError] = useState(''), [reading, setReading] = useState(false), [shown, setShown] = useState(PAGE)
  const [report, setReport] = useState(null), [reportError, setReportError] = useState('')
  const anchor = useRef(null), newest = useRef(0), newestReport = useRef(0)

  const load = useCallback(async signal => {
    const request = ++newest.current, current = () => !signal?.aborted && request === newest.current
    try { const result = await workflowRequest('/notifications', { signal }); if (current()) { setFeed(result); setError('') } }
    catch (problem) { if (current()) setError(problem.message) }
  }, [])
  useEffect(() => {
    if (!designer) return
    const controller = new AbortController(), refresh = () => { if (!document.hidden) load(controller.signal) }
    queueMicrotask(() => { if (!controller.signal.aborted) load(controller.signal) })
    const timer = window.setInterval(refresh, 60000)
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh)
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh) }
  }, [load, designer])
  useEffect(() => {
    if (!open) return
    const place = () => {
      const button = anchor.current?.getBoundingClientRect()
      if (!button) return
      const top = Math.min(button.bottom + 10, Math.max(12, window.innerHeight - 270))
      setPosition({ top, left: Math.max(12, Math.min(button.left, window.innerWidth - WIDTH - 12)), maxHeight: window.innerHeight - top - 12 })
    }
    place(); window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open])

  async function read(through = feed?.latest?.[kind]) {
    if (!through || reading) return
    setReading(true)
    const request = ++newest.current
    try { const result = await workflowRequest('/notifications/read', { method: 'POST', body: { kind, through_id: through } }); if (request === newest.current) { setFeed(result); setError('') } }
    catch (problem) { setError(problem.message) } finally { setReading(false) }
  }
  async function openReport(item) {
    const request = ++newestReport.current, current = () => request === newestReport.current
    setOpen(false); setReport({ title: item.title, loading: true }); setReportError(''); read(item.id)
    try { const result = await workflowRequest(`/notifications/${item.id}`); if (current()) setReport(result) }
    catch (problem) { if (current()) { setReportError(problem.message); setReport({ title: item.title }) } }
  }
  function openInstructions(item) {
    ++newestReport.current; setOpen(false); setReportError('')
    setReport({ title: 'Instructions from the Admin', context: item.project_name, author: 'VED', kind: 'comments', href: item.href, changes: [{ id: item.id, description: item.body }] })
  }
  function leaveReport(back) { ++newestReport.current; setReport(null); if (back) setOpen(true) }

  const unread = { system: feed?.unread?.system || 0, comments: feed?.unread?.comments || 0, messages: messages.total }
  const count = kinds.reduce((sum, item) => sum + unread[item], 0), problem = kind === 'messages' ? messages.error : error
  const all = feed?.items.filter(item => item.kind === kind) || [], items = kind === 'comments' ? all.slice(0, shown) : all
  const instructions = kind === 'comments' ? feed?.instructions || [] : []
  const empty = !problem && (kind === 'messages' ? !messages.projects.length : feed && !items.length && !instructions.length)
  function reload() { if (designer) load(); messages.refresh() }
  // Open on a tab that has something new.
  function toggle(value) { setOpen(value); if (!value) return; reload(); if (!unread[kind]) setKind(kinds.find(item => unread[item]) || kind) }

  const list = <>
    {!empty && (feed || kind === 'messages') && <p className="m-0 flex min-h-11 items-center justify-between gap-3 px-5 text-[15px] text-muted-foreground">{unread[kind] ? `${unread[kind]} new` : 'Nothing new'}
      {kind !== 'messages' && <Button variant="link" className="px-0 text-[15px]" disabled={reading || !unread[kind]} onClick={() => read()}>Mark all as read</Button>}</p>}
    {problem ? <div className="flex flex-col items-start gap-3 px-5 py-4"><p role="alert" className="m-0">{problem}</p><Button variant="outline" onClick={reload}>Try again</Button></div>
      : kind !== 'messages' && !feed && <Loading label="Loading the updates…" className="px-5 py-4"/>}
    {instructions.length > 0 && <><h3 className={heading}>Instructions for your projects</h3>
      <ul className="m-0 list-none p-0">{instructions.map(item => <Row key={item.id} title={item.project_name} text={item.body} onClick={() => openInstructions(item)}/>)}</ul>
      {items.length > 0 && <h3 className={heading}>Comments on your plans</h3>}</>}
    <ul className="m-0 list-none p-0">
      {kind === 'messages' && messages.projects.map(item => <Row key={item.project_id} unread title={item.latest.sender_name} about={`${item.project_name}, ${item.unread} new`} text={item.latest.body} at={item.latest.created_at} onClick={() => { setOpen(false); messages.open({ id: item.project_id, name: item.project_name }) }}/>)}
      {items.map(item => <Row key={item.id} unread={item.unread} title={item.title} about={item.context} text={item.body} by={item.sender_name || 'VED'} at={item.created_at} onClick={() => openReport(item)}/>)}
    </ul>
    {all.length > items.length && <Button variant="outline" className="m-4 self-start" onClick={() => setShown(value => value + PAGE)}>Show {Math.min(PAGE, all.length - items.length)} older ones</Button>}
    {empty && <div className="m-auto flex flex-col items-center px-7 py-8 text-center"><Icon name="bell-off" className="mb-3 size-10 text-muted-foreground"/><strong className="text-base font-semibold">{NOTHING[kind][0]}</strong><p className="m-0 mt-1 text-[15px] text-muted-foreground">{NOTHING[kind][1]}</p></div>}
  </>

  return <>
    <Popup.Root open={open} onOpenChange={toggle} modal={false}>
      <Popup.Trigger asChild>{updates ? <Button ref={anchor} variant="outline"><Icon name="bell"/>Updates<MenuCount value={count}/></Button>
        : <Button ref={anchor} variant="outline" size="icon" className="relative rounded-full border-border bg-popover" aria-label={`Notifications${count ? `, ${count} unread` : ''}`} title="Notifications"><Icon name="bell"/>
          {count > 0 && <span aria-hidden="true" className="absolute -top-1.5 -right-1.5 grid h-5.5 min-w-5.5 place-items-center rounded-full bg-[#c94e28] px-1 text-sm leading-none font-semibold text-white">{count > 99 ? '99+' : count}</span>}</Button>}</Popup.Trigger>
      <Popup.Portal><Popup.Content style={{ ...position, width: `min(${WIDTH}px, calc(100vw - 24px))` }} className="fixed z-50 flex animate-in flex-col overflow-hidden rounded-xl border border-border bg-popover text-base text-popover-foreground shadow-[0_18px_44px_rgb(21_21_21/.22)] duration-200 fade-in-0 slide-in-from-top-2">
        <div className="flex shrink-0 items-center justify-between gap-3 py-2 pr-2 pl-5"><Popup.Title className="m-0 text-xl">{title}</Popup.Title>
          <Popup.Close asChild><Button variant="ghost" size="icon" aria-label={`Close ${title.toLowerCase()}`}><Icon name="close"/></Button></Popup.Close></div>
        <Popup.Description className="sr-only">{updates ? 'Changes and comments from VED about your work.' : designer ? 'Changes, comments and project messages about your work.' : 'New project messages.'}</Popup.Description>
        {kinds.length > 1 ? <Tabs value={kind} onValueChange={setKind} className="flex min-h-0 flex-1 flex-col">
          <TabsList aria-label={title} className="shrink-0 px-5">{kinds.map(value => <TabsTrigger key={value} value={value} className="inline-flex items-center gap-2">{NAMES[value]}<MenuCount value={unread[value]}/></TabsTrigger>)}</TabsList>
          {kinds.map(value => <TabsContent key={value} value={value} className={body}>{list}</TabsContent>)}
        </Tabs> : <div className={body}>{list}</div>}
      </Popup.Content></Popup.Portal>
    </Popup.Root>
    {report && <Report report={report} error={reportError} back={title.toLowerCase()} onBack={() => leaveReport(true)} onLeave={() => leaveReport(false)}/>}
  </>
}
