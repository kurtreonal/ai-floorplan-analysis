import { useState } from 'react'
import { saveAdminMaterialPrice } from '../../api/materialPrices.js'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { SidePanel } from '../../components/ui/side-panel.jsx'
import { useSend } from '../../lib/useSend.js'
import { CURRENCIES, price, PRICE_ERROR, readPrice } from './catalogWords.js'

/** The price of one material. `onNewer` loads the newest prices when someone else changed this one. */
export function PricePanel({ material, returnTo, onSaved, onNewer, onClose }) {
  const [start] = useState({ typed: material.unit_price === null ? '' : String(Number(material.unit_price)), currency: material.currency || 'PHP' })
  const [form, setForm] = useState(start), [tried, setTried] = useState(false)
  const { busy, error, run } = useSend()
  const amount = readPrice(form.typed)
  async function save() {
    setTried(true)
    if (amount === null) return
    await run(async () => {
      try { await saveAdminMaterialPrice(material, { unit_price: amount, currency: form.currency }) } catch (failure) {
        if (failure.status !== 409) throw failure
        await onNewer()
        throw new Error('Someone else changed this price. The new one is shown above. Save again to replace it.', { cause: failure })
      }
      await onSaved(material)
    })
  }
  return <SidePanel title={material.name} description={material.code} className="w-[min(520px,100vw)]" submit="Save price" busy={busy} error={error} dirty={form.typed !== start.typed || form.currency !== start.currency} returnTo={returnTo} onSubmit={save} onClose={onClose}>
    <p className="m-0">{material.unit_price === null ? 'No price yet.' : <>Now <strong className="font-semibold">{price(material.unit_price, material.currency)}</strong> for one {material.unit}.</>}</p>
    <FormField label={`Price for one ${material.unit}`} hint="Estimates you already saved keep their old price." error={tried && amount === null ? PRICE_ERROR : ''}>{props => <Input inputMode="decimal" autoComplete="off" value={form.typed} onChange={event => setForm({ ...form, typed: event.target.value })} {...props}/>}</FormField>
    <FormField label="Currency">{props => <NativeSelect value={form.currency} onChange={event => setForm({ ...form, currency: event.target.value })} {...props}>{CURRENCIES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</NativeSelect>}</FormField>
  </SidePanel>
}
