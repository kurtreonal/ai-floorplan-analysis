import {useRef,useState} from 'react'
import {saveMaterialSelection} from '../../api/materialSelection.js'
import {Button} from '../../components/ui/button.jsx'

const money=product=>product?.unit_price==null?'Admin price required':new Intl.NumberFormat(undefined,{style:'currency',currency:product.currency || 'PHP'}).format(Number(product.unit_price))

export function DeviceBrandEditor({projectId,floorPlanId,candidateRunId,item,planning,onSaved,onClose,targetItems}) {
  const rows=planning.items || []
  const targets=targetItems?.length ? targetItems : [item]
  const classFor=target=>target.class_id ?? rows.find(row=>row.kind==='device' && row.symbol_ids?.includes(target.id))?.class_id
  const group=planning.device_groups?.find(row=>row.class_id===classFor(item))
  const products=(group?.materials || []).filter(product=>targets.every(target=>planning.device_groups?.find(row=>row.class_id===classFor(target))?.materials?.some(other=>other.id===product.id)))
  const ids=new Set(targets.map(target=>{
    const saved=planning.material_selection?.itemMaterials?.[`device:${target.id}`]
    return saved?.candidate_run_id===candidateRunId && saved.class_id===classFor(target) ? saved.material_id : rows.find(row=>row.kind==='device' && row.symbol_ids?.includes(target.id))?.material_id
  }))
  const currentId=ids.size===1?[...ids][0]:null
  const [selected,setSelected]=useState(products.some(row=>row.id===currentId)?String(currentId):'')
  const [status,setStatus]=useState({kind:'idle',message:''})
  const busy=useRef(false),retry=useRef(null)
  const version=useRef(planning.material_selection_revision || 0)
  const itemMaterials=useRef({...planning.material_selection?.itemMaterials})
  const [hasOverride,setHasOverride]=useState(()=>targets.some(target=>planning.material_selection?.itemMaterials?.[`device:${target.id}`]?.candidate_run_id===candidateRunId))
  const product=products.find(row=>String(row.id)===selected)
  const quoteBasis=product?.scope?.split(' Reference quote: ')[1]
  const brands=[...new Set(products.map(row=>row.brand || 'Unbranded'))].sort((a,b)=>a.localeCompare(b))

  async function persist(materialId,{reset=false,retryRequest=false}={}) {
    if(busy.current)return
    const chosen=products.find(row=>String(row.id)===String(materialId))
    if(!reset && !chosen)return
    const previous=selected
    const choices={...itemMaterials.current}
    for(const target of targets) {
      const key=`device:${target.id}`
      if(reset)delete choices[key]
      else choices[key]={kind:'device',candidate_run_id:candidateRunId,class_id:classFor(target),material_id:chosen.id}
    }
    const request=retryRequest && retry.current ? retry.current : {requestId:crypto.randomUUID(),expectedVersion:version.current,settings:{itemMaterials:choices},materialId,reset}
    retry.current=request;busy.current=true
    if(!reset)setSelected(String(materialId))
    setStatus({kind:'saving',message:'Saving brand and updating the device…'})
    try {
      const result=await saveMaterialSelection(projectId,{floorPlanId,...request})
      version.current=result.version_number;itemMaterials.current=request.settings.itemMaterials
      setHasOverride(targets.some(target=>request.settings.itemMaterials[`device:${target.id}`]?.candidate_run_id===candidateRunId))
      retry.current=null
      setStatus({kind:'saved',message:'Brand saved. The 3D model and BOM are updating.'})
      onSaved?.({kind:'device',product:reset?null:chosen,ids:targets.map(target=>target.id),version:result.version_number})
    }catch(error){setSelected(previous);setStatus({kind:'error',message:error.message})}
    finally{busy.current=false}
  }
  return <section className="workspace-product-form" aria-busy={status.kind==='saving'}>
    <p>{targets.length>1?`${targets.length} selected devices. Only products compatible with every selected device are shown.`:'Changes save automatically for this device.'}</p>
    <label className="studio-field">Brand and model<select aria-label="Device brand and model" disabled={status.kind==='saving'} value={selected} onChange={event=>persist(event.target.value)}>
      <option value="" disabled>{ids.size>1?'Mixed products — choose one for all':'Choose a compatible brand / model'}</option>
      {brands.map(brand=><optgroup key={brand} label={brand}>{products.filter(row=>(row.brand || 'Unbranded')===brand).map(row=><option key={row.id} value={row.id}>{row.name} · {money(row)}</option>)}</optgroup>)}
    </select><small>Selecting a product changes its saved brand, 3D appearance and catalog price automatically.</small></label>
    {!products.length && <p role="status">These devices have no compatible product in common. Select devices of the same type.</p>}
    {product && <><p className="workspace-product-name">{product.brand} · {product.name}</p><p className="workspace-product-price">{product.scope_complete===false?'Listed components: ':''}{money(product)} / pcs</p>{product.specifications && <small>{product.specifications}</small>}
      {quoteBasis && <p className="workspace-product-quote">Price reference: {quoteBasis}</p>}
      {/family|configuration|to be specified/i.test(`${product.name} ${product.specifications || ''}`) && <p>This entry identifies a product family. Its 3D preview is representative until Admin specifies an exact model.</p>}
      {product.scope_complete===false && <p>This is a partial assembly. Its price covers only the listed components; omitted installation parts still need a quote.</p>}
      {product.scope && <details><summary>Included parts and quote basis</summary><p>{product.scope}</p></details>}
      {product.unit_price==null && <p role="status">This model can be selected, but its cost stays unpriced until Admin records a quote for its exact components.</p>}
      {product.source_references?.length>0 && <details><summary>Product references</summary>{product.source_references.filter(url=>url.startsWith('https://')).map(url=><p key={url}><a href={url} target="_blank" rel="noreferrer">Manufacturer / supplier reference</a></p>)}</details>}
    </>}
    {status.message && <p role={status.kind==='error'?'alert':'status'}>{status.message}</p>}
    <footer className="account-actions"><Button type="button" variant="outline" disabled={status.kind==='saving'} onClick={onClose}>Done</Button>{hasOverride && <Button type="button" variant="outline" disabled={status.kind==='saving'} onClick={()=>persist(null,{reset:true})}>Use plan default</Button>}{status.kind==='error' && <Button type="button" variant="outline" onClick={()=>persist(retry.current?.materialId,{reset:retry.current?.reset,retryRequest:true})}>Retry save</Button>}</footer>
  </section>
}
