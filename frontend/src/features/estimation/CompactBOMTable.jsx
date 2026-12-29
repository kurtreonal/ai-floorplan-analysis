import { displayUnit } from '../../utils/displayUnits.js'
import { groupBOMRows } from './bomPricingRows.js'
import { orderNamed } from '../../utils/listOrder.js'
import { legendDescription } from '../../api/legendChoices.js'
import { Fragment,useState } from 'react'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import {getPlanEditorHref,getProjectHref,getLayoutHref} from '../../routes/projectRoutes.js'

const money=(value,currency)=>value==null ? '—' : new Intl.NumberFormat(undefined,currency ? {style:'currency',currency}:{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(value))
const label=row=>row.material_kind==='wire' ? 'Wire' : 'Conduit'
const amount=row=>`${new Intl.NumberFormat(undefined,{maximumFractionDigits:4}).format(Number(row.quantity))} ${displayUnit(row.unit)}`
// In a narrow place (`@max-xl`, a phone) an item's name has a line of its own and its numbers stand under it.
const CELL='py-3 pr-5 align-top font-normal last:pr-0',ITEM=`${CELL} @max-xl:col-span-3 @max-xl:pr-0 @max-xl:pb-1`
const NUMBER=`${CELL} text-right whitespace-nowrap tabular-nums @max-xl:pt-0 @max-xl:pr-0 @max-xl:empty:hidden`
const AMOUNT=`${NUMBER} @max-xl:text-left`,EACH=`${NUMBER} @max-xl:col-start-2`,COST=`${NUMBER} @max-xl:col-start-3`,ROW='@max-xl:grid @max-xl:grid-cols-[1fr_auto_6.5rem] @max-xl:gap-x-4'
const SMALL='mt-0.5 block text-sm leading-snug text-muted-foreground'
const LINK='inline-flex min-h-9 w-fit cursor-pointer items-center border-0 bg-transparent p-0 text-left text-[15px] font-medium text-foreground underline underline-offset-3 hover:decoration-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring'
// A plan's name from the planning sources; older responses only carry its id (panel audit A-14).
const planLabel=(planning,id)=>planning.sources?.find(source=>source.floor_plan_id===id && source.floor_plan_name)?.floor_plan_name || `Plan ${id}`

export function CompactBOMTable({planning,onUseRuler,onEditScale,onEditMaterials,onEditProduct,planScope}) {
  const [selection, setSelection] = useState({})
  // Totals and grouped quantities come from the server; the legacy fallback
  // only renders existing rows during a staggered deployment, never sums money.
  const labels={lighting:'Lighting layout',power:'Power layout',data:'Data layout'}
  const rank={lighting:0,power:1,data:2}
  const groups=orderNamed(planning.display_groups ?? groupBOMRows(planning.items)).sort((a,b)=>(rank[a.layout_category]??3)-(rank[b.layout_category]??3))
  const needsView=row=>planning.sources?.some(source=>source.floor_plan_id===row.floor_plan_id && source.page_id===row.page_id && source.scale_reason==='select_one_scaled_plan_view')
  return <div className="@container overflow-x-auto focus-visible:outline-3 focus-visible:outline-ring" role="region" aria-label="Draft material costs" tabIndex={0}>
    <table className="w-full min-w-140 border-collapse text-[15px] leading-snug @max-xl:block @max-xl:min-w-0" aria-label="Draft bill of materials">
      <thead className="@max-xl:block"><tr className={`${ROW} border-b border-input text-muted-foreground`}><th className={`${CELL} text-left @max-xl:sr-only`}>Item</th><th className={AMOUNT}>Quantity</th><th className={EACH}>Unit price</th><th className={COST}>Cost</th></tr></thead>
      <tbody className="@max-xl:block">{groups.map((group,groupIndex)=>{
        const members=group.members ?? group.components.flatMap(row=>(row.symbol_ids || row.path_ids || [row.path_id]).filter(Boolean).map(id=>({id,floor_plan_id:row.floor_plan_id,page_id:row.page_id})))
        const selectedMember = selection[group.key] == null ? null : members[Number(selection[group.key])]
        const wires=group.kind==='path',fitting=group.kind==='fitting',kind=wires || fitting?'wires':'devices',name=legendDescription(group.name).replace(/^(Wiring paths|Shared conduit)(?: — (\w))?/,(_,what,place)=>`${what==='Shared conduit' ? what:'Wires'}${place ? `, ${place.toLowerCase()}`:''}`)
        const parts=group.components.map((row,index)=>({row,
          product:(row.client_product_name || row.material_name) && `${!row.client_product_name && row.brand && !row.material_name?.toLowerCase().includes(row.brand.toLowerCase()) ? row.brand+' ':''}${row.client_product_name || row.material_name}`,
          fixes:<div className="flex flex-wrap gap-x-5 empty:hidden">{row.unit==='source pixel' && <MeasurementLinks row={row} planning={planning} members={members} selected={selectedMember} onEditScale={onEditScale} onUseRuler={onUseRuler} action={row.electrical_assignment_required?'wiring':needsView(row)?'view':'scale'}/>}
            {row.unit!=='source pixel' && index===0 && row.missing_vertical_inputs?.length>0 && <MeasurementLinks row={row} planning={planning} members={members} selected={selectedMember} onEditScale={onEditScale} action="heights"/>}
            <PurchaseInputFix row={row} planning={planning} members={members} selected={selectedMember} onEditMaterials={onEditMaterials} onEditProduct={onEditProduct} planScope={planScope}/></div>,
          quantity:row.unit==='source pixel' ? <span className="text-muted-foreground">Not measured</span>
            : <>{row.shared_purchase && Number(row.quantity)===0 ? 'Included in a shared purchase':amount(row)}
              {row.measured_meters != null && (row.unit !== 'meter' || row.purchase_increment_meters) && <small className={SMALL}>{Number(row.measured_meters).toFixed(2)} mtrs needed, {row.purchase_increment_meters ? `sold in lengths of ${row.purchase_increment_meters} mtrs`:`${row.purchase_meters_per_unit} mtrs in one ${displayUnit(row.unit)}`}</small>}
              {row.shared_purchase && Number(row.quantity)>0 && Number(row.shared_purchase_meters)>Number(row.measured_meters)+.01 && <small className={SMALL}>Enough for {Number(row.shared_purchase_meters).toFixed(2)} mtrs on this floor</small>}</>,
          price:(row.unit_price ?? row.client_unit_price ?? row.catalog_unit_price)==null ? <span className="text-muted-foreground">No price yet</span>
            : <>{money(row.unit_price ?? row.client_unit_price ?? row.catalog_unit_price,row.unit_price!=null || row.client_unit_price!=null ? row.currency:row.catalog_currency)}{row.unit_price==null && <small className={SMALL}>for one {displayUnit(row.client_unit_price!=null ? row.client_price_unit:row.catalog_price_unit)}</small>}</>}))
        const cost=group.costs ? Object.keys(group.costs).length ? <>{Object.entries(group.costs).map(([currency,total])=><div key={currency}>{money(total,currency)}</div>)}{group.purchase_cost_shared && <small className={SMALL}>Its share of the purchase</small>}{group.incomplete && <small className={SMALL}>Not complete</small>}</> : '—'
          : group.components.map((row,index)=><div key={index}>{money(row.line_total,row.currency)}</div>)
        const [only]=wires ? []:parts
        return <Fragment key={group.key}>{(groupIndex===0 || groups[groupIndex-1].layout_category!==group.layout_category) && <tr className="bom-layout-heading @max-xl:block"><th colSpan={4} className="border-b border-border bg-muted px-3 py-2.5 text-left font-semibold @max-xl:block">{labels[group.layout_category] || 'Layout type not chosen'}</th></tr>}
          <tr className={wires ? ROW:`${ROW} border-b border-border`}>
            <td className={ITEM}><strong className="text-base font-semibold">{name}</strong>
              {only?.product && <small className={SMALL}>{only.product}</small>}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 not-empty:mt-1.5">{members.length>1 && !fitting && <span className="w-64 max-w-full"><NativeSelect className="h-9 min-h-9 text-[15px]" aria-label={`Which ${kind}, ${name}`} value={selection[group.key] ?? ''} onChange={e => setSelection(current => ({ ...current, [group.key]: e.target.value || null }))}>
                <option value="">All {members.length} {kind}</option>
                {members.map((member,index)=><option key={index} value={String(index)}>{`${wires || fitting ? 'Wire':'Device'} ${index + 1}`}{member.measurement?.total_meters != null ? `, ${Number(member.measurement.total_meters).toFixed(2)} m` : ''}{member.floor_plan_id ? `, ${planLabel(planning,member.floor_plan_id)}`:''}</option>)}
              </NativeSelect></span>}
              {onEditMaterials && !fitting && !group.components[0]?.shared_conduit && <WorkspaceProductLink group={group} planning={planning} member={selectedMember || members[0]} onEdit={onEditProduct} planScope={planScope}/>}</div>
              {wires && selectedMember && <small className={SMALL}>{selectedMember.measurement?.total_meters != null ? `This wire is ${Number(selectedMember.measurement.total_meters).toFixed(2)} m long${selectedMember.measurement.incomplete ? ', without the parts that have no height yet' : ''}.` : 'This wire has no measured length yet.'}{members.length > 1 && ' Parts that wires share are counted once.'}</small>}
              {group.components.some(row=>row.connection_assumed) && <small className={SMALL}>Uses the drawn route and the usual heights.</small>}
              {fitting && <small className={SMALL}>Counted from the homerun route</small>}
              {only?.fixes}
            </td>
            <td className={AMOUNT}>{!wires && parts.map((part,index)=><div key={index}>{part.quantity}</div>)}</td>
            <td className={EACH}>{!wires && parts.map((part,index)=><div key={index}>{part.price}</div>)}</td>
            <td className={COST}>{cost}</td>
          </tr>
          {wires && parts.map((part,index)=><tr key={index} className={`bom-part ${ROW} border-b border-border`}><td className={`${ITEM} pl-5`}>{label(part.row)}{part.product && <small className={SMALL}>{part.product}</small>}{part.fixes}</td><td className={`${AMOUNT} @max-xl:pl-5`}>{part.quantity}</td><td className={EACH}>{part.price}</td><td className={COST}/></tr>)}
        </Fragment>
      })}</tbody>
      <tfoot className="@max-xl:block">{planning.cost_summary && Object.keys(planning.cost_summary.currencies).length ? Object.entries(planning.cost_summary.currencies).map(([currency,amounts])=><TotalRows key={currency} currency={currency} amounts={amounts} partial={planning.cost_summary.incomplete} estimated={planning.cost_summary.estimated}/>) : Object.keys(planning.priced_subtotals || {}).length ? Object.entries(planning.priced_subtotals).map(([currency,total])=><Total key={currency} main name={planning.unpriced_items>0 ? 'Priced so far':'Total'}>{money(total,currency)}</Total>)
        : planning.cost_summary?.known_costs_without_currency ? <TotalRows amounts={planning.cost_summary.known_costs_without_currency} partial={planning.cost_summary.incomplete} estimated={planning.cost_summary.estimated}/>
          : <Total main name="Total">—</Total>}</tfoot>
    </table>
    {!groups.length && <p className="my-4">No devices or wiring yet.</p>}
  </div>
}

function WorkspaceProductLink({group,planning,member,text,field,onEdit,planScope}) {
  // Beside its own plan the product opens right there. A link leads to the other plans.
  if(onEdit && member?.id && member.floor_plan_id===planScope)return <button type="button" className={LINK} onClick={()=>onEdit({kind:group.kind==='device'?'symbol':'wiring',id:member.id},field)}>{text || 'Edit on the plan'}</button>
  const source=planning.sources?.find(s=>s.floor_plan_id===member?.floor_plan_id && (!member?.page_id || s.page_id===member.page_id) && (!member?.candidate_run_id || member.candidate_run_id===s.candidate_run_id) && s.processing_job_id)
  return source && member?.id ? <a className={LINK} href={getPlanEditorHref(planning.project_id,source.floor_id,source.floor_plan_id,source.processing_job_id)+'?measure=product'+(field?'-'+field:'')+'&target='+encodeURIComponent(member.id)}>{text || 'Edit on the plan'}</a>:null
}

function MeasurementLinks({row,planning,members,selected,onEditScale,onUseRuler,action:requestedAction}) {
  const issues=(row.measurement_issues || []).filter(issue=>!selected || issue.path_id===selected.id)
  const repair=requestedAction==='heights' ? issues.find(issue=>issue.kind==='wire-height') || issues.find(issue=>issue.kind==='device-height'):null
  const beyond=issues.find(issue=>issue.kind==='other-floor')
  const action=beyond?'wiring':repair?.kind || (requestedAction==='heights' && selected?'wire-height':requestedAction)
  const unresolved=row.unresolved_path_ids || []
  const connectionTarget=selected && unresolved.includes(selected.id) ? selected.id:unresolved[0] || row.measurement_issues?.find(issue=>issue.kind==='wiring')?.path_id
  const target=beyond?beyond.path_id:action==='device-height'?repair?.symbol_id:action==='wiring'?connectionTarget || selected?.id || row.path_ids?.[0] || row.path_id:repair?.path_id || selected?.id || row.path_ids?.[0] || row.path_id
  const labels={view:'Choose the plan to measure',scale:'Set the scale',wiring:'Check this wire’s connections',heights:'Set the heights',
    'wire-height':row.installation_method==='concealed_under_floor'?'Set the wire’s depth':'Set the wire’s height','device-height':'Set the device’s height',
    'material-wire':'Choose the wire','material-wire-length':'Enter the meters in a roll','material-conduit-length':'Enter the meters in a length','material-conductor-count':'Enter the number of wires inside'}
  if(beyond)labels.wiring='See what this homerun needs'
  const heightTargets=action==='wire-height' ? [...new Set((selected?[selected]:members).map(member=>member.id).filter(Boolean))]:[]
  if(heightTargets.length>1)labels['wire-height']=row.installation_method==='concealed_under_floor'?`Set the depth of ${heightTargets.length} wires`:`Set the height of ${heightTargets.length} wires`
  if(onEditScale)return <button type="button" className={LINK} onClick={()=>onEditScale(action,target,heightTargets)}>{labels[action]}</button>
  if(onUseRuler && action==='scale')return <button type="button" className={LINK} onClick={onUseRuler}>{labels[action]}</button>
  const refs=selected?[selected]:members.length?members:[row]
  const sources=(planning.sources || []).filter(source=>refs.some(ref=>ref.floor_plan_id===source.floor_plan_id && (!ref.page_id || ref.page_id===source.page_id) && (!ref.candidate_run_id || ref.candidate_run_id===source.candidate_run_id)))
  const unique=[...new Map(sources.map(source=>[`${source.floor_plan_id}:${source.processing_job_id}`,source])).values()]
  const sourceTargets=source=>{
    const scoped=refs.filter(ref=>ref.floor_plan_id===source.floor_plan_id && (!ref.page_id || ref.page_id===source.page_id) && (!ref.candidate_run_id || ref.candidate_run_id===source.candidate_run_id))
    const chosen=action==='wire-height'?(scoped.find(ref=>ref.id===target)?.id || scoped[0]?.id || target):target
    return (chosen?'&target='+encodeURIComponent(chosen):'')+(action==='wire-height' && scoped.some(ref=>ref.id)?'&targets='+encodeURIComponent([...new Set(scoped.map(ref=>ref.id).filter(Boolean))].join(',')):'')
  }
  return <>{unique.map(source=><a key={`${source.floor_plan_id}:${source.processing_job_id}`} className={LINK} href={source.processing_job_id ? getPlanEditorHref(planning.project_id,source.floor_id,source.floor_plan_id,source.processing_job_id)+'?measure='+(action==='scale' && source.scale_reason==='select_one_scaled_plan_view'?'view':action)+sourceTargets(source):getLayoutHref(planning.project_id,source.floor_id)}>{labels[action]}{unique.length>1?` · ${source.floor_plan_name || `Plan ${source.floor_plan_id}`}`:''}</a>)}
    {!unique.length && planning.project_id && <a className={LINK} href={getProjectHref(planning.project_id)}>Open the project</a>}</>
}

function PurchaseInputFix({row,planning,members,selected,onEditMaterials,onEditProduct,planScope}) {
  if(row.material_kind!=='wire' && row.material_kind!=='conduit')return null
  if(row.pricing_state==='conductor_count_required')return <WorkspaceProductLink group={{kind:'path'}} planning={planning} member={selected || members[0]} field="conductors" text="Enter the number of wires inside" onEdit={onEditProduct} planScope={planScope}/>
  const product=planning.wire_materials?.find(m=>m.id===row.material_id)
  const missingRoll=row.material_kind==='wire' && product && product.unit!=='meter' && !(row.wire_meters_per_unit || row.purchase_meters_per_unit || product.meters_per_unit)
  const field=row.purchase_input_required || (missingRoll?'wire-length':row.material_kind==='wire' && !row.material_id && row.unit_price==null && row.client_unit_price==null?'wire-product':null)
  if(!field)return null
  const action=field==='wire-product'?'material-wire':field==='wire-length'?'material-wire-length':'material-conduit-length'
  const title=field==='wire-product'?'Choose the wire':field==='wire-length'?`Enter the meters in a ${product?.unit || 'roll'}`:'Enter the meters in a length'
  if((selected || members[0])?.id && planning.sources?.some(source=>source.floor_plan_id===(selected || members[0]).floor_plan_id && source.processing_job_id))return <WorkspaceProductLink group={{kind:'path'}} planning={planning} member={selected || members[0]} field={field==='wire-product'?'wire':field==='wire-length'?'wire-length':'conduit-length'} text={title} onEdit={onEditProduct} planScope={planScope}/>
  if(onEditMaterials && (planScope===row.floor_plan_id || !row.floor_plan_id))return <button type="button" className={LINK} onClick={()=>onEditMaterials(field)}>{title}</button>
  return <MeasurementLinks row={row} planning={planning} members={members} selected={selected} action={action}/>
}

function Total({name,main=false,children}) {
  return <tr className={`@max-xl:flex @max-xl:justify-between ${main ? 'text-[17px]':'text-muted-foreground'}`}><th scope="row" colSpan={3} className={`pr-5 text-right ${main ? 'py-3 font-semibold':'py-1 font-normal'}`}>{name}</th><td className={`text-right whitespace-nowrap tabular-nums ${main ? 'py-3 font-semibold':'py-1'}`}>{children}</td></tr>
}
function TotalRows({currency,amounts,partial,estimated}) {
  return <>
    {[['devices','Devices'],['conduit','Conduit'],['fittings','Conduit fittings'],['wire','Wire']].filter(([key])=>key!=='fittings' || amounts[key]!=null).map(([key,name])=><Total key={key} name={name}>{money(amounts[key],currency)}</Total>)}
    <Total main name={<>{estimated ? 'Estimated total':'Total so far'}{partial && ', not complete'}</>}>{money(amounts.total,currency)}</Total>
  </>
}
