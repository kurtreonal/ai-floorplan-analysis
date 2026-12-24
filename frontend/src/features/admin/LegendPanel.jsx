import { useState } from 'react'
import { saveAdminLegend, saveLegendReferenceImage, uploadLegendArtwork } from '../../api/adminLegends.js'
import { API_BASE_URL } from '../../api/auth.js'
import { legendDescription, legendDisplayName, legendSourceSuffix } from '../../api/legendChoices.js'
import { Combobox } from '../../components/ui/combobox.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { ChosenFile, FilePick } from '../../components/ui/file-pick.jsx'
import { ChoiceGroup, FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { SidePanel } from '../../components/ui/side-panel.jsx'
import { useSend } from '../../lib/useSend.js'

const sameName = (one, other) => { const key = name => legendDisplayName(name).normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase(); return key(one) === key(other) }
const pictureProblem = file => !/^image\/(png|jpeg|webp)$/.test(file.type) ? 'Choose a PNG, JPG or WebP picture.' : file.size > 2 * 1024 * 1024 ? 'The picture is larger than 2 MB.' : ''

/** The name and picture of a symbol. `legend` is empty for a new one; `classId` is then its number.
 *  One device can have copies from several drawings (`aliases`), and they share the picture. */
export function LegendPanel({ legend, classId, references, returnTo, onSaved, onClose }) {
  const [record, setRecord] = useState(legend) // The saved symbol, also when only its picture failed.
  const [form, setForm] = useState({ name: legend ? legendDescription(legend.name) : '', kind: 'keep', symbol: '', file: null }), [problem, setProblem] = useState(''), [tried, setTried] = useState(false)
  const { busy, error, run } = useSend()
  const put = change => setForm(current => ({ ...current, ...change }))
  const copies = record?.aliases?.length || 1, chosen = references.find(row => row.id === form.symbol)
  const wrong = { name: form.name.trim() ? '' : 'Enter the name of the device.', symbol: form.kind === 'pec' && !form.symbol ? 'Choose a symbol.' : '', file: problem || (form.kind === 'upload' && !form.file ? 'Choose a picture.' : '') }
  const shown = tried ? wrong : { file: problem }

  async function save() {
    setTried(true)
    if (Object.values(wrong).some(Boolean)) return
    await run(async () => {
      const suffix = record ? legendSourceSuffix(record.name) : ''
      const saved = await saveAdminLegend({ class_id: record?.class_id ?? classId, name: form.name.trim() + (suffix && ` ${suffix}`), is_active: record?.is_active ?? true }, record?.id)
      const aliases = (record?.aliases || [saved]).filter(row => row.id === saved.id || sameName(row.name, saved.name)), ids = aliases.map(row => row.id)
      setRecord({ ...saved, aliases })
      if (form.kind === 'pec') await saveLegendReferenceImage(saved.id, form.symbol, ids)
      if (form.kind === 'upload') await uploadLegendArtwork(saved.id, form.file, ids)
      await onSaved(saved)
    })
  }

  return <SidePanel title={legend ? 'Edit the symbol' : 'Add a symbol'} description={legend ? legend.displayName : undefined} className="w-[min(560px,100vw)]" submit="Save symbol" busy={busy} error={error} dirty={form.kind !== 'keep' || form.name !== (legend ? legendDescription(legend.name) : '')} returnTo={returnTo} onSubmit={save} onClose={onClose}>
    <FormField label="Name of the device" error={shown.name}>{props => <Input maxLength={255} autoComplete="off" value={form.name} onChange={event => put({ name: event.target.value })} {...props}/>}</FormField>
    <ChoiceGroup legend="Picture" hint={copies > 1 ? `${copies} drawings use this device. They all get this picture.` : undefined} value={form.kind} onChange={kind => { setProblem(''); put({ kind, symbol: '', file: null }) }}
      options={[['keep', legend ? 'Keep the picture it has' : 'Use the picture from the drawing'], ...references.length ? [['pec', 'Choose a standard PEC symbol']] : [], ['upload', 'Upload a picture']]}/>
    {form.kind === 'pec' && <div className="flex animate-in flex-col gap-4 duration-200 fade-in-0">
      <FormField label="PEC symbol" error={shown.symbol}>{props => <Combobox options={references.map(row => ({ id: row.id, label: row.label, description: row.reference }))} value={form.symbol} onChange={symbol => put({ symbol })} placeholder="Search the PEC symbols" {...props}/>}</FormField>
      {chosen && <span className="flex size-24 items-center justify-center rounded-lg border border-border bg-white p-2"><img alt={chosen.label} crossOrigin="use-credentials" src={`${API_BASE_URL}/api/symbol-legends/reference-images/${chosen.id}.png?display=transparent-v2`} className="max-h-full max-w-full"/></span>}
    </div>}
    {form.kind === 'upload' && <div className="flex animate-in flex-col gap-2 duration-200 fade-in-0"><div className="flex flex-wrap items-center gap-x-3.5 gap-y-2"><FilePick label="Picture of the symbol" file={form.file} accept="image/png,image/jpeg,image/webp" check={pictureProblem} invalid={Boolean(shown.file)} describedBy={shown.file ? 'legend-file-error' : undefined} disabled={busy} onPick={(file, why) => { setProblem(why); put({ file }) }}/><ChosenFile file={form.file} none="PNG, JPG or WebP, up to 2 MB"/></div><FieldError id="legend-file-error">{shown.file}</FieldError></div>}
    <p className="m-0 text-muted-foreground">A new picture changes how the symbol looks. It does not train the software again.</p>
  </SidePanel>
}
