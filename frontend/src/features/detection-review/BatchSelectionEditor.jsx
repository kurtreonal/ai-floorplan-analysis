import {useState} from 'react'
import {applyWireEdits,applyWireHeights,heightTargetIds} from './wireJunctions.js'
import {withWiringMethod} from './wireDrawing.js'
import {selectionItems} from './workspaceSelection.js'
import './batchSelection.css'

export function BatchSelectionEditor({selection,draft,pixelsPerMeter,legends=[],onApply,onProduct,onClear,disabled}) {
  const items=selectionItems(selection)
  const rows=kind=>draft[`${kind}s`].filter(row=>items.some(item=>item.kind===kind && item.id===row.id))
  const devices=rows('symbol'),walls=rows('wall'),wires=rows('wiring')
  const [values,setValues]=useState({}),[error,setError]=useState(''),[message,setMessage]=useState('')
  const pendingSymbol=Boolean(values.legend) && devices.some(row=>String(row.symbol_legend_id)!==values.legend)
  const field=(name,label,options={})=><label>{label}<input type="number" step="any" min="0" {...options} value={values[name]??''} onChange={e=>setValues(current=>({...current,[name]:e.target.value}))} placeholder="Keep current values"/></label>
  function apply(event) {
    event.preventDefault();setError('');setMessage('')
    try {
      let next=draft
      const number=(name,min,max)=>{
        if(values[name]==null || values[name]==='')return null
        const value=Number(values[name]);if(!Number.isFinite(value)||value<min||value>max)throw new Error('Enter a valid value within the displayed range.')
        return value
      }
      const deviceHeight=number('deviceHeight',0,100),wallHeight=number('wallHeight',.001,1000),thickness=number('thickness',.001,1000)
      const deviceIds=new Set(devices.map(row=>row.id)),wallIds=new Set(walls.map(row=>row.id))
      if(values.legend) {
        const legend=legends.find(row=>String(row.id)===values.legend)
        if(!legend)throw new Error('Choose an available device symbol.')
        next={...next,symbols:next.symbols.map(row=>deviceIds.has(row.id)?{...row,symbol_legend_id:legend.id,custom_unit_price:null,gang_count_confirmed:/gang.*switch/i.test(legend.name),disposition:row.disposition==='added'?'added':'corrected'}:row)}
      }
      if(deviceHeight!=null)next={...next,symbols:next.symbols.map(row=>deviceIds.has(row.id)?{...row,mounting_height_meters:deviceHeight,mounting_reference:row.mounting_reference || 'device_center',mounting_height_source:'designer'}:row)}
      if(wallHeight!=null || thickness!=null)next={...next,walls:next.walls.map(row=>wallIds.has(row.id)?{...row,...(wallHeight!=null?{height_meters:wallHeight}:{}),...(thickness!=null?pixelsPerMeter>0?{thickness_meters:thickness,estimated_thickness_pixels:thickness*pixelsPerMeter}:{estimated_thickness_pixels:thickness}:{}),disposition:row.disposition==='added'?'added':'corrected'}:row)}
      if(wires.length) {
        const targets=heightTargetIds(next,wires.map(row=>row.id))
        const count=number('conductors',1,1000)
        if(count!=null && !Number.isInteger(count))throw new Error('The number of separate wires must be a whole number.')
        if(values.method || values.circuit || count!=null)next=applyWireEdits(next,next.wirings.map(row=>targets.has(row.id)?{...(values.method?withWiringMethod(row,values.method):row),...(values.circuit?{circuit_id:values.circuit}:{}),...(count!=null?{conductor_count:count}:{})}:row))
        const height=number('wireHeight',0,10000),depth=number('depth',0,1000)
        if(values.method==='concealed_in_ceiling' && height==null && next.wirings.some(row=>targets.has(row.id) && row.height_above_floor_meters<0))throw new Error('Enter an above-floor height when moving under-floor wiring to the ceiling.')
        if(height!=null || depth!=null) {
          const above=next.wirings.filter(row=>targets.has(row.id)&&row.installation_method!=='concealed_under_floor').map(row=>row.id)
          const below=next.wirings.filter(row=>targets.has(row.id)&&row.installation_method==='concealed_under_floor').map(row=>row.id)
          if(height!=null && above.length)next=applyWireHeights(next,above,{height,depth:0,onlyMissing:false})
          if(depth!=null && below.length)next=applyWireHeights(next,below,{height:0,depth,onlyMissing:false})
        }
      }
      if(next===draft){setMessage('Enter at least one value to change.');return}
      onApply(next);setMessage('Selection updated. Save changes to keep these edits.')
    }catch(e){setError(e.message)}
  }
  return <section className="batch-selection-editor" aria-label="Multiple selection">
    <header><strong>{items.length} items selected</strong><button type="button" onClick={onClear}>Clear selection</button></header>
    <p>Shift + click adds or removes an item. A regular click selects only that item. Blank fields keep each item’s current value.</p>
    <form onSubmit={apply}><fieldset disabled={disabled}>
      {devices.length>0 && <section><h3>{devices.length} devices</h3><label>Device symbol<select value={values.legend || ''} onChange={e=>setValues(current=>({...current,legend:e.target.value}))}><option value="">Keep current symbols</option>{legends.map(legend=><option key={legend.id} value={legend.id}>{legend.displayName}</option>)}</select></label>{field('deviceHeight','Height above floor (mtrs)',{max:100})}{pendingSymbol && <small>Apply the symbol change before choosing a compatible brand.</small>}<button type="button" disabled={pendingSymbol} onClick={()=>onProduct(devices,'symbol')}>Change selected device brands / products</button></section>}
      {walls.length>0 && <section><h3>{walls.length} walls</h3>{field('wallHeight','Wall height (mtrs)',{min:.001,max:1000})}{field('thickness',pixelsPerMeter>0?'Wall thickness (mtrs)':'Wall thickness (source px)',{min:.001,max:1000})}</section>}
      {wires.length>0 && <section><h3>{wires.length} wiring paths</h3><small>Joined segments also receive circuit, height and placement changes to keep connections consistent.</small>
        <label>Wiring placement<select value={values.method || ''} onChange={e=>setValues(current=>({...current,method:e.target.value,...(e.target.value==='concealed_under_floor'?{depth:current.depth || '0'}:{})}))}><option value="">Keep current placements</option><option value="concealed_in_ceiling">Ceiling</option><option value="concealed_under_floor">Under floor</option></select></label>
        {field('wireHeight','Height above floor (mtrs)',{max:10000})}{field('depth','Depth below floor (mtrs)',{max:1000})}{field('conductors','Number of separate wires per path',{min:1,max:1000,step:1})}
        <label>Circuit name<input maxLength="80" value={values.circuit || ''} placeholder="Keep current circuits" onChange={e=>setValues(current=>({...current,circuit:e.target.value}))}/></label>
        <button type="button" onClick={()=>onProduct(wires,'wiring')}>Change selected wiring products</button></section>}
      <button className="btn btn-primary" type="submit">Apply to selection</button>
    </fieldset></form>{error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
  </section>
}
