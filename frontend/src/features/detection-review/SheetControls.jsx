import { useId } from 'react'
import { Checkbox } from '../../components/ui/checkbox.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { count } from '../admin/catalogWords.js'
import { CardMore, Facts, Note, NumberField, Pair, SmallButton } from './editor/CardParts.jsx'

const PAPERS = { A0: [841, 1189], A1: [594, 841], A2: [420, 594], A3: [297, 420], A4: [210, 297], A5: [148, 210] }
const SIZES = ['A1', 'A2', 'A3', 'A4', 'A5'], fields = 'm-0 flex min-w-0 flex-col gap-3.5 border-0 p-0'

function Choice({ label, value, onChange, children, ...props }) {
  return <FormField id={useId()} label={label}>{field => <NativeSelect {...field} {...props} value={value} onChange={event => onChange(event.target.value)}>{children}</NativeSelect>}</FormField>
}
function Check({ children, ...props }) { return <label className="flex cursor-pointer items-start gap-2.5 text-[15px]"><Checkbox className="mt-0.5" {...props}/><span>{children}</span></label> }
/** Papers of the usual sizes. A0 shows only where it was chosen before. */
function PaperChoice({ label, first, value, onChange, ...props }) {
  return <Choice label={label} value={value} onChange={onChange} {...props}>{first}{SIZES.map(size => <option key={size}>{size}</option>)}{value === 'A0' && <option>A0</option>}<option value="CUSTOM">Another size</option></Choice>
}
function PaperSides({ values, prefix, onChange }) {
  const id = useId()
  return <Pair>{[['width', 'Width, mm'], ['height', 'Height, mm']].map(([side, label]) => <NumberField key={side} id={`${id}-${side}`} label={label} min={0.001} max={10000} value={values[`${prefix}_${side}_mm`]} onChange={value => onChange({ [`${prefix}_${side}_mm`]: value })}/>)}</Pair>
}
function Problem({ model }) {
  return <div role="alert" className="flex flex-col items-start gap-2 text-[15px] text-destructive">{model.error}<SmallButton onClick={model.reload}>Try again</SmallButton></div>
}

export function SheetControls({ model, context = {}, canSave, onImproveAccuracy, needsArea = false, draft, advancedOpen = false }) {
  const values = model?.values, metric = model?.record?.effective_measurement || context
  if (!values) return model?.error ? <Problem model={model}/> : <Loading label="Opening the scale settings…" plain/>
  const automatic=values.height_mode==='automatic' && values.service_height_above_floor_meters==null && values.fixture_center_height_meters==null && values.fixture_connection_height_meters==null
  const customItems=(draft?.symbols || []).filter(s=>s.disposition!=='rejected' && s.mounting_height_meters!=null).length
    +(draft?.wirings || []).filter(w=>w.disposition!=='rejected' && (w.elevation_meters!=null || w.height_above_floor_meters!=null)).length
  const ceiling = metric.ceiling_height_meters
  const warnings=(draft?.symbols || []).some(s=>s.disposition!=='rejected' && s.mounting_height_meters!=null && s.mounting_height_meters+(s.terminal_offset_meters ?? 0)>ceiling && ceiling>0)
    || (draft?.wirings || []).some(w=>w.disposition!=='rejected' && w.installation_method==='concealed_in_ceiling' && ceiling>0 &&
      (w.height_above_floor_meters!=null ? Math.abs(w.height_above_floor_meters-ceiling)>.01 : w.elevation_meters!=null && context.floor_elevation_meters!=null && Math.abs(w.elevation_meters-context.floor_elevation_meters-ceiling)>.01))
    || ceiling>0 && [values.fixture_center_height_meters,values.fixture_connection_height_meters].some(v=>v!=null && v>ceiling)
    || ceiling>0 && values.service_height_above_floor_meters!=null && Math.abs(values.service_height_above_floor_meters-ceiling)>.01
  const scale = needsArea ? 'Choose the plan to measure' : metric.scale_reason === 'not_to_scale_view' ? 'The drawing has no scale'
    : { known_reference: 'From a known distance', estimated: `A guess: ${metric.assumed_paper_size || values.source_paper_size} paper at 1:${metric.scale_denominator || values.scale_denominator}`, source_sheet: `From the PDF page, 1:${metric.scale_denominator}` }[metric.measurement_state] || 'Not set yet'
  return <div className="flex flex-col gap-3.5">
    <Facts items={[['Scale', scale], ['Ceiling', ceiling > 0 ? `${ceiling} m high` : 'Not set yet'], ['Settings', automatic ? 'VED’s usual ones' : 'Your own']]}/>
    {(metric.estimated || metric.height_basis === 'assumed') && <Note>{metric.estimated ? 'The scale is a guess.' : 'The heights are VED’s usual ones, not measured.'} Lengths and prices from them are estimates.</Note>}
    {warnings && <p role="alert" className="m-0 rounded-lg bg-warning-soft px-3 py-2 text-[15px]">Some heights do not fit the ceiling. Check them under “More settings” or on the device.</p>}
    <div className="flex flex-wrap gap-2">
      <SmallButton variant="secondary" disabled={!canSave || needsArea || model.status === 'saving'} onClick={onImproveAccuracy}>Measure a known distance</SmallButton>
      <SmallButton data-automatic-setup disabled={!canSave || model.status === 'saving'} onClick={model.onAutomatic}>{model.status === 'saving' ? 'Saving…' : 'Use the usual settings'}</SmallButton>
    </div>
    {customItems > 0 && <Note>The usual settings leave {count(customItems, 'height', 'heights')} that you set on devices and wires as they are.</Note>}
    {model.error && <Problem model={model}/>}
    {model.status === 'saved' && <Note role="status">Saved. Your drawing stays as it is.</Note>}
    <CardMore title={`More settings${model.dirty ? ', not saved yet' : ''}`} open={advancedOpen}><MoreSettings model={model} context={context} canSave={canSave}/></CardMore>
  </div>
}

function MoreSettings({ model, context, canSave }) {
  const id = useId(), v = model.values, method = v.measurement_method || 'auto', paper = ['full_sheet', 'estimated'].includes(method)
  const custom = v.source_paper_size === 'CUSTOM', busy = model.status === 'saving', update = model.update
  const metric = model.record?.effective_measurement || context, native = metric.source_width_mm > 0
  const valid=Number(v.scale_denominator)>=1 && Number(v.scale_denominator)<=100000
    && (!paper || !custom || [v.source_width_mm,v.source_height_mm].every(x=>Number(x)>0 && Number(x)<=10000))
    && (method!=='full_sheet' || v.full_sheet_confirmed) && (method!=='reference' || v.reference)
    && ['outlet_center_height_meters','switch_center_height_meters'].every(k=>v[k]!=null && Number(v[k])>=0 && Number(v[k])<=100)
    && ['service_height_above_floor_meters','fixture_center_height_meters','fixture_connection_height_meters'].every(k=>v[k]==null || Number(v[k])>=0 && Number(v[k])<=100)
    && (v.floor_to_ceiling_height_meters==null || Number(v.floor_to_ceiling_height_meters)>0 && Number(v.floor_to_ceiling_height_meters)<=100)
    && (v.height_mode!=='automatic' || Number(v.floor_to_ceiling_height_meters)>0)
  return <fieldset className={fields} disabled={busy || !canSave}>
    <legend className="sr-only">Scale and heights</legend>
    <Choice label="Where the scale comes from" value={method} onChange={value => update({ measurement_method: value })}>
      <option value="auto">{metric.scale_basis === 'paper_ruler_draft' ? 'The paper, as it is now' : metric.measurement_state === 'known_reference' ? 'The known distance, as it is now' : native ? 'The PDF page, by itself' : 'Not chosen yet'}</option>
      {native && <option value="source_sheet">The PDF page</option>}
      <option value="full_sheet">A scan of the whole paper</option>
      {v.reference && <option value="reference">A known distance on the plan</option>}
      <option value="estimated">A guess from the paper size</option>
      <option value="not_to_scale">The drawing has no scale</option>
    </Choice>
    {native && !paper && method !== 'reference' && <Note>The PDF page is {metric.source_width_mm.toFixed(0)} × {metric.source_height_mm.toFixed(0)} mm.</Note>}
    {!['reference', 'not_to_scale'].includes(method) && <>
      <FormField id={`${id}-scale`} label="Scale of the drawing" hint={metric.ratio_assumed && !v.drawing_scale_confirmed ? 'This is a guess. Look for the scale that is printed on the drawing.' : 'At 1 : 100, 1 cm on the paper is 1 m in the building.'}>{field => <span className="flex items-center gap-2"><span aria-hidden="true" className="shrink-0">1 :</span><Input {...field} type="number" inputMode="decimal" min="1" max="100000" step="any" value={v.scale_denominator}
        onChange={event => update({ scale_denominator: event.target.value === '' ? '' : Number(event.target.value), drawing_scale_confirmed: true })}/></span>}</FormField>
      {(metric.ratio_assumed || paper) && <Check checked={Boolean(v.drawing_scale_confirmed)} onChange={event => update({ drawing_scale_confirmed: event.target.checked })}>This scale is printed on the drawing</Check>}
    </>}
    {paper && <>
      <PaperChoice label="Size of the paper" value={v.source_paper_size || 'A1'} onChange={value => update({ source_paper_size: value })}/>
      <Choice label="The paper lies" value={v.source_orientation || ''} onChange={value => update({ source_orientation: value || null })}><option value="">Like the picture</option><option value="landscape">Wide</option><option value="portrait">Upright</option></Choice>
      {custom && <PaperSides values={v} prefix="source" onChange={update}/>}
      {method === 'full_sheet' ? <Check checked={Boolean(v.full_sheet_confirmed)} onChange={event => update({ full_sheet_confirmed: event.target.checked })}>This is a flat scan of the whole paper, up to its edges. It is not a photo taken from the side.</Check>
        : <FormField id={`${id}-fill`} label={`The picture fills ${v.image_size_percent ?? 100}% of the paper`}>{field => <input {...field} type="range" min="1" max="100" className="h-9 w-full cursor-pointer accent-secondary" value={v.image_size_percent ?? 100} onChange={event => update({ image_size_percent: Number(event.target.value) })}/>}</FormField>}
      <PaperPreview values={v} binding={model.record?.measurement_context}/>
    </>}
    {method === 'auto' && metric.measurement_state === 'needs_reference' && !metric.multiple_scale_views && <Note>Measure one printed distance on the plan, use a scan of the whole paper, or choose a guess.</Note>}
    {metric.scale_reason === 'sheet_edges_or_reference_required' && <p role="alert" className="m-0 text-[15px] text-destructive">The picture does not have the shape of that paper. Scan it up to the edges, or measure a known distance.</p>}
    {method === 'not_to_scale' && <Note>Without a scale the wires have no length, so they are not priced. Devices still are.</Note>}
    <h3 className="m-0 mt-1 text-base font-semibold">Heights above the floor, m</h3>
    <div className="grid grid-cols-2 items-end gap-3">
      {[['floor_to_ceiling_height_meters', 'Ceiling'], ['service_height_above_floor_meters', 'Wires on the ceiling', true], ['fixture_connection_height_meters', 'Wire at a light', true],
        ...(v.fixture_center_height_meters != null ? [['fixture_center_height_meters', 'Middle of a light', true]] : []), ['outlet_center_height_meters', 'Outlets'], ['switch_center_height_meters', 'Switches'],
      ].map(([key, label, follows]) => <NumberField key={key} id={`${id}-${key}`} data-height={key} label={label} max={100} step="0.01" placeholder={follows ? 'As the ceiling' : undefined} value={v[key]} onChange={value => update({ [key]: value })}/>)}
    </div>
    <Note>A height that you set on one device or wire goes first.</Note>
    <SmallButton variant="secondary" className="self-start" disabled={!valid || !model.dirty || busy} onClick={() => model.onSave()}>{busy ? 'Saving…' : 'Save these settings'}</SmallButton>
  </fieldset>
}

/** How the picture lies on the paper, to check the size that was chosen. */
function PaperPreview({values:v,binding}) {
  const dimensions=v.source_paper_size==='CUSTOM' ? [Number(v.source_width_mm),Number(v.source_height_mm)]:PAPERS[v.source_paper_size || 'A1']
  if(!dimensions?.every(x=>x>0))return null
  const iw=binding?.width_pixels || 4,ih=binding?.height_pixels || 3
  const landscape=(v.source_orientation || (iw>=ih ? 'landscape':'portrait'))==='landscape'
  const [short,long]=[...dimensions].sort((a,b)=>a-b),[pw,ph]=landscape ? [long,short]:[short,long]
  const fit=Math.min(pw/iw,ph/ih)*(v.measurement_method==='estimated' ? (v.image_size_percent ?? 100)/100:1)
  const w=iw*fit,h=ih*fit
  return <svg className="block max-h-40 w-full" viewBox={`0 0 ${pw} ${ph}`} role="img" aria-label="How the picture lies on the paper">
    <rect x="1" y="1" width={pw - 2} height={ph - 2} className="fill-background stroke-input" strokeWidth="3"/>
    <rect x={(pw - w) / 2} y={(ph - h) / 2} width={w} height={h} className="fill-accent stroke-primary" strokeWidth="3"/>
    <text x={pw / 2} y={ph / 2} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(pw, ph) * .09} className="fill-foreground">Your picture</text>
  </svg>
}

export function DisplayPaperControls({ model, canSave }) {
  const v = model?.values
  if (!v) return model?.error ? <Problem model={model}/> : <Loading label="Opening the paper settings…" plain/>
  const dirty = ['display_paper_size', 'display_orientation', 'display_width_mm', 'display_height_mm'].some(key => v[key] !== model.record?.settings[key])
  return <fieldset className={fields} disabled={!canSave || model.status === 'saving'}>
    <legend className="sr-only">Paper for printing</legend>
    <PaperChoice label="Paper" data-display-paper value={v.display_paper_size} first={<option value="ORIGINAL">Same as the original drawing</option>} onChange={value => model.update({ display_paper_size: value })}/>
    <Choice label="The paper lies" value={v.display_orientation || ''} onChange={value => model.update({ display_orientation: value || null })}><option value="">Like the original drawing</option><option value="landscape">Wide</option><option value="portrait">Upright</option></Choice>
    {v.display_paper_size === 'CUSTOM' && <PaperSides values={v} prefix="display" onChange={model.update}/>}
    <SmallButton variant="secondary" className="self-start" disabled={!dirty || v.display_paper_size === 'CUSTOM' && ![v.display_width_mm, v.display_height_mm].every(size => Number(size) > 0)} onClick={() => model.onSaveDisplay()}>{model.status === 'saving' ? 'Saving…' : 'Save'}</SmallButton>
    {model.error && <Problem model={model}/>}
  </fieldset>
}
