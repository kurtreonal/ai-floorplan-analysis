import {ProjectBudgetSummary} from '../projects/ProjectBudgetSummary.jsx'
import {layoutValues} from '../projects/projectIntake.js'
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { fetchBOM, downloadBOM, downloadDraftBOM } from '../../api/bom.js'
import { Button } from '../../components/ui/button.jsx'
import { orderList } from '../../utils/listOrder.js'
import { useBOMPricing } from './useBOMPricing.js'
import { BOMPricingControls } from './BOMPricingControls.jsx'
import { CompactBOMTable } from './CompactBOMTable.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import {LAYOUT_TYPES} from '../projects/projectIntake.js'
import { PDFExportButton } from './PDFExportButton.jsx'

export function BOMPanel({ projectId, floorPlanId, processingJobId, estimate, refreshKey = 0, draftPreview = null, designer = false, unsaved = false, onPriceVersionsChange, onPricesApplied, onUseRuler, onEditScale,onBOMChange,onEditWorkspaceMaterials,onEditProduct,actions }) {
  const [loadedBOM, setBOM] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pricingRevision, setPricingRevision] = useState(0)
  const pricingFile = useRef(null)
  const download = useRef(null)
  const sourceKey = `${projectId}:${floorPlanId || ''}:${processingJobId || ''}`
  function openMaterialEditor(field){
    if(onEditWorkspaceMaterials){onEditWorkspaceMaterials(field);return}
    const source=planningOptions?.sources?.find(s=>s.processing_job_id)
    if(source)window.location.assign(`#/app/projects/${projectId}/floors/${source.floor_id}/floor-plans/${source.floor_plan_id}/interpretation/${source.processing_job_id}?measure=${field==='conductor-count'?'material-conductor-count':field==='wire-length'?'material-wire-length':field==='conduit-length'?'material-conduit-length':'material-wire'}`)
  }
  const chosen={}
  const calculatorKey=JSON.stringify(chosen)
  const calculatorOptions={
    conduitMaterialId:chosen.conduit ? Number(chosen.conduit):undefined,
    wireMaterialId:chosen.wire ? Number(chosen.wire):undefined,wireMetersPerUnit:chosen.wire ? chosen.wireMetersPerUnit:undefined,
    conduitPricePerMeter:chosen.conduitPricePerMeter,wirePricePerMeter:chosen.wirePricePerMeter,
    purchasePricing:chosen.purchasePricing,
    paperSize:chosen.paper,customWidthMm:chosen.paper==='CUSTOM' ? chosen.customWidthMm:undefined,
    customHeightMm:chosen.paper==='CUSTOM' ? chosen.customHeightMm:undefined,scaleDenominator:chosen.scaleDenominator,deviceMaterials:chosen.deviceMaterials}
  const previewKey = draftPreview ? JSON.stringify(draftPreview) : ''
  const livePreview = Boolean(previewKey)
  const scopeKey = `${sourceKey}:${refreshKey}:${pricingRevision}:${previewKey}:${calculatorKey}`
  const bom = loadedBOM?.scopeKey === scopeKey ? loadedBOM.value : null
  useEffect(()=>{onBOMChange?.(bom)},[bom,onBOMChange])
  const planningOptions = loadedBOM?.sourceKey === sourceKey ? loadedBOM.value?.planning : null
  const pricing = useBOMPricing({projectId,floorId:floorPlanId ? planningOptions?.sources?.[0]?.floor_id:undefined,disabled:busy || unsaved || !designer || !planningOptions || Boolean(floorPlanId && !planningOptions?.sources?.[0]?.floor_id),
    onVersionsChange:onPriceVersionsChange,onApplied:()=>{setPricingRevision(n=>n+1);onPricesApplied?.()}})
  useEffect(() => {
    const controller = new AbortController()
    const options=JSON.parse(calculatorKey)
    const timer = setTimeout(() => fetchBOM(projectId, { signal: controller.signal, floorPlanId, processingJobId,
      conduitMaterialId:options.conduit ? Number(options.conduit):undefined,
      wireMaterialId:options.wire ? Number(options.wire):undefined,
      wireMetersPerUnit:options.wire ? options.wireMetersPerUnit:undefined,wirePricePerMeter:options.wirePricePerMeter,
      conduitPricePerMeter:options.conduitPricePerMeter,paperSize:options.paper,
      purchasePricing:options.purchasePricing,
      customWidthMm:options.paper==='CUSTOM'?options.customWidthMm:undefined,customHeightMm:options.paper==='CUSTOM'?options.customHeightMm:undefined,
      scaleDenominator:options.scaleDenominator,deviceMaterials:options.deviceMaterials,draftPreview:previewKey ? JSON.parse(previewKey) : null }).then((value) => { if (!controller.signal.aborted) { setBOM({scopeKey,sourceKey,value}); setError('') } })
      .catch((failure) => { if (!controller.signal.aborted) { setBOM(null); setError(failure.message) } })
    , livePreview ? 350 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [projectId, floorPlanId, processingJobId, refreshKey, scopeKey, sourceKey,previewKey,livePreview,calculatorKey])
  useEffect(() => () => download.current?.abort(), [])
  async function exportSnapshot(draft = false) {
    if ((!draft && !estimate) || busy) return
    const controller = new AbortController(); download.current = controller
    setBusy(true)
    try {
      const blob = draft ? await downloadDraftBOM(projectId, { signal: controller.signal, floorPlanId, processingJobId, draftPreview,...calculatorOptions })
        : await downloadBOM(projectId, estimate.id, { signal: controller.signal })
      if (controller.signal.aborted) return
      const url = URL.createObjectURL(blob), link = document.createElement('a')
      link.href = url; link.download = draft ? `VED-Bill-of-Materials-${projectId}.xlsx` : `VED-Bill-of-Materials-${projectId}-v${estimate.version_number}.xlsx`; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (failure) { if (!controller.signal.aborted) setError(failure.message) }
    finally { if (!controller.signal.aborted) setBusy(false) }
  }
  // The plan editor has its own buttons for these two.
  useImperativeHandle(actions, () => ({ download: () => exportSnapshot(true), upload: () => pricingFile.current?.click() }))
  const kinds=layoutValues(planningOptions?.layout_type).map(type=>LAYOUT_TYPES.find(([key])=>key===type)?.[1]).filter(Boolean).join(' and ')
  return <section className="min-w-0" aria-labelledby="bom-title">
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3"><h2 id="bom-title" className="m-0 text-[22px] leading-tight font-semibold tracking-[-.01em]">Material list</h2>
      <div className="flex flex-wrap gap-2.5">{designer && <><input ref={pricingFile} className="sr-only" tabIndex={-1} aria-label="Upload client BOM file" type="file" accept=".xlsx,.csv" disabled={pricing.locked} onChange={event=>{pricing.uploaded(event.target.files?.[0]);event.target.value=''}}/>
        <Button variant="outline" disabled={pricing.locked} onClick={()=>pricingFile.current?.click()}>Add the client’s prices</Button>
        <Button variant="outline" disabled={!planningOptions} onClick={()=>openMaterialEditor('wire-product')}>Material choices</Button></>}
      {onEditScale && <Button variant="outline" onClick={()=>onEditScale('scale')}>Check the scale</Button>}
      <Button variant="outline" disabled={!bom?.planning || busy} onClick={() => exportSnapshot(true)}>Download for Excel</Button>
      <PDFExportButton projectId={projectId} planning={bom?.planning} disabled={busy} label="Download as PDF" subject={floorPlanId ? `Bill of materials - Plan ${floorPlanId}` : 'Project bill of materials'}/>
      {!floorPlanId && estimate && <Button variant="outline" disabled={busy} onClick={() => exportSnapshot()}>{busy ? 'Downloading…' : 'Download the saved estimate'}</Button>}
      <Button variant="ghost" disabled={busy} onClick={()=>setPricingRevision(n=>n+1)}>Refresh</Button></div></div>
    {planningOptions && <p className="mt-2 mb-0 text-[15px] leading-normal text-muted-foreground">{kinds ? `${kinds}. The list has the materials for this. ` : 'This has no layout type yet, so the list has everything. '}Change it on the project’s Plans tab, under More, “What the plan shows”.</p>}
    {unsaved && <p role="status" className="mt-2 mb-0 text-[15px]">{draftPreview ? 'This counts the plan as it is on your screen now.' : 'This list shows the last saved plan. Save your changes to update it.'}</p>}
    {designer && <BOMPricingControls model={pricing}/>}
    {bom?.planning && <div className="mt-4">
      {bom.planning.items.length ? <CompactBOMTable planning={bom.planning} onUseRuler={onUseRuler} onEditScale={onEditScale} onEditMaterials={designer ? openMaterialEditor:undefined} onEditProduct={designer ? onEditProduct:undefined} planScope={floorPlanId}/> : <p>No saved devices or wiring yet.</p>}
      {bom.planning.cost_summary?.estimated
        ? <p className="mt-2 mb-0 text-[15px] text-muted-foreground" role="note">Some sizes are estimates, so the total can still change.</p>
        : (bom.planning.unpriced_items>0 || bom.planning.missing_inputs?.length>0) && <p className="mt-2 mb-0 text-[15px] text-muted-foreground" role="note">Some items still need a price or a length, so the total is not complete.</p>}
    </div>}
    {bom && !bom.planning && <>
      <p>{bom.layouts.length} reviewed floor snapshots. Raw detections are excluded from quantities.</p>
      {bom.components.length > 0 ? <div className="studio-table-scroll"><table className="studio-estimate-table"><thead><tr><th>Floor</th><th>Reviewed device</th><th>Quantity</th></tr></thead>
        <tbody>{orderList(bom.components, row => row.floor_id, row => row.name).map((row) => <tr key={`${row.floor_id}:${row.class_id}`}><td>{row.floor_id}</td><td>{row.name}</td><td>{row.quantity}</td></tr>)}</tbody></table></div>
        : <p>No reviewed device quantities yet. Save a reviewed canonical layout to populate the BOM.</p>}
      <p>{bom.route_lengths ? `Measured conduit path: ${bom.route_lengths.conduit_meters} mtrs.` : 'Wire and conduit quantities await a current measured route and conductor inputs.'}</p>
      {bom.wiring_types?.length > 0 && <div><h3>Drawing wiring types</h3>
        <ul>{orderList(bom.wiring_types, row => row.floor_plan_id, row => row.name).map(row => <li key={`${row.floor_plan_id}:${row.wiring_legend_id}`}>
          {row.name.replace(/ \[pdf-.*$/, '')} · {row.floor_plan_name || `Plan ${row.floor_plan_id}`}
        </li>)}</ul>
        <p>Draft types only. Cable size, conductor count, measured lengths and material prices are still required for costing.</p>
      </div>}
      {bom.missing_layout_floors.length > 0 && <p role="note">Floors without reviewed layouts: {bom.missing_layout_floors.join(', ')}.</p>}
    </>}
    <ProjectBudgetSummary comparison={bom?.planning?.budget_comparison}/>
    {error && <p role="alert" className="mt-4 mb-0 text-destructive">{error}</p>}
    {!bom && !error && <Loading label={draftPreview ? 'Counting the plan…' : 'Loading the material list…'} className="mt-4"/>}
    {estimate && <p className="mt-2 mb-0 text-[15px] text-muted-foreground">The saved estimate is version {estimate.version_number}. It keeps the prices of the day it was made.</p>}
  </section>
}
