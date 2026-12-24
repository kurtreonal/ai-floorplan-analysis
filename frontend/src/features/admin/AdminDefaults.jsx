import { useEffect, useState } from 'react'
import { applicationDefaults } from '../../api/applicationDefaults.js'
import { adminMaterialCatalog } from '../../api/materialPrices.js'
import { Button } from '../../components/ui/button.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { SearchableSelect } from './SearchableSelect.jsx'
import { materialOptions } from './materialOptions.js'

// Admin-only bid rates (T1.4). Labor = rate x floor area; extra charges = % of materials;
// markup applies to materials + labor. The backend stores and computes; nothing is hard-coded.
const BID_RATES = [
  ['labor_rate_per_square_meter', 'Labor rate (PHP per m² of floor area)', '0.01', 'Admin enters the floor area when finalizing a bid.'],
  ['extra_charge_percent', 'Extra charges (% of materials)', '0.01', 'Added to the material estimate on the final bid.'],
  ['markup_percent', 'Markup (% of materials + labor)', '0.01', 'Applied after extra charges and labor.'],
]

export function AdminDefaults() {
  const [record,setRecord] = useState(null), [materials,setMaterials] = useState([])
  const [error,setError] = useState(''), [message,setMessage] = useState(''), [busy,setBusy] = useState(false)
  useEffect(() => {
    const request = new AbortController()
    Promise.all([applicationDefaults(null,request.signal),adminMaterialCatalog({signal:request.signal})])
      .then(([settings,catalog]) => { setRecord(settings); setMaterials(catalog) })
      .catch(failure => { if (!request.signal.aborted) setError(failure.message) })
    return () => request.abort()
  }, [])
  async function save(event) {
    event.preventDefault(); if (!record?.writable || busy) return
    const data = new FormData(event.currentTarget); setBusy(true); setError(''); setMessage('')
    try {
      setRecord(await applicationDefaults({ expected_revision:record.revision, paper_size:data.get('paper_size'),
        scale_denominator:Number(data.get('scale_denominator')), ceiling_height_meters:Number(data.get('ceiling_height_meters')),
        outlet_center_height_meters:Number(data.get('outlet_center_height_meters')), switch_center_height_meters:Number(data.get('switch_center_height_meters')),
        planning_conductor_count:Number(data.get('planning_conductor_count')), display_units:data.get('display_units'),
        ...Object.fromEntries(['lighting','power','data'].map(key=>[key+'_wire_material_id',data.get(key+'_wire_material_id') ? Number(data.get(key+'_wire_material_id')) : null])),
        ...Object.fromEntries(['editor_snapping','show_blueprint','show_walls','show_symbols','show_wiring','require_site_visit_before_publication'].map(key=>[key,data.has(key)])),
        // Bid rates: an empty field means "not set" (no assumed rate).
        ...Object.fromEntries(BID_RATES.map(([key])=>[key,data.get(key)?.trim() || null])) }))
      setMessage('New-plan defaults saved. Existing plan settings are preserved.')
    } catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }
  return <section aria-labelledby="admin-defaults-title"><h2 id="admin-defaults-title">New-plan defaults</h2>
    <p>Set the starting values for future floor plans. A Designer can still edit individual plans. Saved measurements and overrides keep priority.</p>
    {!record && !error && <Loading label="Loading shared defaults…" rows={5}/>}
    {record && <form key={record.revision} className="admin-config-form" onSubmit={save}>
      <fieldset disabled={busy || !record.writable} className="admin-config-group"><legend>1. Height and wiring assumptions</legend><p>Used when the drawing or saved plan does not provide a value. These remain planning assumptions.</p>
        <div className="admin-config-grid">
          <label>Ceiling / wall height (mtrs)<input name="ceiling_height_meters" type="number" min="0.01" max="100" step="0.01" required defaultValue={record.settings.ceiling_height_meters}/><small>Starting height for automatic walls and ceiling routes.</small></label>
          <label>Individual wires in a power / lighting route<input name="planning_conductor_count" type="number" min="1" max="1000" step="1" required defaultValue={record.settings.planning_conductor_count ?? 3}/><small>Used only when no saved wire count exists. Do not enter a data cable's internal cores.</small></label>
          <label>Outlet center above floor (mtrs)<input name="outlet_center_height_meters" type="number" min="0" max="100" step="any" required defaultValue={record.settings.outlet_center_height_meters}/><small>Measure to the center of the outlet from the finished floor.</small></label>
          <label>Switch center above floor (mtrs)<input name="switch_center_height_meters" type="number" min="0" max="100" step="any" required defaultValue={record.settings.switch_center_height_meters}/><small>Measure to the center of the switch from the finished floor.</small></label>
        </div>
      </fieldset>
      <fieldset disabled={busy || !record.writable} className="admin-config-group"><legend>2. Default wire / cable products</legend><p>Search by product, brand or item code. Select one starting product for each layout type.</p><div className="admin-config-grid">
        {[['lighting','Lighting'],['power','Power'],['data','Data']].map(([key,label]) => <SearchableSelect key={key} label={label+' wire / cable'} name={key+'_wire_material_id'} defaultValue={record.settings[key+'_wire_material_id'] || ''} placeholder="No default product" options={materialOptions(materials.filter(item=>item.is_active && ['meter','length','roll'].includes(item.unit) && /wire|cable/i.test(item.name) && !/patchcord|patch cord|connector|lug|tray/i.test(item.name) && (/cat[5678]|utp|fiber|fibre|coax|communications?|telephone|signal/i.test(item.name)===(key==='data'))))}/>) }
      </div></fieldset>
      <fieldset disabled={busy || !record.writable} className="admin-config-group"><legend>3. Drawing and print display</legend><p>Starting presentation choices. Confirm each plan's actual measurements in its workspace.</p><div className="admin-config-grid">
        <label>Paper size<select name="paper_size" defaultValue={record.settings.paper_size}>{['A1','A2','A3','A4','A5'].map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Display / print scale — 1:N<input name="scale_denominator" type="number" min="1" max="100000" step="any" required defaultValue={record.settings.scale_denominator}/><small>Enter N. For a 1:100 display, enter 100.</small></label>
        <label>Display units<select name="display_units" defaultValue={record.settings.display_units}><option value="metric">Metric (mtrs)</option><option value="imperial">Imperial (ft)</option></select></label>
      </div></fieldset>
      <fieldset disabled={busy || !record.writable} className="admin-config-group"><legend>4. Bid rates</legend><p>Used when an Admin finalizes a won bid. Leave a field empty until VED confirms the rate. Only Admins see these.</p><div className="admin-config-grid">
        {BID_RATES.map(([key,label,step,help]) => <label key={key}>{label}<input name={key} type="number" min="0" max={key==='extra_charge_percent' ? 100 : key==='markup_percent' ? 1000 : undefined} step={step} defaultValue={record.settings[key] ?? ''} placeholder="Not set"/><small>{help}</small></label>)}
      </div></fieldset>
      <fieldset disabled={busy || !record.writable} className="admin-config-group"><legend>5. Initial workspace view</legend><p>Personal preferences take priority when a user opens the editor.</p><div className="admin-config-checks">
        {[['editor_snapping','Drawing magnets','Snap nearby drawing points and devices.'],['show_blueprint','Show the original blueprint','Keep the reference drawing visible.'],['show_walls','Show walls','Display the architecture layer.'],['show_symbols','Show devices','Display placed and detected device symbols.'],['show_wiring','Show wiring','Display electrical paths.']].map(([key,label,help])=><label key={key}><input name={key} type="checkbox" defaultChecked={record.settings[key]}/><span><strong>{label}</strong><small>{help}</small></span></label>)}
      </div></fieldset>
      <fieldset disabled={busy || !record.writable} className="admin-config-group"><legend>6. Client publication</legend><p>Applies to every project when an Admin approves a proposal or publishes the approved BOM.</p><div className="admin-config-checks">
        <label><input name="require_site_visit_before_publication" type="checkbox" defaultChecked={Boolean(record.settings.require_site_visit_before_publication)}/><span><strong>Require a completed site visit before publishing</strong><small>Approval and BOM publication wait until the project has a site visit marked completed.</small></span></label>
      </div></fieldset>
      <footer className="admin-config-footer"><Button type="submit" disabled={busy || !record.writable}>{busy ? 'Saving…' : 'Save new-plan defaults'}</Button>{message && <p role="status">{message}</p>}</footer>
    </form>}
    {record && !record.writable && <p role="note">Shared-default storage needs Admin setup before these values can be saved.</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}
