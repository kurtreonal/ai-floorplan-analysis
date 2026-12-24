import { useMemo, useRef, useState } from 'react'
import { adminAssemblies } from '../../api/materialPrices.js'
import { Button } from '../../components/ui/button.jsx'
import { Checkbox } from '../../components/ui/checkbox.jsx'
import { Combobox } from '../../components/ui/combobox.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Input } from '../../components/ui/input.jsx'
import { PanelPart, SidePanel } from '../../components/ui/side-panel.jsx'
import { Textarea } from '../../components/ui/textarea.jsx'
import { useSend } from '../../lib/useSend.js'
import { assemblyBody, assemblyErrors, assemblyForm, DEVICE_TYPES, typeName } from './assemblies.js'
import { price } from './catalogWords.js'

const TYPES = DEVICE_TYPES.map(([id, label]) => ({ id, label }))
const Tick = ({ checked, onChange, hint, children }) => <label className="flex min-h-11 w-fit cursor-pointer items-start gap-3 py-1"><Checkbox checked={checked} onChange={event => onChange(event.target.checked)}/><span>{children}{hint && <span className="block text-[15px] text-muted-foreground">{hint}</span>}</span></label>

/** Changes an assembly, or adds one. `gap` is a device of the symbol list that has none yet. `materials` are the parts to
 *  choose from, and `examples` the names that the server understands. */
export function AssemblyPanel({ assembly, gap, materials, examples, returnTo, onSaved, onClose }) {
  const start = useMemo(() => assemblyForm(assembly, gap), [assembly, gap])
  const [form, setForm] = useState(start), [tried, setTried] = useState(false), [refused, setRefused] = useState('')
  const lastKey = useRef(start.components.length), nameField = useRef(null)
  const { busy, error, run } = useSend()
  const example = type => examples[type] || typeName(type)
  const wrong = assemblyErrors(form), shown = tried ? wrong : {}
  const put = change => { setRefused(''); setForm(current => ({ ...current, ...change })) }
  const input = (key, props) => ({ value: form[key], autoComplete: 'off', onChange: event => put({ [key]: event.target.value }), ...props })
  const part = (key, change) => put({ components: form.components.map(one => one.key === key ? { ...one, ...change } : one) })
  // A name nobody typed follows the kind of device.
  const setType = type => put({ device_type: type, ...!form.name.trim() || form.name === example(form.device_type) ? { name: example(type) } : {} })

  async function save() {
    setTried(true)
    if (Object.keys(wrong).length) return
    await run(async () => {
      let record
      try { record = await adminAssemblies(assemblyBody(form), assembly?.material_id) } catch (failure) {
        if (failure.message.startsWith('Assembly name:')) {
          setRefused(failure.message.replace('Assembly name: s', 'S')); setTimeout(() => nameField.current?.focus())
          throw new Error('Change the name to save.', { cause: failure })
        }
        const newest = failure.status === 409 && assembly && (await adminAssemblies()).assemblies.find(one => one.material_id === assembly.material_id)
        if (!newest || newest.expected_revision === form.expected_revision) throw failure
        setForm(current => ({ ...current, expected_revision: newest.expected_revision }))
        throw new Error('Someone else changed this assembly. Your entries are still here. Check them, then save again.', { cause: failure })
      }
      await onSaved(record, form.name.trim())
    })
  }

  return <SidePanel title={assembly ? assembly.name : 'Add an assembly'} description={assembly ? `${assembly.code}, ${typeName(assembly.device_type)}` : 'One complete device, made of parts from your price list.'} submit="Save assembly" busy={busy} dirty={JSON.stringify(form) !== JSON.stringify(start)} returnTo={returnTo} onSubmit={save} onClose={onClose}
    error={tried && Object.keys(wrong).length ? 'Correct the marked fields to save.' : error}>
    {!assembly && <PanelPart title="Device">
      <FormField label="Kind of device" error={shown.device_type}>{props => <Combobox options={TYPES} value={form.device_type} onChange={setType} placeholder="Search outlet, switch, light…" {...props}/>}</FormField>
      <FormField label="Name" hint={form.device_type ? `The name must say what it is, for example ${example(form.device_type)}.` : 'The name must say what kind of device it is.'} error={shown.name || refused}>{props => <Input ref={nameField} maxLength={255} {...input('name', props)}/>}</FormField>
      {form.device_type && form.name !== example(form.device_type) && <Button variant="ghost" className="-mt-2 self-start px-1.5 underline underline-offset-3" onClick={() => put({ name: example(form.device_type) })}>Use “{example(form.device_type)}”</Button>}
      <FormField label="Code" className="max-w-80" error={shown.code}>{props => <Input maxLength={64} {...input('code', props)}/>}</FormField>
    </PanelPart>}
    <PanelPart title="Parts" intro="Only parts that are sold by the piece and have a price can be added.">
      <ul className="m-0 flex list-none flex-col gap-4 p-0">{form.components.map((one, index) => <li key={one.key} className="grid grid-cols-[minmax(0,1fr)_96px_44px] items-start gap-x-2.5 gap-y-2 phone:grid-cols-[minmax(0,1fr)_44px]">
        <FormField label={`Part ${index + 1}`} className="phone:col-span-2" error={shown[`material-${one.key}`]}>{props => <Combobox options={materials} value={one.material} onChange={material => part(one.key, { material })} placeholder="Search name or code" {...props}/>}</FormField>
        <FormField label="Quantity" error={shown[`quantity-${one.key}`]}>{props => <Input inputMode="decimal" autoComplete="off" value={one.quantity} onChange={event => part(one.key, { quantity: event.target.value })} {...props} aria-label={`Quantity of part ${index + 1}`}/>}</FormField>
        <Button variant="ghost" size="icon" className="mt-7" aria-label={`Remove part ${index + 1}`} disabled={form.components.length === 1} onClick={() => put({ components: form.components.filter(other => other.key !== one.key) })}><Icon name="close"/></Button>
      </li>)}</ul>
      <Button variant="outline" className="self-start" disabled={form.components.length >= 32} onClick={() => put({ components: [...form.components, { key: lastKey.current++, material: '', quantity: '1' }] })}><Icon name="plus"/>Add a part</Button>
      {assembly && <p className="m-0 flex items-baseline justify-between gap-4 border-y border-border py-3"><span>Price for one<span className="block text-[15px] text-muted-foreground">As last saved. VED adds up the parts again when you save.</span></span><strong className="font-semibold">{assembly.unit_price === null ? 'Part has no price' : price(assembly.unit_price, assembly.currency)}</strong></p>}
      <Tick checked={form.is_default} onChange={is_default => put({ is_default })} hint="Estimates use it unless the designer picks another one.">Use as the standard for this device</Tick>
    </PanelPart>
    <PanelPart title="About this assembly">
      <FormField label="Brand" className="max-w-80" error={shown.brand}>{props => <Input maxLength={80} {...input('brand', props)}/>}</FormField>
      <FormField label="What the price includes" error={shown.scope}>{props => <Textarea rows={2} maxLength={500} {...input('scope', props)}/>}</FormField>
      <FormField label="Specifications" optional hint="For example the rating, the cable category or the camera type.">{props => <Input maxLength={500} {...input('specifications', props)}/>}</FormField>
      <FormField label="Links to the maker or seller" optional hint="One link on each line.">{props => <Textarea rows={3} {...input('links', props)}/>}</FormField>
      <div>
        <Tick checked={form.scope_complete} onChange={scope_complete => put({ scope_complete })}>Every part the device needs is in the list</Tick>
        <Tick checked={form.assumed} onChange={assumed => put({ assumed })} hint="Costs that use it are marked as estimated.">This is a planning guess</Tick>
      </div>
    </PanelPart>
  </SidePanel>
}
