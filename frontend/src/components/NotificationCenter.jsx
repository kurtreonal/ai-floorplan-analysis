import { displayUnit } from '../utils/displayUnits.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Bell, CheckCheck, MessageSquare, RefreshCw, X } from 'lucide-react'
import { workflowRequest } from '../api/clientWorkflow.js'
import { Icon } from './ui/icon.jsx'
import { MenuCount } from './MenuCount.jsx'
import { menuItemClass } from './menuItemClass.js'
import './NotificationCenter.css'
import { AccountDialog } from '../features/settings/AccountDialog.jsx'
import { useProjectMessages } from '../features/messages/projectMessagesContext.js'

const LABELS={system:'System',comments:'Comments',messages:'Messages'}

// The bell in the plan editor shows unread project messages to every role (T5.1), and system updates
// and review comments to Designers. In the workspace menu (menuItem) messages have their own page,
// so it is the Designer's "Updates" without them.
export function NotificationCenter({role='DESIGNER',menuItem=false}) {
  const designer=role==='DESIGNER',kinds=menuItem?['system','comments']:designer?['system','comments','messages']:['messages']
  const messages=useProjectMessages()
  const [open,setOpen]=useState(false),[kind,setKind]=useState(kinds[0]),[feed,setFeed]=useState(null),[error,setError]=useState(''),[reading,setReading]=useState(false)
  const anchor=useRef(null),sequence=useRef(0)
  const [commentLimit,setCommentLimit]=useState(50)
  const [report,setReport]=useState(null),[reportError,setReportError]=useState('')
  const reportSequence=useRef(0)
  function closeReport(){++reportSequence.current;setReport(null);setOpen(true)}
  async function openReport(item){
    const request=++reportSequence.current
    setOpen(false);setReport({title:item.title,loading:true});setReportError('');read(item.id)
    try{const result=await workflowRequest(`/notifications/${item.id}`);if(request===reportSequence.current)setReport(result)}catch(e){if(request===reportSequence.current){setReportError(e.message);setReport({title:item.title})}}
  }
  const [position,setPosition]=useState({top:70,left:16,maxHeight:520})
  const load=useCallback(async signal=>{
    const request=++sequence.current
    try {const result=await workflowRequest('/notifications',{signal});if(!signal?.aborted&&request===sequence.current){setFeed(result);setError('')}}
    catch(e){if(!signal?.aborted&&request===sequence.current)setError(e.message)}
  },[])
  useEffect(()=>{
    if(!designer)return
    const controller=new AbortController()
    queueMicrotask(()=>{if(!controller.signal.aborted)load(controller.signal)})
    const refresh=()=>{if(!document.hidden)load(controller.signal)}
    const timer=window.setInterval(refresh,60000)
    window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh)
    return ()=>{controller.abort();window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)}
  },[load,designer])
  useEffect(()=>{
    if(!open)return
    const place=()=>{const bounds=anchor.current?.getBoundingClientRect();if(!bounds)return
      // Beside the menu when there is room for it, otherwise below the button.
      if(menuItem&&bounds.right+402<window.innerWidth){const top=Math.min(bounds.top,Math.max(12,window.innerHeight-520));setPosition({top,left:bounds.right+8,maxHeight:window.innerHeight-top-12});return}
      const top=Math.min(bounds.bottom+10,Math.max(12,window.innerHeight-270))
      setPosition({top,left:Math.max(12,Math.min(bounds.left,window.innerWidth-402)),maxHeight:window.innerHeight-top-12})}
    place();window.addEventListener('resize',place)
    return ()=>window.removeEventListener('resize',place)
  },[open,menuItem])
  async function read(through=feed?.latest?.[kind]) {
    if(!through||reading)return
    setReading(true);const request=++sequence.current
    try{const result=await workflowRequest('/notifications/read',{method:'POST',body:{kind,through_id:through}});if(request===sequence.current){setFeed(result);setError('')}}
    catch(e){setError(e.message)}finally{setReading(false)}
  }
  const unread={system:feed?.unread?.system||0,comments:feed?.unread?.comments||0,messages:messages.total}
  const count=kinds.reduce((sum,item)=>sum+unread[item],0),title=menuItem?'Updates':'Notifications'
  function reload(){if(designer)load();messages.refresh()}
  // Open on a tab that has something new.
  function toggle(value){setOpen(value);if(!value)return;reload();if(!unread[kind])setKind(kinds.find(item=>unread[item])||kind)}
  const allItems=feed?.items.filter(item=>item.kind===kind)||[]
  const items=kind==='comments'?allItems.slice(0,commentLimit):allItems
  const instructions=kind==='comments'?(feed?.instructions || []):[]
  function openInstructions(item){
    ++reportSequence.current;setOpen(false);setReportError('')
    setReport({title:'Saved Admin instructions',context:item.project_name,author:'Admin',created_at:null,kind:'comments',href:item.href,
      effect:'Saved project instructions. Their original date was not recorded.',changes:[{id:item.id,title:item.project_name,description:item.body}]})
  }
  function timeText(value){
    if(!value)return 'Original date not recorded'
    return new Date(value).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
  }
  return <><Dialog.Root open={open} onOpenChange={toggle} modal={false}>
    <Dialog.Trigger asChild>{menuItem?<button ref={anchor} type="button" data-slot="menu-item" className={`${menuItemClass} cursor-pointer aria-expanded:bg-accent`}><Icon name="bell"/><span className="min-w-0 flex-1">Updates</span><MenuCount value={count}/></button>:<button ref={anchor} type="button" className="notification-trigger" aria-label={`Notifications${count?`, ${count} unread`:''}`} title="Notifications"><Bell size={19}/>{count>0&&<span className="notification-badge">{count>99?'99+':count}</span>}</button>}</Dialog.Trigger>
    <Dialog.Portal><Dialog.Content className="notification-panel" style={position}>
      <div className="notification-heading"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="notification-icon-button" aria-label={`Close ${title.toLowerCase()}`}><X size={18}/></Dialog.Close></div>
      <Dialog.Description className="notification-sr-only">{menuItem?'Admin updates and comments for your assigned work.':designer?'Admin updates, comments and project messages for your assigned work.':'Unread project messages.'}</Dialog.Description>
      {designer&&<div className="notification-tabs" role="tablist" aria-label="Notification type">{kinds.map(value=><button type="button" key={value} role="tab" id={`notification-${value}-tab`} aria-controls={`notification-${value}-panel`} aria-selected={kind===value} tabIndex={kind===value?0:-1} onKeyDown={event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const at=kinds.indexOf(value),next=event.key==='Home'?kinds[0]:event.key==='End'?kinds.at(-1):kinds[(at+(event.key==='ArrowRight'?1:-1)+kinds.length)%kinds.length];setKind(next);document.getElementById(`notification-${next}-tab`)?.focus()}}} onClick={()=>setKind(value)}>{value==='system'?<Bell size={15}/>:<MessageSquare size={15}/>} {LABELS[value]}{unread[value]>0&&<span>{unread[value]}</span>}</button>)}</div>}
      <div className="notification-toolbar"><span>{feed||kind==='messages'?`${unread[kind]} unread`:'Loading…'}</span>{kind!=='messages'&&<button type="button" disabled={reading||!feed?.unread[kind]} onClick={()=>read()}><CheckCheck size={14}/>Mark read</button>}</div>
      {(kind==='messages'?messages.error:error)&&<div className="notification-error" role="alert">{kind==='messages'?messages.error:error}<button type="button" onClick={reload}><RefreshCw size={14}/>Retry</button></div>}
      <div className="notification-items" role={designer?'tabpanel':undefined} id={`notification-${kind}-panel`} aria-labelledby={designer?`notification-${kind}-tab`:undefined} tabIndex={0}>
        {kind==='messages'&&messages.projects.map(item=><button type="button" key={item.project_id} className="notification-item is-unread" onClick={()=>{setOpen(false);messages.open({id:item.project_id,name:item.project_name})}}><span className="notification-sender">{item.latest.sender_name}</span><strong>{item.project_name}</strong><small>{item.unread} unread</small><p className="notification-preview">{item.latest.body}</p><time dateTime={item.latest.created_at}>{new Date(item.latest.created_at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</time></button>)}
        {instructions.length>0&&<div className="notification-saved-instructions"><h3>Saved Admin instructions</h3>{instructions.map(item=><button type="button" key={item.id} className="notification-item" onClick={()=>openInstructions(item)}><span className="notification-sender">VED Admin</span><strong>{item.project_name}</strong><p className="notification-preview">{item.body}</p><small>Saved project instructions</small></button>)}</div>}
        {items.map(item=><button type="button" key={item.id} className={`notification-item${item.unread?' is-unread':''}`} onClick={()=>openReport(item)}><span className="notification-sender">{item.sender_name || 'VED Admin'}</span><strong>{item.title}</strong>{item.context&&<small>{item.context}</small>}<p className="notification-preview">{item.body}</p><time dateTime={item.created_at}>{timeText(item.created_at)}</time></button>)}
        {kind==='comments'&&allItems.length>items.length&&<button type="button" className="notification-more" onClick={()=>setCommentLimit(current=>current+50)}>Show older comments ({allItems.length-items.length} more)</button>}
        {(kind==='messages'?!messages.projects.length&&!messages.error:feed&&!items.length&&!instructions.length&&!error)&&<div className="notification-empty"><Icon name="bell-off" className="mb-3.5 size-12"/><strong>{kind==='comments'?'No comments yet':'You’re all caught up'}</strong><p>{kind==='comments'?'Admin review comments and project instructions will appear here.':kind==='messages'?'New project messages will appear here. Read earlier ones from the project.':'Important updates from Admin will appear here.'}</p></div>}
      </div>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>{report&&<AccountDialog title={report.title} description={report.loading?'Loading report…':report.context||'System report'} onClose={closeReport}>
    {reportError&&<p role="alert">{reportError}</p>}{!report.loading&&!reportError&&<div className="notification-report">{report.kind==='comments'?report.changes.map(change=><div key={change.id}><strong>{report.author}</strong><small>{timeText(change.created_at || report.created_at)}</small><p>{change.description}</p></div>):<><small>{report.author} · {timeText(report.created_at)}</small><p>{report.effect}</p><ul>{report.changes.map(change=><li key={change.id}><strong>{change.title}</strong>{change.item_number&&<small>{change.item_number}</small>}<p>{change.description}</p>{change.current_price&&<small>Current price: {change.current_price.currency} {Number(change.current_price.amount).toLocaleString()} / {displayUnit(change.current_price.unit)}</small>}</li>)}</ul></>}{report.href&&report.kind==='comments'&&<a href={report.href} onClick={()=>setReport(null)}>{report.href.includes('/interpretation/')?'Open workspace':'Open project'}</a>}<button type="button" onClick={()=>{setReport(null);setOpen(true)}}>Back to {title.toLowerCase()}</button></div>}
  </AccountDialog>}</>
}
