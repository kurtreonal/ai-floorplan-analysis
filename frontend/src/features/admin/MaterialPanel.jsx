import { useId, useState } from 'react'
import { createAdminCatalogItem } from '../../api/materialPrices.js'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { SidePanel } from '../../components/ui/side-panel.jsx'
import { useSend } from '../../lib/useSend.js'
import { compareLabels } from '../../utils/listOrder.js'
import { CURRENCIES, PRICE_ERROR, readPrice } from './catalogWords.js'

const UNITS = ['piece', 'unit', 'set', 'meter', 'length', 'roll'], LONG = ['length', 'roll']
const USUAL = ['Lighting', 'Outlets', 'Switches', 'Wire / cable', 'Conduit', 'Fittings', 'Data', 'CCTV']
const EMPTY = { name: '', code: '', category: '', unit: 'piece', meters: '', price: '', currency: 'PHP' }

function check(form) {
  const wrong = {}
  if (!form.name.trim()) wrong.name = 'Enter the name.'
  if (!form.code.trim()) wrong.code = 'Enter the code.'
  else if (!/^[A-Za-z0-9._/-]+$/.test(form.code.trim())) wrong.code = 'Use letters, numbers, dots, slashes, underscores or hyphens, without spaces.'
  if (!form.category.trim()) wrong.category = 'Choose a category or type a new one.'
  if (LONG.includes(form.unit) && !(Number(form.meters) > 0 && Number(form.meters) <= 100000)) wrong.meters = 'Enter the meters in numbers, for example 150.'
  if (readPrice(form.price) === null) wrong.price = PRICE_ERROR
  return wrong
}

/** Adds a material with its first price. */
export function MaterialPanel({ categories, returnTo, onAdded, onClose }) {
  const [form, setForm] = useState(EMPTY), [tried, setTried] = useState(false)
  const listId = useId(), { busy, error, run } = useSend()
  const wrong = check(form), shown = tried ? wrong : {}
  const input = (key, props) => ({ value: form[key], autoComplete: 'off', onChange: event => setForm({ ...form, [key]: event.target.value }), ...props })
  async function save() {
    setTried(true)
    if (Object.keys(wrong).length) return
    await run(async () => onAdded(await createAdminCatalogItem({ code: form.code.trim(), name: form.name.trim(), category: form.category.trim(), unit: form.unit, unit_price: readPrice(form.price), currency: form.currency,
      ...LONG.includes(form.unit) && { meters_per_unit: Number(form.meters) } })))
  }
  return <SidePanel title="Add a material" className="w-[min(560px,100vw)]" submit="Add material" busy={busy} busyText="Adding…" error={error} dirty={JSON.stringify(form) !== JSON.stringify(EMPTY)} returnTo={returnTo} onSubmit={save} onClose={onClose}>
    <FormField label="Name" hint="Brand, product and size." error={shown.name}>{props => <Input maxLength={220} {...input('name', props)}/>}</FormField>
    <FormField label="Code" hint="The maker's item number, or your own." error={shown.code}>{props => <Input maxLength={64} {...input('code', props)}/>}</FormField>
    <FormField label="Category" hint="Choose one from the list, or type a new one." error={shown.category}>{props => <><Input maxLength={100} list={listId} {...input('category', props)}/><datalist id={listId}>{[...new Set([...categories, ...USUAL])].sort(compareLabels).map(name => <option key={name} value={name}/>)}</datalist></>}</FormField>
    <FormField label="Sold by">{props => <NativeSelect {...input('unit', props)}>{UNITS.map(unit => <option key={unit} value={unit}>{unit}</option>)}</NativeSelect>}</FormField>
    {LONG.includes(form.unit) && <FormField label={`Meters in one ${form.unit}`} hint="As the seller states it." error={shown.meters} className="animate-in duration-200 fade-in-0">{props => <Input inputMode="decimal" {...input('meters', props)}/>}</FormField>}
    <FormField label={`Price for one ${form.unit}`} error={shown.price}>{props => <Input inputMode="decimal" {...input('price', props)}/>}</FormField>
    <FormField label="Currency">{props => <NativeSelect {...input('currency', props)}>{CURRENCIES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</NativeSelect>}</FormField>
  </SidePanel>
}
