import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { listAdminLegends } from '../../api/adminLegends.js'
import { groupLegendChoices, legendDisplayName, legendSourceSuffix } from '../../api/legendChoices.js'
import {
  approveLabellingRevision,
  createLabellingSet,
  exportLabellingSet,
  fetchLabellingPageImage,
  getLabellingCapabilities,
  getLabellingPage,
  getLabellingSet,
  getLabellingSuggestions,
  listLabellingSets,
  PROJECT_GROUP_PATTERN,
  saveLabellingRevision,
  uploadLabellingPage,
} from '../../api/symbolLabelling.js'
import { Button } from '../../components/ui/button.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { LabellingCanvas } from './LabellingCanvas.jsx'
import { SearchableSelect } from './SearchableSelect.jsx'
import {
  CONFIDENT_SCORE,
  duplicateItem,
  historyCommit,
  historyRedo,
  historyStart,
  historyUndo,
  itemProblem,
  newItemId,
  nextSelection,
  nudge,
  pendingSuggestions,
  pushRecent,
  round,
  SHORTCUTS,
  stepSuggestion,
  suggestionToItem,
  summarize,
  toPayloadItem,
} from './labellingGeometry.js'
import './labelling.css'

const STATE_LABELS = { unlabelled: 'Not started', in_progress: 'In progress', complete: 'Complete — awaiting approval', approved: 'Approved' }
const PURPOSE_LABELS = { sealed_test: 'Sealed test set', validation: 'Validation set', training: 'Training set' }

/** `page`: a Designer opens this as a page of its own. An Admin opens it as a part of Settings. */
export function AdminSymbolLabelling({ page = false }) {
  const [capabilities, setCapabilities] = useState(null)
  const [sets, setSets] = useState([])
  const [setId, setSetId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [pageId, setPageId] = useState(null)
  const [legends, setLegends] = useState([])
  const [error, setError] = useState('')

  const reloadSets = useCallback(() => listLabellingSets().then(setSets, (problem) => setError(problem.message)), [])
  const reloadSet = useCallback((id) => getLabellingSet(id).then(setDetail, (problem) => setError(problem.message)), [])

  useEffect(() => {
    let active = true
    getLabellingCapabilities().then(async (granted) => {
      if (!active) return
      setCapabilities(granted)
      if (!granted.can_label && !granted.can_approve) return
      await reloadSets()
      if (granted.can_label) listAdminLegends().then((rows) => active && setLegends(rows)).catch(() => {})
    }).catch((problem) => active && setError(problem.message))
    return () => { active = false }
  }, [reloadSets])
  useEffect(() => { if (setId) reloadSet(setId) }, [setId, reloadSet])

  async function download() {
    try {
      const data = await exportLabellingSet(setId)
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
      const link = Object.assign(document.createElement('a'), { href: url, download: `labelling-set-${setId}-export.json` })
      link.click()
      URL.revokeObjectURL(url)
    } catch (problem) { setError(problem.message) }
  }

  if (capabilities && !capabilities.can_label && !capabilities.can_approve) {
    return <section className="labelling-panel"><h2>Symbol labelling</h2>
      <p>Only Admins, Designers and the assigned Dataset Approver can open labelling sets.</p></section>
  }
  if (pageId) {
    return <LabellingWorkspace pageId={pageId} capabilities={capabilities} legends={legends}
      onClose={() => { setPageId(null); reloadSet(setId); reloadSets() }} />
  }
  const layouts = detail?.pages.filter((page) => page.page_kind === 'layout') || []
  const legendSheets = detail?.pages.filter((page) => page.page_kind === 'legend') || []
  return (
    <section className="labelling-panel" aria-label="Symbol labelling">
      <header className="labelling-header">
        <div>{page ? <PageHeading title="Symbol labelling" className="mb-2"/> : <h2>Symbol labelling</h2>}
          <p>Answer keys for measuring and training the symbol detector. Upload floor plans and their legend sheets, draw a box around every symbol and pick its legend entry. Pages count as truth only after an Admin approves them, and nobody approves labels they drew.</p></div>
      </header>
      {error && <p role="alert" className="labelling-error">{error}</p>}
      {!setId && <>
        {capabilities?.can_label && <NewSetForm onCreated={(created) => { setError(''); reloadSets(); setSetId(created.id) }} />}
        <ul className="labelling-set-list">
          {sets.length === 0 && <li>No labelling sets yet. Create one above, then upload floor plans to it.</li>}
          {sets.map((row) => <li key={row.id}><button type="button" onClick={() => { setError(''); setSetId(row.id) }}>
            <strong>{row.name}</strong><span>{PURPOSE_LABELS[row.purpose]} · {row.layout_page_count} floor plans to label</span>
            <span>{row.state_counts.approved} approved · {row.state_counts.complete} awaiting approval · {row.state_counts.in_progress} in progress · {row.state_counts.unlabelled} not started</span>
          </button></li>)}
        </ul>
      </>}
      {setId && detail && <div className="labelling-panel">
        <div className="labelling-toolbar">
          <Button variant="ghost" onClick={() => { setSetId(null); setDetail(null) }}>← All sets</Button>
          <h3>{detail.name}</h3>
          <Button variant="outline" onClick={download}>Download approved labels</Button>
        </div>
        {detail.purpose === 'sealed_test' && <p className="labelling-note">Sealed test set: label from scratch. AI proposals are not shown, so the answer key stays independent of the model. Never add pages here that were used to train a model.</p>}
        {detail.purpose === 'validation' && <p className="labelling-note">Validation set: label from scratch. AI proposals are not shown, because these pages tune the detector.</p>}
        {detail.purpose === 'training' && <p className="labelling-note">Training set: where an Admin has generated them, detector suggestions appear as dashed amber boxes. Accept, correct or dismiss each one and draw every symbol it missed; a page is training truth only after approval.</p>}
        {capabilities?.can_label && <UploadPanel setId={setId} existingGroups={[...new Set(detail.pages.map((page) => page.project_group))]}
          onUploaded={() => { reloadSet(setId); reloadSets() }} />}
        <table className="labelling-table"><thead><tr><th>Drawing set</th><th>Floor plan</th><th>Size (px)</th><th>Labels</th><th>Status</th><th /></tr></thead>
          <tbody>{layouts.length === 0 && <tr><td colSpan={6}>No floor plans yet.</td></tr>}
            {layouts.map((page, index) => <tr key={page.id}>
              <td>{page.project_group}</td><td>Floor plan {index + 1}</td><td>{page.width} × {page.height}</td>
              <td>{page.annotation_count}</td><td>{STATE_LABELS[page.state]}</td>
              <td><Button size="sm" onClick={() => setPageId(page.id)}>{capabilities?.can_label ? 'Open' : 'Review'}</Button></td>
            </tr>)}</tbody></table>
        <p className="labelling-hint">Legend sheets: {legendSheets.length ? Object.entries(legendSheets.reduce((counts, page) =>
          ({ ...counts, [page.project_group]: (counts[page.project_group] || 0) + 1 }), {})).map(([group, count]) => `${group} (${count})`).join(', ') : 'none yet — upload one per drawing set so labellers can see it beside the plan.'}</p>
      </div>}
    </section>
  )
}

function NewSetForm({ onCreated }) {
  const [name, setName] = useState('')
  const [purpose, setPurpose] = useState('training')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      onCreated(await createLabellingSet({ name, purpose }))
      setName('')
    } catch (problem) { setMessage(problem.message) } finally { setBusy(false) }
  }
  return (
    <form className="labelling-form" onSubmit={submit} aria-label="New labelling set">
      <h3>New labelling set</h3>
      <label className="labelling-field">Set name<input value={name} maxLength={120} required onChange={(event) => setName(event.target.value)} placeholder="e.g. Residential power plans — batch 2" /></label>
      <label className="labelling-field">Purpose<select value={purpose} onChange={(event) => setPurpose(event.target.value)}>
        <option value="training">Training set</option><option value="validation">Validation set</option><option value="sealed_test">Sealed test set</option>
      </select></label>
      <Button type="submit" disabled={busy || !name.trim()}>Create set</Button>
      {message && <p role="alert" className="labelling-error">{message}</p>}
    </form>
  )
}

export function UploadPanel({ setId, existingGroups, onUploaded }) {
  const [group, setGroup] = useState(existingGroups.at(-1) || '')
  const [pageKind, setPageKind] = useState('layout')
  const [files, setFiles] = useState([])
  const [status, setStatus] = useState([])
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef(null)
  const groupValid = PROJECT_GROUP_PATTERN.test(group.trim())

  function choose(list) {
    const chosen = [...list].filter((file) => ['image/png', 'image/jpeg'].includes(file.type))
    setFiles(chosen)
    setStatus(list.length !== chosen.length ? ['Only PNG and JPEG images can be uploaded; other files were skipped.'] : [])
  }

  async function upload() {
    setBusy(true)
    const results = []
    for (const [index, file] of files.entries()) {
      setStatus([...results, `Uploading ${index + 1} of ${files.length}: ${file.name}…`])
      try {
        const page = await uploadLabellingPage(setId, { file, pageKind, projectGroup: group })
        results.push(`✓ ${file.name} (${page.width} × ${page.height} px)`)
      } catch (problem) { results.push(`✗ ${file.name}: ${problem.message}`) }
    }
    setStatus(results)
    setFiles([])
    if (inputRef.current) inputRef.current.value = ''
    setBusy(false)
    onUploaded()
  }

  return (
    <section className={`labelling-upload${dragging ? ' is-dragging' : ''}`} aria-label="Upload floor plans"
      onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)}
      onDrop={(event) => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files) }}>
      <h4>Upload floor plans or legend sheets</h4>
      <p className="labelling-hint">Files are stored privately and unchanged. Upload the drawing set's legend sheet too, so it shows beside each plan.</p>
      <div className="labelling-upload-fields">
        <label className="labelling-field">Drawing set (building / project)
          <input value={group} maxLength={64} list="labelling-groups" placeholder="e.g. set-28" onChange={(event) => setGroup(event.target.value)} />
          <datalist id="labelling-groups">{existingGroups.map((value) => <option key={value} value={value} />)}</datalist></label>
        <label className="labelling-field">Page type<select value={pageKind} onChange={(event) => setPageKind(event.target.value)}>
          <option value="layout">Floor plan to label</option><option value="legend">Legend sheet (reference)</option></select></label>
        <label className="labelling-field">Images (PNG or JPEG)
          <input ref={inputRef} type="file" accept="image/png,image/jpeg" multiple onChange={(event) => choose(event.target.files)} /></label>
      </div>
      {files.length > 0 && <p className="labelling-hint">{files.length} file(s) ready: {files.map((file) => file.name).join(', ')}</p>}
      {!groupValid && group && <p className="labelling-error">Use letters, numbers, spaces, dots, dashes or underscores (starting with a letter or number).</p>}
      <Button disabled={busy || !files.length || !groupValid} onClick={upload}>Upload {files.length || ''} {pageKind === 'layout' ? 'floor plan(s)' : 'legend sheet(s)'}</Button>
      {status.length > 0 && <ul className="labelling-upload-status" aria-live="polite">{status.map((line, index) => <li key={index}>{line}</li>)}</ul>}
    </section>
  )
}

function useObjectUrl(pageId) {
  const [state, setState] = useState({ url: null, error: '' })
  useEffect(() => {
    if (!pageId) return undefined
    let url = null
    const controller = new AbortController()
    fetchLabellingPageImage(pageId, { signal: controller.signal })
      .then((blob) => { url = URL.createObjectURL(blob); setState({ url, error: '' }) })
      .catch((problem) => { if (problem.name !== 'AbortError') setState({ url: null, error: problem.message }) })
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [pageId])
  return state
}

function useHtmlImage(url) {
  const [image, setImage] = useState(null)
  useEffect(() => {
    if (!url) return undefined
    const element = new window.Image()
    element.onload = () => setImage(element)
    element.src = url
    return () => { element.onload = null }
  }, [url])
  return image
}

const isTyping = (target) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(target?.tagName) || target?.isContentEditable

export function LabellingWorkspace({ pageId, capabilities, legends, onClose }) {
  const [page, setPage] = useState(null)
  const [doc, setDoc] = useState(historyStart([]))
  const [savedItems, setSavedItems] = useState(doc.items)
  const [base, setBase] = useState(0)
  const [selectedId, setSelectedId] = useState(null)
  const [chosenMode, setMode] = useState('symbol')
  const [continuous, setContinuous] = useState(true)
  const [activeLabel, setActiveLabel] = useState(null)
  const [recent, setRecent] = useState([])
  const [panHeld, setPanHeld] = useState(false)
  const [showKeys, setShowKeys] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [legendPageId, setLegendPageId] = useState(null)
  const [suggestionData, setSuggestionData] = useState({ pageId: null, available: false, items: [], detector: null, error: '' })
  const [dismissed, setDismissed] = useState(() => new Set())
  const [suggestionId, setSuggestionId] = useState(null)
  const [showSuggestions, setShowSuggestions] = useState(true)
  const canvasRef = useRef(null)
  const pageImage = useObjectUrl(pageId)
  const image = useHtmlImage(pageImage.url)
  const legendImage = useObjectUrl(legendPageId)
  const readOnly = !capabilities?.can_label
  const mode = readOnly ? 'select' : chosenMode
  const items = doc.items
  const dirty = items !== savedItems

  const apply = useCallback((result) => {
    const loaded = result.latest_revision?.items || []
    setPage(result)
    setDoc(historyStart(loaded))
    setSavedItems(loaded)
    setBase(result.latest_revision_number)
    setLegendPageId((current) => current ?? result.legend_page_ids[0] ?? null)
  }, [])
  const load = useCallback(() => getLabellingPage(pageId).then(apply), [pageId, apply])
  useEffect(() => {
    let active = true
    getLabellingPage(pageId).then((result) => active && apply(result), (problem) => active && setMessage(problem.message))
    return () => { active = false }
  }, [pageId, apply])

  // Identical names from different legend sheets are one symbol: list it once, under its
  // canonical (lowest) id, as the backend stores it. Older labels may hold another copy's id.
  const legendGroups = useMemo(() => groupLegendChoices(legends.filter((row) => row.is_active)), [legends])
  const legendOptions = useMemo(() => legendGroups.map((group) => ({
    id: group.id, label: group.displayName,
    description: group.aliases.length > 1 ? `${group.aliases.length} legend sheets` : legendSourceSuffix(group.name) || `class ${group.class_id}`,
  })), [legendGroups])
  const canonicalLegendId = useMemo(() => {
    const lookup = new Map(legendGroups.flatMap((group) => group.aliases.map((alias) => [alias.id, group.id])))
    return (id) => lookup.get(id) ?? id
  }, [legendGroups])
  const legendName = useCallback((id) => {
    const row = legends.find((legend) => legend.id === id)
    return row ? legendDisplayName(row.name) : `Catalog entry #${id}`
  }, [legends])
  // Detector suggestions: training sets only, for labellers. Sealed test and
  // validation pages are labelled from scratch, so they never request them.
  const suggestionsAllowed = !readOnly && page?.set_purpose === 'training'
  useEffect(() => {
    if (!suggestionsAllowed) return undefined
    const controller = new AbortController()
    getLabellingSuggestions(pageId, { signal: controller.signal }).then(
      (result) => setSuggestionData({ pageId, available: result.available, items: result.items, detector: result.detector, error: '' }),
      (problem) => { if (problem.name !== 'AbortError') setSuggestionData({ pageId, available: false, items: [], detector: null, error: problem.message }) })
    return () => controller.abort()
  }, [pageId, suggestionsAllowed])
  const loadedSuggestions = useMemo(() => (suggestionsAllowed && suggestionData.pageId === pageId ? suggestionData.items : []),
    [suggestionsAllowed, suggestionData, pageId])
  const pending = useMemo(() => pendingSuggestions(loadedSuggestions, items, dismissed), [loadedSuggestions, items, dismissed])
  const shownSuggestions = showSuggestions ? pending : []
  const selectedSuggestion = shownSuggestions.find((suggestion) => suggestion.id === suggestionId) || null

  const problemIds = useMemo(() => new Set(items.filter((item) => itemProblem(item)).map((item) => item.id)), [items])
  const counts = summarize(items)
  const selected = items.find((item) => item.id === selectedId) || null

  const commit = (change, coalesceKey = null) => setDoc((current) => historyCommit(current,
    typeof change === 'function' ? change(current.items) : change, coalesceKey))
  const update = (id, patch, coalesceKey = null) => commit((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)), coalesceKey)
  const labelPatch = (label) => (label?.catalog_legend_id
    ? { catalog_legend_id: label.catalog_legend_id, out_of_catalog_text: undefined }
    : { catalog_legend_id: undefined, out_of_catalog_text: label?.out_of_catalog_text ?? '' })

  function chooseLabel(label, { relabelSelected = false } = {}) {
    setActiveLabel(label)
    if (label?.catalog_legend_id) setRecent((current) => pushRecent(current, label.catalog_legend_id))
    if (relabelSelected && selected?.kind === 'symbol') update(selected.id, labelPatch(label))
  }

  function create(box, kind) {
    const item = { id: newItemId(), kind, ...round(box), ...(kind === 'symbol' && activeLabel ? labelPatch(activeLabel) : {}) }
    commit((current) => [...current, item])
    setSelectedId(item.id)
    if (!continuous) setMode('select')
  }
  function goToSuggestion(step, fromId = suggestionId) {
    const target = stepSuggestion(shownSuggestions, fromId, step)
    setSuggestionId(target?.id ?? null)
    if (target) { setSelectedId(null); canvasRef.current?.focusOn(target) }
  }
  function nextAfter(suggestion) {
    const target = stepSuggestion(shownSuggestions, suggestion.id, 1)
    return target && target.id !== suggestion.id ? target : null
  }
  function focusSuggestion(target) {
    setSuggestionId(target?.id ?? null)
    if (target) canvasRef.current?.focusOn(target)
  }
  function acceptSuggestion(suggestion) {
    const next = nextAfter(suggestion)
    commit((current) => [...current, suggestionToItem(suggestion)])
    setRecent((current) => pushRecent(current, suggestion.catalog_legend_id))
    focusSuggestion(next)
  }
  function dismissSuggestion(suggestion) {
    const next = nextAfter(suggestion)
    setDismissed((current) => new Set(current).add(suggestion.id))
    focusSuggestion(next)
  }
  function acceptConfident() {
    const confident = shownSuggestions.filter((suggestion) => suggestion.score >= CONFIDENT_SCORE)
    if (!confident.length) { setMessage(`No shown suggestion scores ${CONFIDENT_SCORE.toFixed(2)} or more.`); return }
    commit((current) => [...current, ...confident.map((suggestion) => suggestionToItem(suggestion))])
    setSuggestionId(null)
    setMessage(`Accepted ${confident.length} suggestion(s) scoring ${CONFIDENT_SCORE.toFixed(2)} or more. Check each one, then add any symbols the detector missed.`)
  }

  function remove(id) {
    commit((current) => current.filter((item) => item.id !== id))
    setSelectedId(null)
  }

  async function save(markComplete) {
    if (readOnly || busy) return
    if (problemIds.size) { setMessage(`${problemIds.size} symbol box(es) still need a legend entry (outlined in red).`); return }
    setBusy(true)
    setMessage('')
    try {
      const revision = await saveLabellingRevision(pageId, { baseRevisionNumber: base, items: items.map(toPayloadItem), markComplete })
      await load()
      setMessage(`Saved revision ${revision.revision_number}${markComplete ? ' and marked it complete.' : '.'}`)
    } catch (problem) { setMessage(problem.message) } finally { setBusy(false) }
  }

  async function approve() {
    setBusy(true)
    try {
      await approveLabellingRevision(pageId, page.latest_revision.id)
      await load()
      setMessage('Approved. This revision is now the answer key for the page.')
    } catch (problem) { setMessage(problem.message) } finally { setBusy(false) }
  }

  // Keyboard map (see SHORTCUTS). Re-bound every render so handlers see current state.
  useEffect(() => {
    function keyDown(event) {
      const control = event.ctrlKey || event.metaKey
      const key = event.key
      if (control && key.toLowerCase() === 's') { event.preventDefault(); save(false); return }
      if (control && key === 'Enter') { event.preventDefault(); save(true); return }
      if (isTyping(event.target)) { if (key === 'Escape') event.target.blur(); return }
      if (key === ' ') { event.preventDefault(); setPanHeld(true); return }
      if (control && key.toLowerCase() === 'z') { event.preventDefault(); setDoc(event.shiftKey ? historyRedo : historyUndo); return }
      if (control && key.toLowerCase() === 'y') { event.preventDefault(); setDoc(historyRedo); return }
      if (control && key.toLowerCase() === 'd') {
        event.preventDefault()
        if (selected && !readOnly) { const copy = duplicateItem(selected, page.width, page.height); commit((current) => [...current, copy]); setSelectedId(copy.id) }
        return
      }
      if (control || event.altKey) return
      if (key === '?') { setShowKeys((value) => !value); return }
      if (key === 'Escape') { canvasRef.current?.cancelDraft(); setSelectedId(null); setSuggestionId(null); return }
      if (key === 'Tab') { event.preventDefault(); setSelectedId(nextSelection(items, selectedId, event.shiftKey ? -1 : 1)); return }
      if (key === '+' || key === '=') { canvasRef.current?.zoomBy(1.25); return }
      if (key === '-' || key === '_') { canvasRef.current?.zoomBy(0.8); return }
      if (key === '0') { canvasRef.current?.fit(); return }
      if (readOnly) return
      if ((key === 'Delete' || key === 'Backspace') && selected) { event.preventDefault(); remove(selected.id); return }
      if (key.startsWith('Arrow') && selected) {
        event.preventDefault()
        const step = event.shiftKey ? 10 : 1
        const [dx, dy] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[key]
        update(selected.id, round(nudge(selected, dx, dy, page.width, page.height)), `nudge:${selected.id}`)
        return
      }
      if (/^[1-9]$/.test(key)) {
        const legendId = recent[Number(key) - 1]
        if (legendId) chooseLabel({ catalog_legend_id: legendId }, { relabelSelected: true })
        return
      }
      const lower = key.toLowerCase()
      if (suggestionsAllowed && ['n', 'a', 'x', 's'].includes(lower)) {
        if (lower === 'n') goToSuggestion(event.shiftKey ? -1 : 1)
        else if (lower === 's') setShowSuggestions((value) => !value)
        else if (lower === 'a' && event.shiftKey) acceptConfident()
        else if (lower === 'a' && selectedSuggestion) acceptSuggestion(selectedSuggestion)
        else if (lower === 'x' && selectedSuggestion) dismissSuggestion(selectedSuggestion)
        return
      }
      if (lower === 'v') setMode('select')
      else if (lower === 'b') setMode('symbol')
      else if (lower === 'i') setMode('ignore')
      else if (lower === 'c') setContinuous((value) => !value)
      else if (lower === 'l') { event.preventDefault(); document.querySelector('[aria-label="Search active label"]')?.focus() }
    }
    function keyUp(event) { if (event.key === ' ') setPanHeld(false) }
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    return () => { window.removeEventListener('keydown', keyDown); window.removeEventListener('keyup', keyUp) }
  })

  function close() {
    if (dirty && !window.confirm('Leave without saving your label changes?')) return
    onClose()
  }

  if (!page) return <section className="labelling-panel"><Button variant="ghost" onClick={onClose}>← Back</Button>{message && <p role="alert">{message}</p>}</section>
  const canApprove = capabilities?.can_approve && page.latest_revision?.marked_complete && page.state !== 'approved' && !dirty
  const activeText = activeLabel?.catalog_legend_id ? legendName(activeLabel.catalog_legend_id)
    : activeLabel ? `Not in catalog: ${activeLabel.out_of_catalog_text || '(type the legend wording)'}` : 'none — new boxes need a label'
  return (
    <section className="labelling-panel labelling-workspace" aria-label="Labelling workspace">
      <div className="labelling-toolbar">
        <Button variant="ghost" onClick={close}>← {page.set_name}</Button>
        <h3>{page.project_group} · {STATE_LABELS[page.state]}{dirty ? ' · unsaved changes' : ''}</h3>
        {!readOnly && <div role="group" aria-label="Tool" className="labelling-modes">
          {[['select', 'Select / move (V)'], ['symbol', 'Draw symbol (B)'], ['ignore', 'Skip area (I)']].map(([id, label]) =>
            <Button key={id} size="sm" variant={mode === id ? 'default' : 'outline'} aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</Button>)}
          <label className="labelling-check"><input type="checkbox" checked={continuous} onChange={(event) => setContinuous(event.target.checked)} /> Continuous drawing (C)</label>
        </div>}
        {!readOnly && <div role="group" aria-label="History" className="labelling-modes">
          <Button size="sm" variant="outline" disabled={!doc.past.length} onClick={() => setDoc(historyUndo)}>Undo (Ctrl+Z)</Button>
          <Button size="sm" variant="outline" disabled={!doc.future.length} onClick={() => setDoc(historyRedo)}>Redo (Ctrl+Y)</Button>
        </div>}
        <div role="group" aria-label="View" className="labelling-modes">
          <Button size="sm" variant="outline" aria-label="Zoom in" onClick={() => canvasRef.current?.zoomBy(1.25)}>+</Button>
          <Button size="sm" variant="outline" aria-label="Zoom out" onClick={() => canvasRef.current?.zoomBy(0.8)}>−</Button>
          <Button size="sm" variant="outline" onClick={() => canvasRef.current?.fit()}>Fit page (0)</Button>
          <Button size="sm" variant={showKeys ? 'default' : 'outline'} aria-pressed={showKeys} onClick={() => setShowKeys((value) => !value)}>Keyboard shortcuts (?)</Button>
        </div>
      </div>
      {!readOnly && <div className="labelling-active" role="region" aria-label="Label for new boxes">
        <div className="labelling-active-picker">
          {activeLabel && !activeLabel.catalog_legend_id
            ? <label className="labelling-field">Active label — legend wording (not in catalog)
                <input value={activeLabel.out_of_catalog_text} maxLength={200}
                  onChange={(event) => setActiveLabel({ out_of_catalog_text: event.target.value })} /></label>
            : <SearchableSelect label="Active label" options={legendOptions} value={canonicalLegendId(activeLabel?.catalog_legend_id) ?? ''}
                placeholder="Choose the label for new boxes" searchPlaceholder="Search legend entries… (L)"
                help="Every new symbol box gets this label until you choose another."
                onChange={(value) => chooseLabel(Number(value) ? { catalog_legend_id: Number(value) } : null)} />}
          <label className="labelling-check"><input type="checkbox" checked={Boolean(activeLabel) && !activeLabel.catalog_legend_id}
            onChange={(event) => setActiveLabel(event.target.checked ? { out_of_catalog_text: '' } : null)} /> Active label is not in the catalog</label>
        </div>
        <div>
          <p className="labelling-hint"><strong>New boxes get:</strong> {activeText}</p>
          {recent.length > 0 && <div className="labelling-recent" role="group" aria-label="Recent labels">
            {recent.map((id, index) => <Button key={id} size="sm" variant={activeLabel?.catalog_legend_id === id ? 'default' : 'outline'}
              title="Use this label (also relabels the selected box)" onClick={() => chooseLabel({ catalog_legend_id: id }, { relabelSelected: true })}>
              {index + 1} · {legendName(id)}</Button>)}
          </div>}
        </div>
      </div>}
      {showKeys && <section className="labelling-keys" aria-label="Keyboard shortcuts">
        <h4>Keyboard shortcuts</h4>
        <dl>{SHORTCUTS.map(([keys, action]) => <div key={keys}><dt><kbd>{keys}</kbd></dt><dd>{action}</dd></div>)}</dl>
      </section>}
      {message && <p role="status" className="labelling-message">{message}</p>}
      {pageImage.error && <p role="alert" className="labelling-error">{pageImage.error}</p>}
      <div className="labelling-grid">
        <LabellingCanvas ref={canvasRef} image={image} imageWidth={page.width} imageHeight={page.height} items={items}
          selectedId={selectedId} mode={mode} readOnly={readOnly} panHeld={panHeld} problemIds={problemIds}
          suggestions={shownSuggestions} selectedSuggestionId={selectedSuggestion?.id ?? null}
          onSelectSuggestion={(id) => { setSuggestionId(id); setSelectedId(null) }}
          onSelect={(id) => { setSelectedId(id); if (id) setSuggestionId(null) }} onCreate={create} onChange={(id, box) => update(id, round(box))} />
        <aside className="labelling-side">
          <section aria-label="Selected label">
            <h4>Selected box</h4>
            {!selected && <p>{readOnly ? 'Click a box to see its legend.' : 'Draw a box around a symbol, or click one to edit it. Tab cycles through boxes.'}</p>}
            {selected && selected.kind === 'ignore' && <p>Skip area: excluded from scoring.</p>}
            {selected && selected.kind === 'symbol' && (readOnly
              ? <p>{selected.catalog_legend_id ? legendName(selected.catalog_legend_id) : `Not in catalog: ${selected.out_of_catalog_text}`}</p>
              : <>
                {selected.out_of_catalog_text === undefined
                  ? <SearchableSelect label="Legend entry" options={legendOptions} value={canonicalLegendId(selected.catalog_legend_id) ?? ''}
                      placeholder="Choose the legend entry" searchPlaceholder="Search legend entries…"
                      help="Changing it also makes it the active label for new boxes."
                      onChange={(value) => { const id = Number(value) || undefined; update(selected.id, { catalog_legend_id: id }); if (id) chooseLabel({ catalog_legend_id: id }) }} />
                  : <label className="labelling-field">Legend wording (not in catalog)
                      <input value={selected.out_of_catalog_text} maxLength={200}
                        onChange={(event) => update(selected.id, { out_of_catalog_text: event.target.value }, `text:${selected.id}`)} /></label>}
                <label className="labelling-check"><input type="checkbox" checked={selected.out_of_catalog_text !== undefined}
                  onChange={(event) => update(selected.id, event.target.checked
                    ? { catalog_legend_id: undefined, out_of_catalog_text: '' }
                    : { out_of_catalog_text: undefined })} /> Not in the approved catalog</label>
                {itemProblem(selected) && <p className="labelling-error">{itemProblem(selected)}</p>}
              </>)}
            {selected && !readOnly && <div className="labelling-actions">
              <Button size="sm" variant="outline" onClick={() => remove(selected.id)}>Delete (Del)</Button>
              <Button size="sm" variant="outline" onClick={() => { const copy = duplicateItem(selected, page.width, page.height); commit((current) => [...current, copy]); setSelectedId(copy.id) }}>Duplicate (Ctrl+D)</Button>
            </div>}
          </section>
          {suggestionsAllowed && <section aria-label="Detector suggestions">
            <h4>Detector suggestions</h4>
            {suggestionData.error && suggestionData.pageId === pageId && <p className="labelling-error">{suggestionData.error}</p>}
            {!suggestionData.error && !loadedSuggestions.length && <p className="labelling-hint">None for this page yet. An Admin can generate them with scripts/suggest_labelling_labels.py.</p>}
            {loadedSuggestions.length > 0 && <>
              <p className="labelling-hint">{pending.length} of {loadedSuggestions.length} still to review{suggestionData.detector?.profile ? ` · from the ${suggestionData.detector.profile} detector` : ''}. Suggestions are not labels: accept, correct or dismiss each one, and draw every symbol the detector missed. Least-certain suggestions come first.</p>
              <label className="labelling-check"><input type="checkbox" checked={showSuggestions} onChange={(event) => setShowSuggestions(event.target.checked)} /> Show suggestions (S)</label>
              {selectedSuggestion && <p><strong>{legendName(selectedSuggestion.catalog_legend_id)}</strong> · detector score {selectedSuggestion.score.toFixed(2)} (not a calibrated confidence)</p>}
              <div className="labelling-actions">
                <Button size="sm" variant="outline" disabled={!shownSuggestions.length} onClick={() => goToSuggestion(1)}>Next (N)</Button>
                <Button size="sm" disabled={!selectedSuggestion} onClick={() => acceptSuggestion(selectedSuggestion)}>Accept (A)</Button>
                <Button size="sm" variant="outline" disabled={!selectedSuggestion} onClick={() => dismissSuggestion(selectedSuggestion)}>Dismiss (X)</Button>
                <Button size="sm" variant="outline" disabled={!shownSuggestions.length} onClick={acceptConfident}>Accept all ≥ {CONFIDENT_SCORE.toFixed(2)} (Shift+A)</Button>
              </div>
            </>}
          </section>}
          <section aria-label="Page summary">
            <h4>This page</h4>
            <p>{counts.symbols} symbols · {counts.ignore} skip areas{counts.problems ? ` · ${counts.problems} need a legend` : ''}</p>
            <p>Revision {page.latest_revision_number || 'none yet'}{page.approval ? ` · approval ${page.approval.is_latest ? 'current' : 'outdated by later edits'}` : ''}</p>
            {!readOnly && <div className="labelling-actions">
              <Button disabled={busy || !dirty} variant="outline" onClick={() => save(false)}>Save draft (Ctrl+S)</Button>
              <Button disabled={busy} onClick={() => save(true)}>Save & mark complete (Ctrl+Enter)</Button>
            </div>}
            {canApprove && <Button disabled={busy} onClick={approve}>Approve this revision</Button>}
            {capabilities?.can_approve && page.latest_revision && !page.latest_revision.marked_complete && <p>Not yet marked complete, so it cannot be approved.</p>}
          </section>
          {page.legend_page_ids.length > 0 && <section aria-label="Legend sheet">
            <h4>Legend sheet</h4>
            {page.legend_page_ids.length > 1 && <div className="labelling-modes">{page.legend_page_ids.map((id, index) =>
              <Button key={id} size="sm" variant={legendPageId === id ? 'default' : 'outline'} onClick={() => setLegendPageId(id)}>Sheet {index + 1}</Button>)}</div>}
            {legendImage.url && <a href={legendImage.url} target="_blank" rel="noreferrer" title="Open full size in a new tab">
              <img className="labelling-legend" src={legendImage.url} alt="Legend sheet for this drawing set" /></a>}
            {legendImage.error && <p className="labelling-error">{legendImage.error}</p>}
          </section>}
          {page.legend_page_ids.length === 0 && <p className="labelling-hint">No legend sheet uploaded for {page.project_group}. Add one from the set page.</p>}
        </aside>
      </div>
    </section>
  )
}
