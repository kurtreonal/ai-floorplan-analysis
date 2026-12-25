import { useId, useRef, useState } from 'react'
import { saveMaterialSelection } from '../../api/materialSelection.js'
import { Combobox } from '../../components/ui/combobox.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { byBrand, priceOf } from '../estimation/materialWords.js'
import { CardMore, Note, SmallButton } from './editor/CardParts.jsx'

/** The brand and product of one device or of several alike. A choice is saved at once. */
export function DeviceBrandEditor({projectId,floorPlanId,candidateRunId,item,planning,onSaved,onClose,targetItems}) {
  const field=useId(), rows=planning.items || []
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
  const product=products.find(row=>String(row.id)===selected), saving=status.kind==='saving'
  const quoteBasis=product?.scope?.split(' Reference quote: ')[1]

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
    setStatus({kind:'saving',message:'Saving…'})
    try {
      const result=await saveMaterialSelection(projectId,{floorPlanId,...request})
      version.current=result.version_number;itemMaterials.current=request.settings.itemMaterials
      setHasOverride(targets.some(target=>request.settings.itemMaterials[`device:${target.id}`]?.candidate_run_id===candidateRunId))
      retry.current=null
      setStatus({kind:'saved',message:'Saved. The 3D view and the materials follow.'})
      onSaved?.({kind:'device',product:reset?null:chosen,ids:targets.map(target=>target.id),version:result.version_number})
    }catch(error){setSelected(previous);setStatus({kind:'error',message:error.message})}
    finally{busy.current=false}
  }
  return <section className="flex flex-col gap-3.5" aria-busy={saving}>
    <Note>{targets.length>1 ? `This counts for all ${targets.length} devices. VED saves it at once.` : 'VED saves your choice at once.'}</Note>
    <FormField id={field} label="Brand and product" hint={ids.size>1 ? 'These devices have different products now. Choose one for all of them.' : undefined}>{props=><Combobox {...props} data-device-product disabled={saving || !products.length} options={byBrand(products)} value={selected} placeholder="Choose a brand or product" onChange={id=>persist(id)}/>}</FormField>
    {!products.length && <Note role="status">{targets.length>1 ? 'No product fits all of these devices. Choose devices of the same type.' : 'The catalog has no product for this device yet. An Admin can add one.'}</Note>}
    {product && <>
      <p className="m-0 text-[15px]">{product.brand && <b className="font-semibold">{product.brand} </b>}{product.name}<span className="block text-muted-foreground">{product.scope_complete===false && 'Listed parts only: '}{priceOf(product)}</span></p>
      {product.specifications && <Note>{product.specifications}</Note>}
      {quoteBasis && <Note>The price comes from: {quoteBasis}</Note>}
      {/family|configuration|to be specified/i.test(`${product.name} ${product.specifications || ''}`) && <Note>This is a product family, not one exact model. The 3D view shows a typical one.</Note>}
      {product.scope_complete===false && <Note>The price covers only the listed parts. The other parts still need a price.</Note>}
      {product.unit_price==null && <Note role="status">It has no price yet, so its cost is missing until an Admin adds one.</Note>}
      <div className="empty:hidden">
        {product.scope && <CardMore title="What the price covers"><Note>{product.scope}</Note></CardMore>}
        {product.source_references?.length>0 && <CardMore title="Where it comes from"><ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[15px]">{product.source_references.filter(url=>url.startsWith('https://')).map(url=><li key={url}><a className="underline underline-offset-3" href={url} target="_blank" rel="noreferrer">{new URL(url).hostname.replace(/^www\./,'')}</a></li>)}</ul></CardMore>}
      </div>
    </>}
    {status.message && <p role={status.kind==='error'?'alert':'status'} className={status.kind==='error'?'m-0 text-[15px] text-destructive':'m-0 text-[15px]'}>{status.message}</p>}
    <div className="flex flex-wrap gap-2">
      {status.kind==='error' && <SmallButton variant="secondary" onClick={()=>persist(retry.current?.materialId,{reset:retry.current?.reset,retryRequest:true})}>Try again</SmallButton>}
      <SmallButton disabled={saving} onClick={onClose}>Done</SmallButton>
      {hasOverride && <SmallButton disabled={saving} onClick={()=>persist(null,{reset:true})}>Use the plan’s choice</SmallButton>}
    </div>
  </section>
}
