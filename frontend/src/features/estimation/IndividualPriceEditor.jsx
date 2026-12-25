import { useEffect, useId, useRef, useState } from 'react'
import { fetchItemPrices, saveIndividualPrices } from '../../api/itemPricing.js'
import { legendDescription } from '../../api/legendChoices.js'
import { Button } from '../../components/ui/button.jsx'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '../../components/ui/dialog.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { matches } from '../../lib/matches.js'
import { unitWord } from './materialWords.js'

/** What each line is called. `nameOf` gives the name on the plan; without it, lines alike get a number. */
function titled(items, nameOf) {
  const seen = {}
  return Object.fromEntries(items.map(row => {
    const name = legendDescription(row.name), kind = row.kind === 'path' ? row.material_kind === 'wire' ? 'Wire' : 'Conduit' : 'Device', number = seen[kind + name] = (seen[kind + name] || 0) + 1
    const known = nameOf?.((row.symbol_ids || row.path_ids || [row.path_id])[0])
    return [row.item_key, { title: known || `${name} ${number}`, kind: known && !known.startsWith(name) ? `${kind}: ${name}` : kind }]
  }))
}

export function IndividualPriceEditor({projectId,floorPlanId,disabled,nameOf,onSaved}) {
  const id=useId()
  const [open,setOpen]=useState(false),[loaded,setLoaded]=useState(null),[edits,setEdits]=useState({})
  const [query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[error,setError]=useState(''),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false)
  const request=useRef(null),pending=useRef(null)
  useEffect(()=>{
    if(!open)return
    const controller=new AbortController()
    fetchItemPrices(projectId,{signal:controller.signal}).then(data=>{
      if(controller.signal.aborted)return
      setLoaded(data);setEdits({});setError('');setUncertain(false);pending.current=null
    }).catch(failure=>{if(!controller.signal.aborted)setError(failure.message)})
    return ()=>controller.abort()
  },[open,projectId,floorPlanId])
  useEffect(()=>()=>request.current?.abort(),[])
  const titles=titled((loaded?.items || []).filter(row=>!floorPlanId || row.floor_plan_id===floorPlanId),nameOf)
  const rows=(loaded?.items || []).filter(row=>(!floorPlanId || row.floor_plan_id===floorPlanId)
    && (filter==='all' || row.kind===filter)
    && matches({label:titles[row.item_key].title,description:titles[row.item_key].kind},query))
  async function save() {
    if(busy || !loaded)return
    const selection=pending.current || {request_id:crypto.randomUUID(),expected_version:loaded.assignment_version,
      items:Object.entries(edits).map(([item_key,value])=>({item_key,unit_price:value.price,currency:value.currency}))}
    if(!selection.items.length)return
    pending.current=selection
    const controller=new AbortController();request.current=controller
    setBusy(true);setError('')
    try {
      await saveIndividualPrices(projectId,selection,{signal:controller.signal})
      if(controller.signal.aborted)return
      pending.current=null;setUncertain(false);setOpen(false);setLoaded(null);setEdits({});onSaved?.()
    } catch(failure) {
      if(!controller.signal.aborted) {
        setError(failure.message)
        const retry=!failure.status || failure.status>=500
        setUncertain(retry);if(!retry)pending.current=null
      }
    } finally {if(!controller.signal.aborted)setBusy(false)}
  }
  function change(row,key,value) {
    const previous=edits[row.item_key] || {price:String(row.unit_price ?? row.client_unit_price ?? ''),currency:row.currency || 'PHP'}
    setEdits(current=>({...current,[row.item_key]:{...previous,[key]:value}}))
  }
  const blocked = !Object.keys(edits).length || Object.values(edits).some(value => value.price === '' || !/^[A-Z]{3}$/.test(value.currency))
  return <Dialog open={open} onOpenChange={value => { if (!busy) { setOpen(value); if (!value) setLoaded(null) } }}>
    <DialogTrigger asChild><Button variant="outline" size="sm" className="self-start text-[15px]" disabled={disabled}>Prices one by one</Button></DialogTrigger>
    <DialogContent className="flex max-h-[85dvh] w-[min(760px,calc(100vw-32px))] max-w-none flex-col gap-4 overflow-hidden">
      <div><DialogTitle>Prices one by one</DialogTitle><DialogDescription>A price here counts for one device or wire on {floorPlanId ? 'this plan' : 'this project'}. Saved estimates stay as they are.</DialogDescription></div>
      <div className="flex flex-wrap gap-3">
        <FormField id={`${id}-find`} label="Find" className="min-w-55 flex-1">{field => <Input {...field} type="search" value={query} onChange={event => setQuery(event.target.value)}/>}</FormField>
        <FormField id={`${id}-kind`} label="Show">{field => <NativeSelect {...field} value={filter} onChange={event => setFilter(event.target.value)}><option value="all">Everything</option><option value="device">Devices</option><option value="path">Wires and conduits</option></NativeSelect>}</FormField>
      </div>
      {!loaded && !error && <Loading label="Opening the prices…" rows={4}/>}
      <form className="flex min-h-0 flex-col gap-4" onSubmit={event => { event.preventDefault(); save() }}>
        {rows.length > 0 && <div className="min-h-0 overflow-y-auto border-t border-border"><fieldset disabled={busy || uncertain} className="m-0 min-w-0 border-0 p-0"><legend className="sr-only">Prices</legend>
          <ul className="m-0 list-none p-0">{rows.map(row => { const { title, kind } = titles[row.item_key], unit = unitWord(row.unit === 'source pixel' ? 'meter' : row.unit); return <li key={row.item_key} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border py-2.5 pr-1">
            <p className="m-0 min-w-45 flex-1"><span className="font-semibold">{title}</span><span className="block text-[15px] text-muted-foreground">{kind}, price per {unit}</span></p>
            <Input aria-label={`Price per ${unit}, ${title}, ${kind}`} type="number" inputMode="decimal" min="0" max="1000000000" step="any" className="w-36" value={edits[row.item_key]?.price ?? row.unit_price ?? row.client_unit_price ?? ''} onChange={event => change(row, 'price', event.target.value)}/>
            <Input aria-label={`Currency, ${title}, ${kind}`} maxLength={3} pattern="[A-Z]{3}" title="Three letters, such as PHP" className="w-20" value={edits[row.item_key]?.currency ?? row.currency ?? 'PHP'} onChange={event => change(row, 'currency', event.target.value.toUpperCase())}/>
          </li> })}</ul>
        </fieldset></div>}
        {loaded && !rows.length && <p role="status" className="m-0 text-muted-foreground">{loaded.items?.length ? 'Nothing matches. Try a shorter word.' : 'Nothing on this plan has a price yet. Save the plan first.'}</p>}
        {error && <p role="alert" className="m-0 text-destructive">{error}</p>}
        <DialogFooter><Button type="submit" variant="secondary" disabled={busy || blocked}>{busy ? 'Saving…' : uncertain ? 'Try again' : 'Save prices'}</Button><DialogClose asChild><Button variant="outline" disabled={busy}>Cancel</Button></DialogClose></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
