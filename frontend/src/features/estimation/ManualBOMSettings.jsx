import { useId, useState } from 'react'
import { legendDescription } from '../../api/legendChoices.js'
import { Checkbox } from '../../components/ui/checkbox.jsx'
import { Combobox } from '../../components/ui/combobox.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { count } from '../admin/catalogWords.js'
import { Note, SmallButton } from '../detection-review/editor/CardParts.jsx'
import { ConduitProductInput } from './ConduitProductInput.jsx'
import { byBrand, isSingleWire, priceOf, unitWord } from './materialWords.js'

/** A price, a length or a number of wires. `name` finds the field again when a link leads to it. */
function Amount({ label, hint, name, focus, onChange, ...props }) {
  const id = useId()
  return <FormField id={id} label={label} hint={hint}>{field => <Input {...field} data-material-field={name} autoFocus={Boolean(name) && focus === name} type="number" inputMode="decimal" step="any" onChange={event => onChange(event.target.value)} {...props}/>}</FormField>
}

/** What the plan uses for a type of device. Nothing chosen means VED's usual product. */
function DeviceProduct({ group, value, focus, onChange }) {
  const id = useId(), usual = group.materials.find(product => product.id === group.selected_material_id), chosen = group.materials.find(product => String(product.id) === value)
  const options = [{ id: '', label: 'VED’s usual product', description: usual && !value ? `${usual.name}, ${priceOf(usual)}` : undefined }, ...byBrand(group.materials)]
  return <FormField id={id} label={`${legendDescription(group.name)}, ${count(Number(group.quantity), 'device', 'devices')}`} hint={!group.materials.length ? 'The catalog has no product for this type yet.' : chosen?.price_required ? 'This product has no price yet, so its cost is missing.' : undefined}>
    {field => <Combobox {...field} data-material-field={`device-${group.class_id}`} autoFocus={focus === `device-${group.class_id}`} disabled={!group.materials.length} options={options} value={value} onChange={onChange}/>}
  </FormField>
}

export function ManualBOMSettings({ options, values, onChange, disabled, focusField }) {
  const connections = useId(), conduitField = useId(), wireField = useId()
  const [wire, setWire] = useState(String(values.wire || options.selected_wire_material_id || options.items?.find(row => row.material_kind === 'wire' && row.material_id)?.material_id || ''))
  const [conduitId, setConduitId] = useState(values.conduit || '')
  const [wirePrice, setWirePrice] = useState(values.purchasePricing?.wire?.price ?? '')
  const [wireLength, setWireLength] = useState(values.purchasePricing?.wire?.meters_per_unit ?? values.wireMetersPerUnit ?? '')
  const [conduitPrice, setConduitPrice] = useState(values.purchasePricing?.conduit?.price ?? '')
  const [conduitLength, setConduitLength] = useState(values.purchasePricing?.conduit?.meters_per_unit ?? '')
  const [conductorCount, setConductorCount] = useState(values.conductorCount ?? values.automaticDefaults?.conductor_count ?? options.items?.find(row => row.material_kind === 'wire' && row.conductor_count)?.conductor_count ?? options.default_conductor_count ?? '')
  const [countEdited, setCountEdited] = useState(false), [counted, setCounted] = useState(null)
  const [devices, setDevices] = useState(() => Object.fromEntries((options.device_groups || []).map(group => [group.class_id, String(values.deviceMaterials?.[group.class_id] || '')])))
  const selectedWire = options.wire_materials?.find(product => String(product.id) === wire)
  const currentWire = options.items?.find(row => row.material_kind === 'wire' && row.material_id) || options.items?.find(row => row.material_kind === 'wire')
  const priceWire = selectedWire || options.wire_materials?.find(product => product.id === currentWire?.material_id)
  const effectiveWireId = selectedWire?.id || currentWire?.material_id
  const pair = options.wire_conduit_pairs?.find(each => each.wire_material_id === effectiveWireId)
  const placementCounts = (options.items || []).filter(row => row.material_kind === 'wire').reduce((all, row) => ({ ...all, [row.installation_method || 'unknown']: (all[row.installation_method || 'unknown'] || 0) + (row.path_ids?.length || 1) }), {})
  const primaryPlacement = Object.keys(placementCounts).sort((one, other) => placementCounts[other] - placementCounts[one])[0]
  const underFloor = primaryPlacement === 'concealed_under_floor' && pair?.under_floor_conduit_material_id
  const allowed = new Set([pair?.conduit_material_id, pair?.under_floor_conduit_material_id, ...(pair?.conduit_options || [])])
  const conduits = (options.conduit_materials || []).filter(product => allowed.has(product.id))
  const displayedConduitId = conduitId || String((underFloor ? pair?.under_floor_conduit_material_id : pair?.conduit_material_id) || '')
  const conduit = conduits.find(product => String(product.id) === displayedConduitId)
  const wireUnit = priceWire?.unit || currentWire?.unit || 'meter', conduitUnit = conduit?.unit || 'meter'
  const packLength = wireLength || priceWire?.meters_per_unit || pair?.wire_meters_per_unit || currentWire?.purchase_meters_per_unit
  const wireFactor = wireUnit === 'meter' ? 1 : Number(packLength)
  const pairConduitLength = underFloor ? pair.under_floor_meters_per_unit : pair?.conduit_meters_per_unit
  const conduitFactor = conduitUnit === 'meter' ? 1 : Number(conduitLength || conduit?.meters_per_unit || pairConduitLength)
  const wireQuote = selectedWire || currentWire
  // Current BOM rows may carry a normalized client rate per metre, while the
  // catalog product is sold by roll. Keep the input amount in its labelled unit.
  const normalizedWireRate = !selectedWire && currentWire?.unit === 'meter' && wireUnit !== 'meter'
  const currentWirePrice = wireQuote?.currency === 'PHP' && wireQuote.unit_price != null
    ? normalizedWireRate ? wireFactor > 0 ? Number(wireQuote.unit_price) * wireFactor : ''
      : wireQuote.unit === wireUnit ? wireQuote.unit_price : ''
    : ''
  const legacyWirePrice = values.wirePricePerMeter != null && wireFactor > 0 ? Number(values.wirePricePerMeter) * wireFactor : ''
  const wireDisplayPrice = wirePrice === '' ? !selectedWire && legacyWirePrice !== '' ? legacyWirePrice : currentWirePrice : wirePrice
  const conduitDisplayPrice = conduitPrice === '' ? conduit?.currency === 'PHP' ? conduit.unit_price ?? '' : '' : conduitPrice
  const conduitNotes = conduit && [pair.assumed && 'VED’s usual conduit for this wire.', /with.*coupling/i.test(conduit.name) && 'One coupling comes with each length.', /\b(?:EMT|PVC)\b/i.test(conduit.name) && 'Fittings are priced on their own.'].filter(Boolean).join(' ')

  function chooseWire(id) { setWire(id); setConduitId(''); setWirePrice(''); setWireLength(''); setConduitPrice(''); setConduitLength('') }
  function save(event) {
    event.preventDefault()
    const purchases = {}
    if (priceWire && (wirePrice !== '' || wireLength !== '')) purchases.wire = { material_id: priceWire.id, ...(wirePrice !== '' ? { price: Number(wireDisplayPrice) } : {}), ...(wireFactor > 0 ? { meters_per_unit: wireFactor } : {}) }
    if (conduit && (conduitPrice !== '' || conduitLength !== '') && conduitFactor > 0) purchases.conduit = { material_id: conduit.id, ...(conduitPrice !== '' ? { price: Number(conduitDisplayPrice) } : {}), meters_per_unit: conduitFactor }
    onChange({
      wire: wire || ((purchases.wire || purchases.conduit || conduitId) && priceWire ? String(priceWire.id) : ''), conduit: conduitId || (purchases.conduit ? String(conduit.id) : ''), purchasePricing: purchases,
      ...(conductorCount !== '' && (countEdited || values.conductorCount != null) ? { conductorCount: Number(conductorCount) } : {}),
      ...(counted === null ? {} : { assumeConnections: counted }),
      wireMetersPerUnit: selectedWire && wireFactor > 0 ? wireFactor : undefined,
      wirePricePerMeter: !priceWire && wirePrice !== '' && wireFactor > 0 ? Number(wirePrice) / wireFactor : undefined,
      deviceMaterials: Object.fromEntries(Object.entries(devices).filter(([, id]) => id).map(([type, id]) => [type, Number(id)])),
    })
  }

  return <form onSubmit={save}><fieldset disabled={disabled} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
    <legend className="sr-only">Material choices</legend>
    <FormField id={wireField} label="Wire or cable">{field => <Combobox {...field} data-material-field="wire-product" autoFocus={focusField === 'wire-product'} options={byBrand(options.wire_materials || [])} value={wire} onChange={chooseWire} placeholder="Choose the wire or cable"/>}</FormField>
    <Amount label={`Price of the wire per ${unitWord(wireUnit)}, ₱`} min="0" max="1000000000" placeholder="As in the catalog" value={wireDisplayPrice} onChange={setWirePrice}
      hint={wireQuote?.currency && wireQuote.currency !== 'PHP' ? `The catalog has this price in ${wireQuote.currency}. Type one in pesos if you need it.` : normalizedWireRate && wireFactor > 0 && wirePrice === '' ? `The price per m, times ${wireFactor} m. If you change it, VED counts whole ${unitWord(wireUnit)}s.` : undefined}/>
    {wireUnit !== 'meter' && <Amount label={`Meters in one ${unitWord(wireUnit)}`} name="wire-length" focus={focusField} min="0.0001" max="100000" value={packLength || ''} onChange={setWireLength}
      hint={wireFactor > 0 ? undefined : 'The price list does not give it. Without it this wire has no cost. You can add it later.'}/>}
    {(isSingleWire(priceWire) || focusField === 'conductor-count') && <Amount label="Single wires side by side" name="conductor-count" focus={focusField} min="1" max="1000" step="1" required value={conductorCount} onChange={value => { setConductorCount(value); setCountEdited(true) }} hint="Three wires on a 10 m path need 30 m of wire."/>}
    <FormField id={conduitField} label="Conduit" hint={pair ? conduitNotes || undefined : 'Choose the wire first. Its conduits then show here.'}>{field => <ConduitProductInput {...field} products={conduits} value={displayedConduitId} disabled={!pair} onChange={id => { setConduitId(id); setConduitPrice(''); setConduitLength('') }}/>}</FormField>
    {conduit && <>
      <Amount label={`Price of the conduit per ${unitWord(conduitUnit)}, ₱`} min="0" max="1000000000" placeholder="As in the catalog" value={conduitDisplayPrice} onChange={setConduitPrice}/>
      {conduitUnit !== 'meter' && <Amount label={`Meters in one ${unitWord(conduitUnit)}`} name="conduit-length" focus={focusField} min="0.0001" max="100000" required value={conduitLength || conduit.meters_per_unit || pairConduitLength || ''} onChange={setConduitLength}/>}
    </>}
    <h3 className="m-0 mt-1 text-base font-semibold">Devices</h3>
    {(options.device_groups || []).map(group => <DeviceProduct key={group.class_id} group={group} focus={focusField} value={devices[group.class_id] || ''} onChange={id => setDevices(current => ({ ...current, [group.class_id]: id }))}/>)}
    {!options.device_groups?.length && <Note>There are no devices with a type on this plan yet.</Note>}
    <label htmlFor={connections} className="flex cursor-pointer items-start gap-2.5 text-[15px]"><Checkbox id={connections} className="mt-0.5" checked={counted ?? Boolean(values.assumeConnections)} onChange={event => setCounted(event.target.checked)}/><span>Count suggested wires that have no place yet, as an estimate</span></label>
    <SmallButton type="submit" variant="secondary" className="self-start">Save these choices</SmallButton>
  </fieldset></form>
}
