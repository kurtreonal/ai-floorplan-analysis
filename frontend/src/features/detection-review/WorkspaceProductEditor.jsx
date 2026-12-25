import { useEffect, useId, useRef, useState } from 'react'
import { saveMaterialSelection } from '../../api/materialSelection.js'
import { Combobox } from '../../components/ui/combobox.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { ConduitProductInput } from '../estimation/ConduitProductInput.jsx'
import { byBrand, isSingleWire, unitWord } from '../estimation/materialWords.js'
import { DeviceBrandEditor } from './DeviceBrandEditor.jsx'
import { Note, SmallButton } from './editor/CardParts.jsx'

export function WorkspaceProductEditor(props) {
  return props.kind === 'symbol' ? <DeviceBrandEditor {...props}/> : <WireProductEditor {...props}/>
}

function Amount({ name, label, hint, onChange, ...props }) {
  const id = useId()
  return <div data-workspace-field={name}><FormField id={id} label={label} hint={hint}>{field => <Input {...field} type="number" inputMode="decimal" step="any" required onChange={event => onChange(event.target.value)} {...props}/>}</FormField></div>
}

/** Joined wires share one product and one conduit. */
function WireProductEditor({ projectId, floorPlanId, candidateRunId, item, planning, onSaved, onClose, focusField = '', targetItems }) {
  const wireField = useId(), conduitField = useId(), form = useRef(null), retry = useRef(null)
  const rows = planning.items || [], row = rows.find(each => each.material_kind === 'wire' && each.path_ids?.includes(item.id))
  const products = planning.wire_materials || [], saved = planning.material_selection?.itemMaterials?.[`wire:${item.id}`]
  const current = saved?.candidate_run_id === candidateRunId && products.some(product => product.id === saved.material_id) ? saved : null
  const [material, setMaterial] = useState(String(current?.material_id || row?.material_id || ''))
  const [conduit, setConduit] = useState(String(current?.conduit_id || rows.find(each => each.material_kind === 'conduit' && each.path_ids?.includes(item.id))?.material_id || ''))
  const [count, setCount] = useState(current?.conductor_count ?? row?.conductor_count ?? planning.material_selection?.conductorCount ?? planning.default_conductor_count ?? '')
  const [length, setLength] = useState(current?.wire_meters_per_unit ?? ''), [conduitLength, setConduitLength] = useState(current?.conduit_meters_per_unit ?? '')
  const [countEdited, setCountEdited] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const product = products.find(each => String(each.id) === material), single = isSingleWire(product)
  const rule = planning.wire_conduit_pairs?.find(pair => String(pair.wire_material_id) === material)
  const allowed = new Set([rule?.conduit_material_id, rule?.under_floor_conduit_material_id, ...(rule?.conduit_options || [])])
  const conduits = (planning.conduit_materials || []).filter(each => allowed.has(each.id))
  const displayedConduit = allowed.has(Number(conduit)) ? conduit : String((item.installation_method === 'concealed_under_floor' ? rule?.under_floor_conduit_material_id : null) || rule?.conduit_material_id || '')
  const conduitProduct = conduits.find(each => String(each.id) === displayedConduit)
  const conduitPackLength = conduitProduct?.meters_per_unit || (Number(displayedConduit) === rule?.under_floor_conduit_material_id ? rule?.under_floor_meters_per_unit : rule?.conduit_meters_per_unit)
  const assumedCount = !countEdited && Boolean(current?.conductor_count_assumed ?? row?.conductor_count_assumed ?? (current?.conductor_count == null && row?.conductor_count == null && planning.material_selection?.conductorCount == null))
  const ids = targetItems?.length ? targetItems.map(target => target.id) : row?.path_ids || [item.id]
  const perMeter = focusField === 'wire-length' && product?.unit === 'meter' || focusField === 'conduit-length' && conduitProduct?.unit === 'meter'

  useEffect(() => {
    if (!focusField) return
    const field = form.current?.querySelector(`[data-workspace-field="${focusField}"]`)
    field?.querySelector('input,select')?.focus({ preventScroll: true })
    field?.scrollIntoView?.({ block: 'nearest' })
  }, [focusField])

  async function save(event, reset = false) {
    event?.preventDefault(); setBusy(true); setError('')
    const choices = { ...planning.material_selection?.itemMaterials }
    for (const id of ids) {
      const key = `wire:${id}`
      if (reset) delete choices[key]
      else choices[key] = { kind: 'wire', candidate_run_id: candidateRunId, material_id: Number(material), conduit_id: Number(displayedConduit),
        ...(single && count !== '' && (countEdited || current?.conductor_count != null) ? { conductor_count: Number(count), conductor_count_assumed: assumedCount } : {}),
        ...(length !== '' ? { wire_meters_per_unit: Number(length) } : {}), ...(conduitLength !== '' ? { conduit_meters_per_unit: Number(conduitLength) } : {}) }
    }
    const settings = { itemMaterials: choices }, serialized = JSON.stringify(settings)
    if (retry.current?.serialized !== serialized) retry.current = { serialized, requestId: crypto.randomUUID(), expectedVersion: planning.material_selection_revision || 0 }
    try { await saveMaterialSelection(projectId, { floorPlanId, ...retry.current, settings }); onSaved(); onClose() }
    catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }

  return <form ref={form} className="flex flex-col gap-3.5" onSubmit={save}>
    {ids.length > 1 && <Note>{targetItems?.length ? `This counts for all ${ids.length} wires.` : `This wire is joined to others. The choice counts for all ${ids.length}.`}</Note>}
    <div data-workspace-field="wire"><FormField id={wireField} label="Wire or cable" hint={product && !single ? 'A cable counts once. The wires inside it need no number.' : undefined}>{field => <Combobox {...field} options={byBrand(products)} value={material} placeholder="Choose the wire or cable" onChange={id => { setMaterial(id); setConduit(''); setLength(''); setConduitLength('') }}/>}</FormField></div>
    {!products.length && <Note role="status">The catalog has no wire for this plan yet. An Admin can add one.</Note>}
    {perMeter && <Note role="status">This one is sold by the meter, so it needs no length.</Note>}
    {single && <Amount name="conductors" label="Single wires side by side" min="1" max="1000" step="1" value={count} onChange={value => { setCount(value); setCountEdited(true) }} hint={`${assumedCount ? 'This number is a guess. ' : ''}Three wires on a 10 m path need 30 m of wire.`}/>}
    {product && product.unit !== 'meter' && (!(product.meters_per_unit || rule?.wire_meters_per_unit) || focusField === 'wire-length') && <Amount name="wire-length" label={`Meters in one ${unitWord(product.unit)}`} min="0.0001" max="100000" value={length || product.meters_per_unit || rule?.wire_meters_per_unit || ''} onChange={setLength} hint="It is printed on the pack. This is not the length on the plan."/>}
    <div data-workspace-field="conduit"><FormField id={conduitField} label="Conduit" hint={!product ? 'Choose the wire first. Its conduits then show here.' : !rule ? 'VED has no conduit for this wire yet. An Admin can add one.' : rule.assumed ? 'VED’s usual conduit for this wire.' : undefined}>{field => <ConduitProductInput {...field} products={conduits} value={displayedConduit} disabled={!rule} onChange={id => { setConduit(id); setConduitLength('') }}/>}</FormField></div>
    {conduitProduct && conduitProduct.unit !== 'meter' && (!conduitPackLength || focusField === 'conduit-length') && <Amount name="conduit-length" label={`Meters in one ${unitWord(conduitProduct.unit)}`} min="0.0001" max="100000" value={conduitLength || conduitPackLength || ''} onChange={setConduitLength}/>}
    {error && <p role="alert" className="m-0 text-[15px] text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <SmallButton type="submit" variant="secondary" disabled={busy || !product || !displayedConduit}>{busy ? 'Saving…' : 'Save'}</SmallButton>
      {current && <SmallButton disabled={busy} onClick={event => save(event, true)}>Use the plan’s choice</SmallButton>}
      <SmallButton variant="ghost" disabled={busy} onClick={onClose}>Cancel</SmallButton>
    </div>
  </form>
}
