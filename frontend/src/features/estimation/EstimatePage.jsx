import { displayUnit } from '../../utils/displayUnits.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { orderNamed } from '../../utils/listOrder.js'
import { Calculator, Layers3, Receipt, ShieldCheck } from 'lucide-react'
import { createEstimate, EstimateApiError, fetchEstimateOptions, listEstimates } from '../../api/estimates.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { getProjectHref } from '../../routes/projectRoutes.js'
import { Button } from '../../components/ui/button.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { ApprovedClientBOM } from '../projects/ApprovedClientBOM.jsx'
import { BOMPanel } from './BOMPanel.jsx'
import { PDFExportButton } from './PDFExportButton.jsx'

// The Client's cost is the BOM an Admin captures when approving a Designer
// proposal (panel audit D1). Staff see the same captured copy here.
function ApprovedBOMSection({ projectId, approved }) {
  if (approved.state === 'loading') return <Loading label="Loading what the Client sees…" rows={2}/>
  if (approved.state === 'unavailable') return null  // project missing or not accessible; the page already says so
  if (approved.state === 'error') return <p role="alert">{approved.error}</p>
  if (!approved.value?.estimate) return <section className="rounded-lg bg-muted px-5 py-4" aria-labelledby="approved-bom-title">
    <h2 id="approved-bom-title" className="m-0 text-lg font-semibold">What the Client sees</h2>
    <p className="mt-1 mb-0">Nothing yet. After an Admin approves a plan, the Client gets its material list. Until then, the list below is the working total.</p>
  </section>
  return <>
    <p className="m-0 text-muted-foreground">What the Client sees since {new Date(approved.value.published_at).toLocaleString()}. Later changes to the plans don’t change it until an Admin approves again.</p>
    <ApprovedClientBOM estimate={approved.value.estimate} projectId={projectId} decision={approved.value.decision} bidUrl={`/projects/${projectId}/bid-summary`} />
  </>
}

function money(value, currency) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(value))
}

function failure(error) {
  if (error instanceof EstimateApiError) {
    if (error.status === 401) { window.location.replace('#/signin?reason=session-expired'); return 'Your session has expired.' }
    if (error.status === 403) return 'Your account cannot perform this estimate operation.'
    if (error.status === 404) return 'This project or estimate is unavailable.'
    if (error.code === 'STALE_ROUTE') return 'The route changed. Reload the estimate inputs before generating a snapshot.'
    if (error.code === 'ITEM_PRICE_ASSIGNMENT_STALE') return 'A selected item price no longer matches its material or unit. Review the saved item prices before generating a snapshot.'
    if (error.code === 'MISSING_PROJECT_MATERIAL_PRICE') return 'The selected client version has no price for a mapped material. Choose a complete version or explicitly select the shared catalog.'
    if (error.code === 'PROJECT_MATERIAL_IDENTITY_CHANGED') return 'A mapped material changed. Reimport and confirm the client price mappings.'
    if (error.status === 422) return 'Review all material mappings, current prices and route inputs. The server did not accept this estimate.'
  }
  return 'The estimate service is unavailable. Saved prices have not been changed.'
}

function MaterialSelect({ label, materials, value, onChange, required = true }) {
  return <label className="studio-field"><span>{label}</span><select required={required} value={value} onChange={(event) => onChange(event.target.value)}><option value="">Choose priced material…</option>{orderNamed(materials).map((material) => <option key={material.id} value={material.id}>{material.code} · {material.name} ({displayUnit(material.unit)})</option>)}</select></label>
}

function EstimateWorkspace({ projectId, session }) {
  const [records, setRecords] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [historyState, setHistoryState] = useState('loading')
  const [options, setOptions] = useState(null)
  const [optionsError, setOptionsError] = useState(null)
  const [historyError, setHistoryError] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [bindings, setBindings] = useState({})
  const [conduit, setConduit] = useState('')
  const [wire, setWire] = useState('')
  const [conductors, setConductors] = useState('')
  const [wireUnitLength, setWireUnitLength] = useState('')
  const [conduitUnitLength, setConduitUnitLength] = useState('')
  const [additionalMaterials, setAdditionalMaterials] = useState([])
  const [confirmed, setConfirmed] = useState(false)
  const [priceVersions, setPriceVersions] = useState([])
  const [priceVersion, setPriceVersion] = useState('')
  const priceSourceChosen = useRef(false)
  const [saveState, setSaveState] = useState('idle')
  const [saveError, setSaveError] = useState(null)
  const [approved, setApproved] = useState({ state: 'loading' })
  const retryPayload = useRef(null)
  const inFlight = useRef(false)
  const saveController = useRef(null)
  const selected = records.find((record) => record.id === selectedId) || records[0]
  const designer = session?.user?.role === 'DESIGNER'
  // Snapshots need a saved canonical layout and route, which only older
  // projects have. New projects never see this dead end (audit A-02).
  const legacy = records.length > 0 || Boolean(options?.route_version_id && !options.stale)
  const pricedMaterials = options?.materials.filter((material) => material.has_price) || []
  const lengthMaterials = pricedMaterials.filter((material) => ['meter', 'roll', 'length', 'pack'].includes(material.unit))
  const updatePriceVersions = useCallback((versions) => {
    setPriceVersions(versions)
    const defaults=versions.filter(v=>v.usage!=='item_selection')
    if (!priceSourceChosen.current && defaults.length) {
      priceSourceChosen.current = true
      setOptions(null); setOptionsError(null); setConfirmed(false)
      setPriceVersion(String(defaults[0].id))
    }
  }, [])

  function applyClientPricing() {
    setOptions(null); setOptionsError(null); setConfirmed(false)
    setAttempt(current => current + 1)
  }

  useEffect(() => {
    const controller = new AbortController()
    listEstimates(projectId, { signal: controller.signal }).then((items) => {
      if (controller.signal.aborted) return
      setRecords([...items].sort((a, b) => b.version_number - a.version_number)); setHistoryState('ready')
    }).catch((error) => { if (!controller.signal.aborted) { setHistoryError(failure(error)); setHistoryState('error') } })
    fetchEstimateOptions(projectId, { signal: controller.signal, projectPriceVersionId: priceVersion ? Number(priceVersion) : null }).then((value) => {
      if (controller.signal.aborted) return
      setOptions({...value,components:orderNamed(value.components, item => item.class_name)})
      // Repricing does not replace the designer's product/circuit decisions.
      // Keep valid choices; unavailable products must be chosen explicitly again.
      const available = new Set(value.materials.filter(material => material.has_price).map(material => String(material.id)))
      setBindings(current => {
        const kept=Object.fromEntries(Object.entries(current).filter(([id,binding])=>
          value.components.some(component=>String(component.class_id)===id)&&available.has(String(binding.material))))
        for(const component of value.components){
          if(!kept[component.class_id]&&component.default_material_id&&available.has(String(component.default_material_id)))
            kept[component.class_id]={material:String(component.default_material_id),units:'1'}
        }
        return kept
      })
      setConduit(current => available.has(current) ? current : '')
      setWire(current => available.has(current) ? current : '')
      setAdditionalMaterials(current => current.map(row => available.has(row.material) ? row : { ...row, material: '' }))
      setConfirmed(false)
    }).catch((error) => { if (!controller.signal.aborted) setOptionsError(failure(error)) })
    return () => controller.abort()
  }, [projectId, attempt, priceVersion])
  useEffect(() => () => saveController.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    workflowRequest(`/projects/${projectId}/approved-bom`, { signal: controller.signal }).then((value) => {
      if (!controller.signal.aborted) setApproved({ state: 'ready', value })
    }).catch((error) => {
      if (controller.signal.aborted) return
      if (error.status === 401) { window.location.replace('#/signin?reason=session-expired'); return }
      if (error.status === 404) { setApproved({ state: 'unavailable' }); return }
      setApproved({ state: 'error', error: 'What the Client sees could not be loaded. The material list below is not affected.' })
    })
    return () => controller.abort()
  }, [projectId, attempt])

  function reloadInputs() {
    setHistoryState('loading'); setOptions(null); setOptionsError(null); setHistoryError(null)
    // The options response removes unavailable products; keep valid designer inputs.
    setConfirmed(false)
    setAttempt((value) => value + 1)
  }

  async function generate(event) {
    event.preventDefault()
    if (!designer || inFlight.current || !options?.route_version_id || options.stale || options.route_blocker) return
    const payload = retryPayload.current || {
      request_id: globalThis.crypto.randomUUID(), route_version_id: options.route_version_id,
      components: options.components.map((component) => ({ class_id: component.class_id,
        material_id: Number(bindings[component.class_id]?.material), units_per_symbol: bindings[component.class_id]?.units })),
      conduit_material_id: Number(conduit), wire_material_id: Number(wire), conductor_count: Number(conductors), mappings_confirmed: confirmed,
      additional_materials: additionalMaterials.map((row) => ({ material_id: Number(row.material), quantity: row.quantity })),
      wire_meters_per_unit: pricedMaterials.find((row) => row.id === Number(wire))?.unit === 'meter' ? null : wireUnitLength,
      conduit_meters_per_unit: pricedMaterials.find((row) => row.id === Number(conduit))?.unit === 'meter' ? null : conduitUnitLength,
      price_source: priceVersion ? 'project' : 'catalog', project_price_version_id: priceVersion ? Number(priceVersion) : null,
    }
    retryPayload.current = payload
    inFlight.current = true
    const controller = new AbortController(); saveController.current = controller
    setSaveState('saving'); setSaveError(null)
    try {
      const record = await createEstimate(projectId, payload, { signal: controller.signal })
      if (controller.signal.aborted) return
      setRecords((current) => [record, ...current.filter((item) => item.id !== record.id)])
      setSelectedId(record.id); retryPayload.current = null; setSaveState('idle'); setConfirmed(false)
    } catch (error) {
      if (controller.signal.aborted) return
      const uncertain = !error.status || error.status >= 500
      setSaveState(uncertain ? 'uncertain' : 'idle')
      setSaveError(uncertain ? 'The save result is uncertain. Retry the identical request to retrieve or create the same snapshot; inputs are locked to prevent duplication.' : failure(error))
      if (!uncertain) retryPayload.current = null
    } finally { inFlight.current = false }
  }

  return <article className="studio-estimate-page" aria-labelledby="estimate-title">
    <header><a className="font-medium text-foreground underline underline-offset-3" href={getProjectHref(projectId)}>Back to the project</a>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-3"><div><h1 id="estimate-title" className="m-0 text-[32px] leading-tight font-semibold tracking-[-.02em]">Materials and cost</h1><p className="mt-1.5 mb-0 text-muted-foreground">All floors and plans together. The Client sees only the list that an Admin approves.</p></div><Button variant="outline" disabled={saveState !== 'idle'} onClick={reloadInputs}>Reload</Button></div></header>
    <ApprovedBOMSection projectId={projectId} approved={approved} />
    <BOMPanel projectId={projectId} estimate={selected} refreshKey={attempt} designer={designer} onPriceVersionsChange={updatePriceVersions} onPricesApplied={applyClientPricing}/>
    {historyError && !legacy && <p role="alert">{historyError}</p>}
    {legacy && <section className="studio-legacy-snapshots" aria-labelledby="snapshot-title">
    <h2 id="snapshot-title">Saved estimate snapshots</h2>
    <p className="studio-panel-note">For older projects with a saved canonical layout and route. Snapshots are not shown to the Client.</p>
    <div className="studio-metric-grid">
      <section><Receipt aria-hidden="true" /><span>Selected snapshot</span><strong>{selected ? money(selected.total, selected.currency) : '—'}</strong><small>Backend captured total · {selected ? `version ${selected.version_number}` : 'no saved estimate'}</small></section>
      <section><Layers3 aria-hidden="true" /><span>Saved estimates</span><strong>{historyState === 'ready' ? records.length : '—'}</strong><small>Historical unit prices remain fixed</small></section>
      <section><ShieldCheck aria-hidden="true" /><span>Route readiness</span><strong>{options ? options.route_version_id && !options.stale ? 'Current' : 'Needs review' : 'Unavailable'}</strong><small>{options?.route_version_id ? `Route version ID ${options.route_version_id}` : 'Save a measured route first'}</small></section>
    </div>
    <div className="studio-estimate-workbench">
      <section className="studio-panel" aria-labelledby="estimate-history-title"><div className="studio-panel-heading"><h2 id="estimate-history-title">Estimate breakdown</h2><PDFExportButton projectId={projectId} estimate={selected} subject="Project cost estimate" label="Export cost estimate PDF"/></div>
        {historyState === 'loading' && <Loading label="Loading saved estimates…"/>}
        {historyError && <p role="alert">{historyError}</p>}
        {selected && <p className="studio-panel-note">Captured price source: {selected.source?.project_pricing
          ? `Client version ${selected.source.project_pricing.version_number} · ${selected.source.project_pricing.filename}`
          : 'Shared Admin catalog'}{selected.source?.item_price_assignment_version ? ` + saved item choices (version ${selected.source.item_price_assignment_version})` : ''}</p>}
        {historyState === 'ready' && !records.length && <div className="project-empty-state"><Calculator size={28} aria-hidden="true" /><h3>No saved estimates yet.</h3><p>Save reviewed geometry and a measured route, then map materials to create a price snapshot.</p></div>}
        {selected && <><label className="studio-field"><span>Estimate version</span><select value={selected.id} onChange={(event) => setSelectedId(Number(event.target.value))}>{records.map((record) => <option key={record.id} value={record.id}>Version {record.version_number} · {money(record.total, record.currency)}</option>)}</select></label><div className="studio-table-scroll"><table className="studio-estimate-table"><thead><tr><th>Material</th><th>Quantity</th><th>Unit price</th><th>Line total</th></tr></thead><tbody>{selected.items.map((item) => <tr key={item.line_number}><td><strong>{item.material_name}</strong><small>{item.material_code}</small></td><td>{item.quantity} {displayUnit(item.unit)}</td><td>{money(item.captured_unit_price, selected.currency)}</td><td>{money(item.line_total, selected.currency)}</td></tr>)}</tbody><tfoot><tr><th colSpan="3">Captured total</th><td>{money(selected.total, selected.currency)}</td></tr></tfoot></table></div><p className="studio-panel-note">Snapshot #{selected.id}. Later material-price updates do not alter these captured amounts. Planning estimate, not professional approval.</p></>}
      </section>
      <aside className="studio-panel" aria-labelledby="estimate-inputs-title"><div className="studio-panel-heading"><h2 id="estimate-inputs-title">Generate snapshot</h2><span className="mono">EXPLICIT MAPPINGS</span></div>
        <label className="studio-field">Price source for next estimate<select value={priceVersion} disabled={!designer || saveState !== 'idle'} onChange={event => {
          priceSourceChosen.current = true
          setOptions(null); setOptionsError(null); setConfirmed(false); setPriceVersion(event.target.value)
        }}><option value="">Shared Admin catalog</option>{priceVersions.map(version => <option key={version.id} value={version.id}>Client version {version.version_number} · {version.filename}</option>)}</select></label>
        {!designer && <p role="note">Admin read-only view. A Designer generates estimates.</p>}
        {optionsError && <p role="alert">{optionsError}</p>}
        {options && (!options.route_version_id || options.stale) && <p role="note">Save a current route against reviewed layouts before generating an estimate. Existing snapshots remain available.</p>}
        {options?.route_blocker && <p role="note">Shared circuit saved for planning. Circuit conductor and material mappings are not configured; existing estimate snapshots remain available.</p>}
        {designer && options?.route_version_id && !options.stale && !options.route_blocker && <form onSubmit={generate}>
          <fieldset disabled={saveState !== 'idle'}><legend className="sr-only">Material and route mappings</legend>
            <p className="studio-panel-note">Route #{options.route_version_id} · {options.floors.length} floors. Specify conversion factors; none are assumed.</p>
            {options.components.map((component) => <div className="studio-material-binding" key={component.class_id}><p><strong>{component.class_name}</strong><small>{component.quantity} reviewed symbols · class {component.class_id}</small></p><MaterialSelect label={`Material for ${component.class_name}`} materials={pricedMaterials} value={bindings[component.class_id]?.material || ''} onChange={(material) => setBindings((current) => ({ ...current, [component.class_id]: { ...current[component.class_id], material } }))} /><label className="studio-field"><span>Material units per {component.class_name}</span><Input type="number" min="0.0001" max="1000" step="0.0001" required value={bindings[component.class_id]?.units || ''} onChange={(event) => setBindings((current) => ({ ...current, [component.class_id]: { ...current[component.class_id], units: event.target.value } }))} /></label></div>)}
            <MaterialSelect label="Conduit material" materials={lengthMaterials} value={conduit} onChange={setConduit} /><MaterialSelect label="Wire material" materials={lengthMaterials} value={wire} onChange={setWire} />
            {[[conduit, conduitUnitLength, setConduitUnitLength, 'Conduit'], [wire, wireUnitLength, setWireUnitLength, 'Wire']].map(([id, value, setValue, label]) => {
              const material = pricedMaterials.find((row) => row.id === Number(id))
              return material && material.unit !== 'meter' ? <label className="studio-field" key={label}>mtrs per {label.toLowerCase()} purchase unit ({displayUnit(material.unit)})<Input type="number" required min="0.0001" max="100000" step="0.0001" value={value} onChange={(event) => setValue(event.target.value)} /></label> : null
            })}
            <details><summary>Additional BOM materials</summary>
              {additionalMaterials.map((row, index) => <div className="studio-material-binding" key={index}>
                <MaterialSelect label={`Additional material ${index + 1}`} materials={pricedMaterials} value={row.material} onChange={(material) => setAdditionalMaterials((current) => current.map((item, n) => n === index ? { ...item, material } : item))} />
                <label className="studio-field">Purchase quantity {index + 1}<Input type="number" required min="0.0001" step="0.0001" value={row.quantity} onChange={(event) => setAdditionalMaterials((current) => current.map((item, n) => n === index ? { ...item, quantity: event.target.value } : item))} /></label>
                <Button type="button" variant="ghost" onClick={() => setAdditionalMaterials((current) => current.filter((_, n) => n !== index))}>Remove material {index + 1}</Button>
              </div>)}
              <Button type="button" variant="outline" disabled={additionalMaterials.length >= 200} onClick={() => setAdditionalMaterials((current) => [...current, { material: '', quantity: '' }])}>Add BOM material</Button>
            </details>
            <label className="studio-field"><span>Conductor count</span><Input type="number" min="1" max="1000" step="1" required value={conductors} onChange={(event) => setConductors(event.target.value)} /></label>
            <label className="studio-confirmation"><input type="checkbox" required checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />I reviewed these material mappings and conversion factors.</label>
          </fieldset>
          <Button type="submit" disabled={saveState === 'saving'}>{saveState === 'saving' ? 'Saving snapshot…' : saveState === 'uncertain' ? 'Retry identical snapshot request' : 'Generate estimate snapshot'}</Button>
        </form>}
        {saveError && <p role="alert">{saveError}</p>}
      </aside>
    </div>
    </section>}
  </article>
}

export function EstimatePage(props) {
  return <EstimateWorkspace key={props.projectId} {...props} />
}
