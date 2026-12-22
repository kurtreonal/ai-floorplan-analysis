import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Button } from '../../components/ui/button.jsx'

const money = (amount, currency) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(amount))
const shown = value => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

// T3.4 (panel items S22-S24): the Admin finalizes the bid from the approved BOM. The server
// adds the extra charges, labor (rate x the floor area entered here) and markup, captures
// the rates in use, and saves the grand total as a new quotation version. Nothing is
// calculated here; the panel only shows the server's figures. The server also says which
// finalization still matches the approved BOM; refreshKey reloads it when the page does.
export function BidFinalizationPanel({ projectId, refreshKey, onChanged }) {
  const [state, setState] = useState(null)
  const [area, setArea] = useState('')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const url = `/projects/${projectId}/bid-finalizations`
  useEffect(() => {
    const c = new AbortController()
    workflowRequest(url, { signal: c.signal }).then(setState).catch(e => { if (e.name !== 'AbortError') setError(e.message) })
    return () => c.abort()
  }, [url, refreshKey])

  async function finalize(event) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      await workflowRequest(url, { method: 'POST', body: { floor_area_square_meters: area } })
      setState(await workflowRequest(url)); setArea(''); onChanged?.()
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const bom = state?.approved_bom
  const ready = bom && !bom.incomplete && bom.currency
  return <section className="workflow-panel bid-finalization" aria-labelledby="bid-finalization-title">
    <h2 id="bid-finalization-title">Final bid</h2>
    {state === null ? (!error && <p role="status">Loading the final bid…</p>) : <>
      {!bom ? <p className="client-muted">No approved BOM yet. Approve a Designer proposal first.</p>
        : bom.incomplete ? <p role="note">The approved BOM still has unpriced or unmeasured rows. Price or measure them and approve the proposal again before finalizing.</p>
        : !bom.currency ? <p role="note">The approved BOM uses more than one currency, so it has no single material total.</p>
        : <p>Approved BOM materials: <strong>{money(bom.total, bom.currency)}</strong>. Extra charges, labor and markup use the rates in Admin settings at the moment you finalize.</p>}
      {ready && <form className="bid-finalization-form" onSubmit={finalize}>
        <label>Floor area (m²)<input type="number" required min="0.01" step="0.01" value={area} disabled={busy} onChange={e => setArea(e.target.value)}/></label>
        <Button type="submit" disabled={busy}>{busy ? 'Finalizing…' : 'Finalize bid'}</Button>
      </form>}
      {state.finalizations.length > 0 && !state.current_finalization_id && <p role="note">The approved BOM changed after the last final bid, so that bid no longer applies. Finalize the bid again.</p>}
      {state.finalizations.length > 0 && <ul className="bid-finalization-list">{state.finalizations.map(f => <li key={f.id}>
        <strong>{money(f.grand_total, f.currency)}</strong>{f.id === state.current_finalization_id && <span className="quotation-status"> Current</span>}
        <small>{shown(f.finalized_at)}{f.finalized_by_name ? ` · ${f.finalized_by_name}` : ''}</small>
        <dl>
          <dt>Materials</dt><dd>{money(f.material_total, f.currency)}</dd>
          <dt>Extra charges ({f.extra_charge_percent}%)</dt><dd>{money(f.extra_charge_amount, f.currency)}</dd>
          <dt>Labor ({f.floor_area_square_meters} m² × {money(f.labor_rate, f.currency)})</dt><dd>{money(f.labor_amount, f.currency)}</dd>
          <dt>Subtotal</dt><dd>{money(f.subtotal, f.currency)}</dd>
          <dt>Markup ({f.markup_percent}%)</dt><dd>{money(f.markup_amount, f.currency)}</dd>
        </dl>
      </li>)}</ul>}
      {state.finalizations.length > 0 && <p className="client-muted">Each finalization is saved as a quotation version. Publish it under Quotations when it should reach the Client.</p>}
    </>}
    {error && <p role="alert">{error}</p>}
  </section>
}
