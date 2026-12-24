import { cn } from '../../lib/utils.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { legendDisplayName, groupLegendChoices, legendSourceSuffix } from '../../api/legendChoices.js'
import { approveLabellingRevision, fetchLabellingPageImage, getLabellingPage, getLabellingSuggestions, saveLabellingRevision } from '../../api/symbolLabelling.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Combobox } from '../../components/ui/combobox.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { Dialog, DialogContent, DialogTitle } from '../../components/ui/dialog.jsx'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../components/ui/dropdown-menu.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { Skeleton } from '../../components/ui/skeleton.jsx'
import { focusBack } from '../../lib/focusBack.js'
import { NextStepCard } from '../projects/ProjectProgress.jsx'
import { onDay } from '../projects/projectSteps.js'
import { count } from './catalogWords.js'
import { LabellingCanvas } from './LabellingCanvas.jsx'
import { CONFIDENT_SCORE, duplicateItem, historyCommit, historyRedo, historyStart, historyUndo, itemProblem, newItemId, nudge, pendingSuggestions, pushRecent, round, SHORTCUTS, stepSelection, stepSuggestion, suggestionToItem, summarize, toPayloadItem } from './labellingGeometry.js'

const OTHER = 'other' // The choice for a symbol that is not in the legend.
const TOOLS = [['select', 'Select'], ['symbol', 'Draw a box'], ['ignore', 'Skip an area']]
const NAME_FIELD = 'sheet-symbol-name'

function usePicture(pageId) {
  const [state, setState] = useState({ url: null, image: null, error: '' })
  useEffect(() => {
    if (!pageId) return undefined
    let url = null
    const controller = new AbortController(), element = new window.Image()
    fetchLabellingPageImage(pageId, { signal: controller.signal }).then(blob => {
      if (controller.signal.aborted) return
      url = URL.createObjectURL(blob); setState({ url, image: null, error: '' })
      element.onload = () => setState({ url, image: element, error: '' })
      element.src = url
    }).catch(problem => { if (!controller.signal.aborted) setState({ url: null, image: null, error: problem.message }) })
    return () => { controller.abort(); element.onload = null; if (url) URL.revokeObjectURL(url) }
  }, [pageId])
  return state
}

/** The legend of the same building, beside the plan or below it. */
function LegendSheet({ ids, group }) {
  const [chosen, setChosen] = useState(ids[0]), picture = usePicture(chosen)
  if (!ids.length) return <aside aria-label="Legend sheet"><h3 className="m-0 text-[19px] leading-tight font-semibold">Legend sheet</h3><p className="mt-1.5 mb-0 leading-normal text-muted-foreground">There is none for {group} yet. Add one, and it shows here.</p></aside>
  return <aside aria-label="Legend sheet" className="min-w-0">
    <h3 className="m-0 mb-2 text-[19px] leading-tight font-semibold">Legend sheet</h3>
    {ids.length > 1 && <div role="group" aria-label="Legend sheets" className="mb-2 flex flex-wrap gap-2">{ids.map((id, index) => <Button key={id} variant={chosen === id ? 'secondary' : 'outline'} aria-pressed={chosen === id} onClick={() => setChosen(id)}>{index + 1}</Button>)}</div>}
    {picture.error ? <p role="alert" className="m-0 text-destructive">{picture.error}</p> : picture.url ? <a href={picture.url} target="_blank" rel="noreferrer" className="block rounded-lg focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring"><img src={picture.url} alt={`Symbol legend of ${group}. Opens at full size in a new tab.`} className="block max-h-150 w-full rounded-lg border border-border bg-white object-contain"/></a> : <Skeleton className="h-60"/>}
  </aside>
}

function Shortcuts({ onClose }) {
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}><DialogContent aria-describedby={undefined} className="max-w-215" onCloseAutoFocus={focusBack('sheet-more')}>
    <DialogTitle>Keyboard shortcuts</DialogTitle>
    <dl className="mt-4 mb-0 columns-2 gap-x-9 phone:columns-1">{SHORTCUTS.map(([keys, action]) => <div key={keys} className="grid break-inside-avoid grid-cols-[92px_minmax(0,1fr)] gap-x-3 py-1.25"><dt className="font-semibold">{keys}</dt><dd className="m-0">{action}</dd></div>)}</dl>
    <Button variant="outline" className="mt-5" onClick={onClose}>Close</Button>
  </DialogContent></Dialog>
}

const typing = target => ['INPUT', 'SELECT', 'TEXTAREA'].includes(target?.tagName) || target?.isContentEditable
const elsewhere = target => Boolean(target?.closest?.('[role="dialog"],[role="alertdialog"],[role="menu"]'))
const pressable = target => Boolean(target?.closest?.('button,a,summary'))

/** One sheet: draw a box around every symbol, name it, and send the sheet for approval. A sheet that was sent
 *  or approved opens for reading. `onNext` opens the next sheet to label, when there is one. */
export function LabellingSheet({ pageId, name, capabilities, userId, legends, onChanged, onDirty, onNext }) {
  const [page, setPage] = useState(null), [failed, setFailed] = useState('')
  const [doc, setDoc] = useState(() => historyStart([])), [savedItems, setSavedItems] = useState(doc.items)
  const [selectedId, setSelectedId] = useState(null), [suggestionId, setSuggestionId] = useState(null)
  const [chosenTool, setTool] = useState('select'), [oneAfterAnother, setOneAfterAnother] = useState(true)
  const [activeLabel, setActiveLabel] = useState(null), [recent, setRecent] = useState([])
  const [panHeld, setPanHeld] = useState(false), [changing, setChanging] = useState(false)
  const [notice, setNotice] = useState(null), [busy, setBusy] = useState(false), [open, setOpen] = useState('') // notice: { text, bad, conflict }
  const [suggested, setSuggested] = useState({ items: [], error: false })
  const [dismissed, setDismissed] = useState(() => new Set()), [showSuggestions, setShowSuggestions] = useState(true)
  const canvas = useRef(null), sheet = useRef(null), work = useRef(null)
  const picture = usePicture(pageId)
  const items = doc.items, dirty = items !== savedItems
  const sent = ['complete', 'approved'].includes(page?.state)
  const readOnly = !capabilities.can_label || (sent && !changing)
  const tool = readOnly ? 'select' : chosenTool

  const apply = useCallback(result => {
    const loaded = result.latest_revision?.items || []
    setPage(result); setDoc(historyStart(loaded)); setSavedItems(loaded); setSelectedId(null); setChanging(false)
  }, [])
  useEffect(() => {
    const controller = new AbortController(), { signal } = controller
    getLabellingPage(pageId, { signal }).then(result => { if (!signal.aborted) apply(result) }, problem => { if (!signal.aborted) setFailed(problem.message) })
    return () => controller.abort()
  }, [pageId, apply])
  useEffect(() => { onDirty(dirty) }, [dirty, onDirty])

  // The same name from several legend sheets is one symbol: it is listed once, under the id the server keeps.
  const groups = useMemo(() => groupLegendChoices(legends.filter(row => row.is_active)), [legends])
  const names = useMemo(() => [...groups.map(group => ({ id: group.id, label: group.displayName, description: group.aliases.length > 1 ? `On ${group.aliases.length} legend sheets` : legendSourceSuffix(group.name).replace(/[[\]]/g, '') })), { id: OTHER, label: 'Not in the legend', description: 'Type its name yourself' }], [groups])
  const oneId = useMemo(() => { const lookup = new Map(groups.flatMap(group => group.aliases.map(alias => [alias.id, group.id]))); return id => lookup.get(id) ?? id }, [groups])
  const nameOf = useCallback(id => { const row = legends.find(legend => legend.id === id); return row ? legendDisplayName(row.name) : 'A symbol that was turned off' }, [legends])

  // Only a training set shows suggestions. The other sets measure the software, so they are labelled without its help.
  const mayAsk = Boolean(page) && !readOnly && page.set_purpose === 'training'
  useEffect(() => {
    if (!mayAsk) return undefined
    const controller = new AbortController(), { signal } = controller
    getLabellingSuggestions(pageId, { signal }).then(result => { if (!signal.aborted) setSuggested({ items: result.items, error: false }) }, () => { if (!signal.aborted) setSuggested({ items: [], error: true }) })
    return () => controller.abort()
  }, [pageId, mayAsk])
  const pending = useMemo(() => mayAsk ? pendingSuggestions(suggested.items, items, dismissed) : [], [mayAsk, suggested, items, dismissed])
  const shown = showSuggestions ? pending : [], suggestion = shown.find(one => one.id === suggestionId) || null
  const sure = shown.filter(one => one.score >= CONFIDENT_SCORE)
  const unnamed = useMemo(() => new Set(items.filter(itemProblem).map(item => item.id)), [items])
  const selected = items.find(item => item.id === selectedId) || null
  const counts = summarize(items)

  const commit = (change, key = null) => setDoc(current => historyCommit(current, change(current.items), key))
  const update = (id, patch, key = null) => commit(current => current.map(item => item.id === id ? { ...item, ...patch } : item), key)
  const labelled = label => label?.catalog_legend_id ? { catalog_legend_id: label.catalog_legend_id, out_of_catalog_text: undefined } : { catalog_legend_id: undefined, out_of_catalog_text: label?.out_of_catalog_text ?? '' }
  const labelFrom = choice => choice === OTHER ? { out_of_catalog_text: '' } : { catalog_legend_id: Number(choice) }
  const choiceOf = label => label?.catalog_legend_id ? oneId(label.catalog_legend_id) : label?.out_of_catalog_text !== undefined ? OTHER : ''
  const toSheet = () => setTimeout(() => sheet.current?.focus({ preventScroll: true }))
  const toName = () => setTimeout(() => document.getElementById(NAME_FIELD)?.focus())

  function choose(label, rename = false) {
    setActiveLabel(label)
    if (label.catalog_legend_id) setRecent(current => pushRecent(current, label.catalog_legend_id))
    if (rename && selected?.kind === 'symbol') update(selected.id, labelled(label))
  }
  function draw(box, kind) {
    const item = { id: newItemId(), kind, ...round(box), ...(kind === 'symbol' && activeLabel ? labelled(activeLabel) : {}) }
    commit(current => [...current, item]); setSelectedId(item.id); setSuggestionId(null)
    if (!oneAfterAnother) setTool('select')
  }
  function remove(id) { commit(current => current.filter(item => item.id !== id)); setSelectedId(null); toSheet() }
  function duplicate() { const copy = duplicateItem(selected, page.width, page.height); commit(current => [...current, copy]); setSelectedId(copy.id) }

  function showSuggestion(target) {
    setSuggestionId(target?.id ?? null)
    if (target) { setSelectedId(null); setTool('select'); canvas.current?.focusOn(target) }
  }
  const after = one => { const target = stepSuggestion(shown, one.id, 1); return target && target.id !== one.id ? target : null }
  function accept(one, label = { catalog_legend_id: one.catalog_legend_id }) {
    const next = after(one)
    commit(current => [...current, { ...suggestionToItem(one), ...labelled(label) }])
    if (label.catalog_legend_id) setRecent(current => pushRecent(current, label.catalog_legend_id))
    showSuggestion(next)
  }
  function dismiss(one) { const next = after(one); setDismissed(current => new Set(current).add(one.id)); showSuggestion(next) }
  function acceptSure() {
    if (!sure.length) { setNotice({ text: `No suggestion has a score of ${CONFIDENT_SCORE.toFixed(2)} or more.` }); return }
    commit(current => [...current, ...sure.map(one => suggestionToItem(one))]); setSuggestionId(null)
    setNotice({ text: `Accepted ${count(sure.length, 'suggestion', 'suggestions')} with a score of ${CONFIDENT_SCORE.toFixed(2)} or more. Check each one, then draw the symbols the software missed.` })
  }

  function complete() { // Every box needs a name before it can be saved.
    if (!unnamed.size) return true
    const first = items.find(item => unnamed.has(item.id))
    setTool('select'); setSuggestionId(null); setSelectedId(first.id); canvas.current?.focusOn(first)
    setNotice({ bad: true, text: `${count(unnamed.size, 'box has', 'boxes have')} no name yet, and a red line around ${unnamed.size === 1 ? 'it' : 'them'}. Name ${unnamed.size === 1 ? 'it' : 'them'} first.` })
    return false
  }
  async function send(request) {
    setBusy(true); setNotice(null)
    try { await request(); apply(await getLabellingPage(pageId)); onChanged(); return true } catch (problem) { setNotice({ bad: true, text: problem.message, conflict: problem.status === 409 }); return false } finally { setBusy(false) }
  }
  const save = markComplete => { if (!readOnly && !busy && complete()) send(() => saveLabellingRevision(pageId, { baseRevisionNumber: page.latest_revision_number, items: items.map(toPayloadItem), markComplete })).then(done => { if (done) { setOpen(''); if (markComplete) toSheet() } }) }
  const ask = () => { if (!readOnly && !busy && complete()) { setNotice(null); setOpen('send') } }
  const approve = () => send(() => approveLabellingRevision(pageId, page.latest_revision.id)).then(done => { if (done) toSheet() })
  const newest = () => { setNotice(null); getLabellingPage(pageId).then(apply, problem => setNotice({ bad: true, text: problem.message })) }

  // The keys of SHORTCUTS. Bound again on every render, so they always see what is on screen.
  useEffect(() => {
    function down(event) {
      const { key, target } = event, control = event.ctrlKey || event.metaKey, lower = key.toLowerCase()
      if (!page || elsewhere(target)) return
      if (control && lower === 's') { event.preventDefault(); if (dirty) save(false); return }
      if (control && key === 'Enter') { event.preventDefault(); ask(); return }
      if (typing(target)) { if (key === 'Escape') toSheet(); return }
      if (key === ' ') { if (!pressable(target)) { event.preventDefault(); setPanHeld(true) } return }
      if (control && !readOnly && (lower === 'z' || lower === 'y')) { event.preventDefault(); setDoc(lower === 'y' || event.shiftKey ? historyRedo : historyUndo); return }
      if (control && lower === 'd') { event.preventDefault(); if (selected && !readOnly) duplicate(); return }
      if (control || event.altKey) return
      if (key === '?') { setOpen('keys'); return }
      if (key === 'Escape') { canvas.current?.cancelDraft(); setSelectedId(null); setSuggestionId(null); return }
      // Tab moves through the boxes only on the sheet itself, and leaves it after the last one.
      if (key === 'Tab') { if (target !== sheet.current) return; const next = stepSelection(items, selectedId, event.shiftKey ? -1 : 1); if (next) event.preventDefault(); setSuggestionId(null); setSelectedId(next); return }
      if (key === '+' || key === '=') { canvas.current?.zoomBy(1.25); return }
      if (key === '-' || key === '_') { canvas.current?.zoomBy(0.8); return }
      if (key === '0') { canvas.current?.fit(); return }
      if (readOnly) return
      if ((key === 'Delete' || key === 'Backspace') && selected) { event.preventDefault(); remove(selected.id); return }
      if (key.startsWith('Arrow') && selected) {
        event.preventDefault()
        const step = event.shiftKey ? 10 : 1, [dx, dy] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[key]
        update(selected.id, round(nudge(selected, dx, dy, page.width, page.height)), `nudge:${selected.id}`)
        return
      }
      if (/^[1-9]$/.test(key)) { const id = recent[Number(key) - 1]; if (id) choose({ catalog_legend_id: id }, true); return }
      if (mayAsk && ['n', 'a', 'x', 's'].includes(lower)) {
        if (lower === 'n') showSuggestion(stepSuggestion(shown, suggestionId, event.shiftKey ? -1 : 1))
        else if (lower === 's') setShowSuggestions(value => !value)
        else if (lower === 'a' && event.shiftKey) acceptSure()
        else if (lower === 'a' && suggestion) accept(suggestion)
        else if (lower === 'x' && suggestion) dismiss(suggestion)
        return
      }
      if (lower === 'v') setTool('select')
      else if (lower === 'b') setTool('symbol')
      else if (lower === 'i') setTool('ignore')
      else if (lower === 'c') setOneAfterAnother(value => !value)
      else if (lower === 'l') { event.preventDefault(); if (selected?.kind !== 'symbol') setTool('symbol'); toName() }
    }
    const up = event => { if (event.key === ' ') setPanHeld(false) }
    window.addEventListener('keydown', down); window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  })

  if (failed) return <Empty role="alert"><EmptyTitle>The sheet did not open</EmptyTitle><EmptyDescription className="mb-0">{failed}</EmptyDescription></Empty>
  if (!page) return <Loading label={`Opening ${name}…`}><Skeleton className="h-32 rounded-xl"/><Skeleton className="h-11 w-2/3"/><Skeleton className="h-120 rounded-xl"/></Loading>

  const mine = userId != null && page.latest_revision?.author_user_id === userId
  const card = !readOnly ? pending.length && showSuggestions ? { kind: 'next', lead: 'Next step', title: `Check ${count(pending.length, 'suggestion', 'suggestions')} on ${name}`, text: 'Dashed boxes come from the software. Accept a box that fits its symbol. Remove one that does not.', button: <Button className="min-h-12.5" onClick={() => { showSuggestion(stepSuggestion(shown, suggestionId, 1)); toSheet(); work.current?.scrollIntoView?.({ block: 'start' }) }}>Show the next one</Button> }
      : !items.length ? { kind: 'next', lead: 'Next step', title: `Draw a box around each symbol on ${name}`, text: 'Choose a name first. Every new box gets it until you choose another one.', button: tool !== 'symbol' && <Button className="min-h-12.5" onClick={() => { setTool('symbol'); toName() }}>Draw a box</Button> }
        : { kind: 'next', lead: 'Next step', title: `Send ${name} for approval`, text: 'First look for symbols that have no box yet, and draw those boxes.', send: true, button: <Button className="min-h-12.5" disabled={busy} onClick={ask}>Send for approval</Button> }
    : page.state === 'approved' ? { kind: 'done', lead: `Approved ${onDay(page.approval?.approved_at)}`, title: `${name} is approved`, text: page.set_purpose === 'training' ? 'VED can train the software with these boxes.' : 'VED measures the software with these boxes.' }
      : page.state === 'complete' ? capabilities.can_approve && !mine ? { kind: 'next', lead: 'Next step', title: `Approve the boxes on ${name}`, text: 'Check that every symbol has a box and the right name.', button: <Button className="min-h-12.5" disabled={busy} onClick={approve}>{busy ? 'Approving…' : 'Approve the boxes'}</Button> }
        : { kind: 'done', lead: 'Waiting for approval', title: `${name} was sent`, text: 'VED uses the sheet only after approval. Nobody approves the boxes they drew.' }
        : { kind: 'done', lead: 'Not finished', title: `${name} is still being labelled`, text: 'You can approve it after its boxes are sent.' }

  // The bar above the sheet says what to do with what is selected.
  const naming = readOnly ? null : tool === 'symbol' ? 'new' : tool !== 'select' ? null : suggestion ? 'suggestion' : selected?.kind === 'symbol' ? 'box' : null
  const label = { new: activeLabel, suggestion, box: selected }[naming]
  function pickName(choice) {
    if (naming === 'suggestion') accept(suggestion, labelFrom(choice))
    else choose(labelFrom(choice), naming === 'box' || (Boolean(selected) && unnamed.has(selected.id)))
    if (choice === OTHER) setTimeout(() => document.getElementById('sheet-own-name')?.focus()); else toSheet()
  }
  function writeName(text) {
    if (naming === 'box') update(selected.id, { out_of_catalog_text: text }, `text:${selected.id}`); else setActiveLabel({ out_of_catalog_text: text })
  }
  const hint = tool === 'symbol' ? activeLabel ? 'Drag a box around each symbol with this name.' : 'Choose a name, then drag a box around each symbol.'
    : tool === 'ignore' ? 'Drag a box around an area the software should ignore.'
      : suggestion ? `Suggested by the software. Score ${suggestion.score.toFixed(2)}.`
        : selected?.kind === 'ignore' ? 'The software ignores this area.'
          : selected ? readOnly ? selected.catalog_legend_id ? nameOf(selected.catalog_legend_id) : `${selected.out_of_catalog_text}, not in the legend` : unnamed.has(selected.id) ? 'This box has no name yet.' : 'What is in this box?'
            : readOnly ? 'Select a box to see its name.' : 'Select a box to check its name.'
  const kinds = [...items.filter(item => item.kind === 'symbol').reduce((all, item) => { const key = item.catalog_legend_id ? nameOf(item.catalog_legend_id) : `${item.out_of_catalog_text}, not in the legend`; return all.set(key, (all.get(key) || 0) + 1) }, new Map())].sort(([a], [b]) => a.localeCompare(b))

  return <section aria-label="Open sheet" className="@container min-w-0">
    <NextStepCard next={card}>{card.button || (card.kind === 'done' && onNext && <Button variant="outline" onClick={onNext}>Open the next sheet</Button>)}</NextStepCard>
    <div className="mt-4 flex flex-col gap-3 empty:hidden">
      {notice && <Alert variant={notice.bad ? 'destructive' : 'default'} icon={notice.bad ? 'alert' : 'check'}>{notice.text}{notice.conflict && <Button variant="outline" className="mt-3 flex" onClick={newest}>Open the newest boxes without mine</Button>}</Alert>}
      {picture.error && <Alert variant="destructive">{picture.error}</Alert>}
      {mayAsk && suggested.error && <Alert variant="warning">The suggestions did not load. You can still draw the boxes yourself.</Alert>}
    </div>
    <div className="mt-6 grid grid-cols-1 items-start gap-x-8 gap-y-7 @min-[1080px]:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5">
          <div className="min-w-0"><h2 className="m-0 text-[25px] leading-tight font-semibold">{name}</h2><p className="mt-0.5 mb-0 text-[15px] text-muted-foreground wrap-anywhere">{page.project_group}, {page.width} by {page.height} pixels{page.approval && !page.approval.is_latest && '. An earlier version is approved'}</p></div>
          <div className="flex flex-wrap items-center gap-2.5">
            <p role="status" className="m-0 text-muted-foreground">{dirty ? 'Changes not saved' : page.latest_revision_number ? `Saved, version ${page.latest_revision_number}` : readOnly ? '' : 'Nothing to save yet'}</p>
            {!readOnly && <Button variant="outline" disabled={busy || !dirty} onClick={() => save(false)}>{busy ? 'Saving…' : 'Save'}</Button>}
            {!readOnly && !card.send && <Button variant="outline" disabled={busy} onClick={ask}>Send for approval</Button>}
            {readOnly && sent && capabilities.can_label && <Button variant="outline" onClick={() => setChanging(true)}><Icon name="edit"/>Change the boxes</Button>}
          </div>
        </div>
        {!readOnly && <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div role="group" aria-label="Tools" className="flex rounded-md border border-input">{TOOLS.map(([id, label]) => <button key={id} type="button" aria-pressed={tool === id} onClick={() => { setTool(id); if (id !== 'select') { setSelectedId(null); setSuggestionId(null) } }} className="min-h-11 cursor-pointer border-0 bg-transparent px-3.5 font-semibold text-foreground transition-colors duration-150 first:rounded-l-[5px] last:rounded-r-[5px] hover:bg-accent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-secondary aria-pressed:text-secondary-foreground">{label}</button>)}</div>
          <div className="flex flex-wrap items-center">
            <Button variant="ghost" className="px-2.5" disabled={!doc.past.length} onClick={() => setDoc(historyUndo)}><Icon name="undo"/>Undo</Button>
            <Button variant="ghost" className="px-2.5" disabled={!doc.future.length} onClick={() => setDoc(historyRedo)}><Icon name="redo"/>Redo</Button>
            <DropdownMenu><DropdownMenuTrigger asChild><Button id="sheet-more" variant="ghost" className="px-2.5"><Icon name="more"/>More</Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-76">
                {mayAsk && <DropdownMenuCheckboxItem checked={showSuggestions} onCheckedChange={setShowSuggestions}>Show the suggestions</DropdownMenuCheckboxItem>}
                <DropdownMenuCheckboxItem checked={oneAfterAnother} onCheckedChange={setOneAfterAnother}>Keep drawing after a box</DropdownMenuCheckboxItem>
                <DropdownMenuItem onSelect={() => setOpen('keys')}>Keyboard shortcuts</DropdownMenuItem>
              </DropdownMenuContent></DropdownMenu>
          </div>
        </div>}
        {/* The bar keeps its height, so the sheet stays still under the pointer. On a narrow page it is below the sheet. */}
        <div ref={work} className="mt-3 flex scroll-mt-4 flex-col">
        <div className="flex min-h-18.5 items-center gap-4 rounded-t-lg bg-muted px-4 py-3 @max-[660px]:order-2 @max-[660px]:mt-2 @max-[660px]:flex-wrap @max-[660px]:gap-y-2.5 @max-[660px]:last:rounded-b-lg">
          <p role="status" className="m-0 min-w-0 flex-1 font-medium wrap-anywhere @max-[660px]:basis-full">{hint}</p>
          {naming && <div className={cn('flex min-w-0 gap-2 @max-[660px]:w-full @max-[660px]:flex-wrap', choiceOf(label) === OTHER ? 'w-90' : 'w-65')}>
            <Combobox id={NAME_FIELD} aria-label={naming === 'new' ? 'Name for new boxes' : 'Name of this box'} className="min-w-0 flex-1 @max-[660px]:basis-50" options={names} value={choiceOf(label)} placeholder="Choose a name" onChange={pickName}/>
            {choiceOf(label) === OTHER && <Input id="sheet-own-name" aria-label="Words on the legend" placeholder="Words on the legend" className="min-w-0 flex-1 @max-[660px]:basis-50" maxLength={200} value={label.out_of_catalog_text} onChange={event => writeName(event.target.value)}/>}
          </div>}
          {!readOnly && tool === 'select' && <div className="flex shrink-0 gap-2 empty:hidden">
            {suggestion && <Button variant="secondary" onClick={() => accept(suggestion)}>Accept</Button>}
            {suggestion && <Button variant="outline" onClick={() => dismiss(suggestion)}>Remove</Button>}
            {selected?.kind === 'symbol' && <Button variant="outline" onClick={duplicate}>Copy</Button>}
            {selected && <Button variant="outline" onClick={() => remove(selected.id)}>Remove</Button>}
            {!suggestion && !selected && sure.length > 0 && <Button variant="outline" onClick={acceptSure}>Accept {sure.length} with a score of {CONFIDENT_SCORE.toFixed(2)} or more</Button>}
          </div>}
        </div>
        {!readOnly && <div role="group" aria-label="Names you used" className="flex min-h-14.5 items-center gap-1.5 overflow-x-auto bg-muted px-4 pb-3 @max-[660px]:order-3 @max-[660px]:rounded-b-lg">{!recent.length && <p className="m-0 text-muted-foreground">The names you use stay here, for one click or the keys 1 to 9.</p>}{recent.map((id, index) => <Button key={id} variant={activeLabel?.catalog_legend_id === id ? 'secondary' : 'outline'} aria-pressed={activeLabel?.catalog_legend_id === id} className="px-3" onClick={() => choose({ catalog_legend_id: id }, true)}><span className="opacity-70">{index + 1}</span>{nameOf(id)}</Button>)}</div>}
        <div ref={sheet} tabIndex={0} role="group" aria-label={`Picture of ${name}. Tab moves through its boxes.`} className="focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <LabellingCanvas ref={canvas} image={picture.image} imageWidth={page.width} imageHeight={page.height} items={items} selectedId={selectedId} mode={tool} readOnly={readOnly} panHeld={panHeld} problemIds={unnamed} suggestions={shown} selectedSuggestionId={suggestion?.id ?? null}
            onSelectSuggestion={id => { setSuggestionId(id); setSelectedId(null) }} onSelect={id => { setSelectedId(id); setSuggestionId(null) }} onCreate={draw} onChange={(id, box) => update(id, round(box))}>
            {[count(counts.symbols, 'box', 'boxes'), pending.length > 0 && count(pending.length, 'suggestion', 'suggestions'), counts.ignore > 0 && count(counts.ignore, 'skipped area', 'skipped areas'), counts.problems > 0 && `${counts.problems} without a name`].filter(Boolean).join(', ')}
          </LabellingCanvas>
        </div>
        </div>
      </div>
      <LegendSheet key={page.legend_page_ids.join()} ids={page.legend_page_ids} group={page.project_group}/>
    </div>
    {open === 'keys' && <Shortcuts onClose={() => setOpen('')}/>}
    {open === 'send' && <ConfirmDialog title={`Send ${name} for approval?`} description={pending.length ? `${count(pending.length, 'suggestion is', 'suggestions are')} still open. Open suggestions are not sent.` : 'Someone else checks the boxes before VED uses them.'} confirm="Send for approval" keep="Keep labelling" busy={busy} error={notice?.bad ? notice.text : ''} onClose={() => setOpen('')} onConfirm={() => save(true)}>
      {items.length ? <dl className="m-0 max-h-70 overflow-y-auto">{[...kinds, counts.ignore && ['Skipped areas', counts.ignore]].filter(Boolean).map(([label, amount]) => <div key={label} className="flex justify-between gap-4 border-b border-border py-2.5"><dt className="min-w-0 wrap-anywhere">{label}</dt><dd className="m-0 tabular-nums">{amount}</dd></div>)}</dl> : <p className="m-0">This sheet has no boxes. Send it like this only when it has no symbols.</p>}
    </ConfirmDialog>}
  </section>
}
