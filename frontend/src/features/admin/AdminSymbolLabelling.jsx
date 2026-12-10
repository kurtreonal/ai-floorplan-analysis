import { useCallback, useEffect, useMemo, useState } from 'react'
import { listAdminLegends } from '../../api/adminLegends.js'
import { legendDisplayName, legendSourceSuffix } from '../../api/legendChoices.js'
import {
  approveLabellingRevision,
  exportLabellingSet,
  fetchLabellingPageImage,
  getLabellingCapabilities,
  getLabellingPage,
  getLabellingSet,
  listLabellingSets,
  saveLabellingRevision,
} from '../../api/symbolLabelling.js'
import { Button } from '../../components/ui/button.jsx'
import { LabellingCanvas } from './LabellingCanvas.jsx'
import { SearchableSelect } from './SearchableSelect.jsx'
import { itemProblem, newItemId, round, summarize, toPayloadItem } from './labellingGeometry.js'
import './labelling.css'

const STATE_LABELS = { unlabelled: 'Not started', in_progress: 'In progress', complete: 'Complete — awaiting approval', approved: 'Approved' }
const PURPOSE_LABELS = { sealed_test: 'Sealed test set', validation: 'Validation set', training: 'Training set' }

export function AdminSymbolLabelling() {
  const [capabilities, setCapabilities] = useState(null)
  const [sets, setSets] = useState([])
  const [setId, setSetId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [pageId, setPageId] = useState(null)
  const [legends, setLegends] = useState([])
  const [error, setError] = useState('')

  const reloadSets = useCallback(async () => {
    try { setSets(await listLabellingSets()) } catch (problem) { setError(problem.message) }
  }, [])
  const reloadSet = useCallback((id) => getLabellingSet(id)
    .then(setDetail, (problem) => setError(problem.message)), [])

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
      <p>Only Admins and the assigned VED AI Dataset Approver can open labelling sets.</p></section>
  }
  if (pageId) {
    return <LabellingWorkspace pageId={pageId} capabilities={capabilities} legends={legends}
      onClose={() => { setPageId(null); reloadSet(setId); reloadSets() }} />
  }
  return (
    <section className="labelling-panel" aria-label="Symbol labelling">
      <header className="labelling-header">
        <div><h2>Symbol labelling</h2>
          <p>Answer keys for measuring and training the symbol detector. Draw a box around every symbol and pick its legend entry. Pages count as truth only after the assigned Dataset Approver approves them.</p></div>
      </header>
      {error && <p role="alert" className="labelling-error">{error}</p>}
      {!setId && <ul className="labelling-set-list">
        {sets.length === 0 && <li>No labelling sets are registered yet. Register one with <code>scripts/register_labelling_set.py</code>.</li>}
        {sets.map((row) => <li key={row.id}><button type="button" onClick={() => setSetId(row.id)}>
          <strong>{row.name}</strong><span>{PURPOSE_LABELS[row.purpose]} · {row.layout_page_count} pages to label</span>
          <span>{row.state_counts.approved} approved · {row.state_counts.complete} awaiting approval · {row.state_counts.in_progress} in progress · {row.state_counts.unlabelled} not started</span>
        </button></li>)}
      </ul>}
      {setId && detail && <div>
        <div className="labelling-toolbar">
          <Button variant="ghost" onClick={() => { setSetId(null); setDetail(null) }}>← All sets</Button>
          <h3>{detail.name}</h3>
          <Button variant="outline" onClick={download}>Download approved labels</Button>
        </div>
        {detail.purpose === 'sealed_test' && <p className="labelling-note">Sealed test set: label from scratch. AI proposals are not shown, so the answer key stays independent of the model.</p>}
        <table className="labelling-table"><thead><tr><th>Drawing set</th><th>Page</th><th>Size (px)</th><th>Labels</th><th>Status</th><th /></tr></thead>
          <tbody>{detail.pages.filter((page) => page.page_kind === 'layout').map((page, index) => <tr key={page.id}>
            <td>{page.project_group}</td><td>Layout {index + 1}</td><td>{page.width} × {page.height}</td>
            <td>{page.annotation_count}</td><td>{STATE_LABELS[page.state]}</td>
            <td><Button size="sm" onClick={() => setPageId(page.id)}>{capabilities?.can_label ? 'Open' : 'Review'}</Button></td>
          </tr>)}</tbody></table>
      </div>}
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

export function LabellingWorkspace({ pageId, capabilities, legends, onClose }) {
  const [page, setPage] = useState(null)
  const [items, setItems] = useState([])
  const [base, setBase] = useState(0)
  const [selectedId, setSelectedId] = useState(null)
  const [chosenMode, setMode] = useState('symbol')
  const [dirty, setDirty] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [lastLegend, setLastLegend] = useState(null)
  const [legendPageId, setLegendPageId] = useState(null)
  const [fitToken, setFitToken] = useState(0)
  const pageImage = useObjectUrl(pageId)
  const image = useHtmlImage(pageImage.url)
  const legendImage = useObjectUrl(legendPageId)
  const readOnly = !capabilities?.can_label
  const mode = readOnly ? 'select' : chosenMode

  const apply = useCallback((result) => {
    setPage(result)
    setItems(result.latest_revision?.items || [])
    setBase(result.latest_revision_number)
    setLegendPageId((current) => current ?? result.legend_page_ids[0] ?? null)
    setDirty(false)
  }, [])
  const load = useCallback(() => getLabellingPage(pageId).then(apply), [pageId, apply])
  useEffect(() => {
    let active = true
    getLabellingPage(pageId).then((result) => active && apply(result), (problem) => active && setMessage(problem.message))
    return () => { active = false }
  }, [pageId, apply])

  const legendOptions = useMemo(() => legends.filter((row) => row.is_active).map((row) => ({
    id: row.id, label: legendDisplayName(row.name), description: legendSourceSuffix(row.name) || `class ${row.class_id}`,
  })), [legends])
  const legendName = useCallback((id) => {
    const row = legends.find((legend) => legend.id === id)
    return row ? legendDisplayName(row.name) : `Catalog entry #${id}`
  }, [legends])
  const problemIds = useMemo(() => new Set(items.filter((item) => itemProblem(item)).map((item) => item.id)), [items])
  const counts = summarize(items)
  const selected = items.find((item) => item.id === selectedId) || null

  function update(id, patch) {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)))
    setDirty(true)
  }
  function create(box, kind) {
    const item = { id: newItemId(), kind, ...round(box), ...(kind === 'symbol' && lastLegend ? { catalog_legend_id: lastLegend } : {}) }
    setItems((current) => [...current, item])
    setSelectedId(item.id)
    setDirty(true)
  }
  function remove(id) {
    setItems((current) => current.filter((item) => item.id !== id))
    setSelectedId(null)
    setDirty(true)
  }

  useEffect(() => {
    function key(event) {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target?.tagName)) return
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId && !readOnly) { event.preventDefault(); remove(selectedId) }
      else if (event.key === 'Escape') setSelectedId(null)
      else if (!readOnly && event.key === 'v') setMode('select')
      else if (!readOnly && event.key === 'b') setMode('symbol')
      else if (!readOnly && event.key === 'i') setMode('ignore')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  async function save(markComplete) {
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

  function close() {
    if (dirty && !window.confirm('Leave without saving your label changes?')) return
    onClose()
  }

  if (!page) return <section className="labelling-panel"><Button variant="ghost" onClick={onClose}>← Back</Button>{message && <p role="alert">{message}</p>}</section>
  const canApprove = capabilities?.can_approve && page.latest_revision?.marked_complete && page.state !== 'approved' && !dirty
  return (
    <section className="labelling-panel labelling-workspace" aria-label="Labelling workspace">
      <div className="labelling-toolbar">
        <Button variant="ghost" onClick={close}>← {page.set_name}</Button>
        <h3>{page.project_group} · {STATE_LABELS[page.state]}{dirty ? ' · unsaved changes' : ''}</h3>
        {!readOnly && <div role="group" aria-label="Tool" className="labelling-modes">
          {[['select', 'Select / move (V)'], ['symbol', 'Draw symbol (B)'], ['ignore', 'Skip area (I)']].map(([id, label]) =>
            <Button key={id} size="sm" variant={mode === id ? 'default' : 'outline'} aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</Button>)}
        </div>}
        <Button size="sm" variant="outline" onClick={() => setFitToken((value) => value + 1)}>Fit page</Button>
      </div>
      {message && <p role="status" className="labelling-message">{message}</p>}
      {pageImage.error && <p role="alert" className="labelling-error">{pageImage.error}</p>}
      <div className="labelling-grid">
        <LabellingCanvas image={image} imageWidth={page.width} imageHeight={page.height} items={items}
          selectedId={selectedId} mode={mode} readOnly={readOnly} problemIds={problemIds} fitToken={fitToken}
          onSelect={setSelectedId} onCreate={create} onChange={(id, box) => update(id, round(box))} />
        <aside className="labelling-side">
          <section aria-label="Selected label">
            <h4>Selected box</h4>
            {!selected && <p>{readOnly ? 'Click a box to see its legend.' : 'Draw a box around a symbol, or click one to edit it. Scroll to zoom; drag empty space to pan in Select mode.'}</p>}
            {selected && selected.kind === 'ignore' && <p>Skip area: excluded from scoring.</p>}
            {selected && selected.kind === 'symbol' && (readOnly
              ? <p>{selected.catalog_legend_id ? legendName(selected.catalog_legend_id) : `Not in catalog: ${selected.out_of_catalog_text}`}</p>
              : <>
                {selected.out_of_catalog_text === undefined
                  ? <SearchableSelect label="Legend entry" options={legendOptions} value={selected.catalog_legend_id ?? ''}
                      placeholder="Choose the legend entry" searchPlaceholder="Search legend entries…"
                      help="Pick the exact entry from this drawing set's legend."
                      onChange={(value) => { const id = Number(value) || undefined; update(selected.id, { catalog_legend_id: id }); if (id) setLastLegend(id) }} />
                  : <label className="labelling-field">Legend wording (not in catalog)
                      <input value={selected.out_of_catalog_text} maxLength={200}
                        onChange={(event) => update(selected.id, { out_of_catalog_text: event.target.value })} /></label>}
                <label className="labelling-check"><input type="checkbox" checked={selected.out_of_catalog_text !== undefined}
                  onChange={(event) => update(selected.id, event.target.checked
                    ? { catalog_legend_id: undefined, out_of_catalog_text: '' }
                    : { out_of_catalog_text: undefined })} /> Not in the approved catalog</label>
                {itemProblem(selected) && <p className="labelling-error">{itemProblem(selected)}</p>}
              </>)}
            {selected && !readOnly && <Button size="sm" variant="outline" onClick={() => remove(selected.id)}>Delete box (Del)</Button>}
          </section>
          <section aria-label="Page summary">
            <h4>This page</h4>
            <p>{counts.symbols} symbols · {counts.ignore} skip areas{counts.problems ? ` · ${counts.problems} need a legend` : ''}</p>
            <p>Revision {page.latest_revision_number || 'none yet'}{page.approval ? ` · approval ${page.approval.is_latest ? 'current' : 'outdated by later edits'}` : ''}</p>
            {!readOnly && <div className="labelling-actions">
              <Button disabled={busy || !dirty} variant="outline" onClick={() => save(false)}>Save draft</Button>
              <Button disabled={busy} onClick={() => save(true)}>Save & mark complete</Button>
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
        </aside>
      </div>
    </section>
  )
}
