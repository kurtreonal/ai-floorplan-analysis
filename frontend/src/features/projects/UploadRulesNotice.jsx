import {LAYOUT_TYPES} from './projectIntake.js'

// T2.4b (panel item S16): what a Client can add, and the extra charge read from Admin
// settings. Only the extra-charge percentage reaches Clients; labor rate and markup stay
// Admin-only (user decision, 21 December 2026).
function extraChargeText(rules,failed){
  if(failed)return 'Extra charges could not be loaded right now. Admin confirms any charges when reviewing your request.'
  if(!rules)return 'Checking extra charges…'
  if(rules.extra_charge_percent==null)return 'No extra charge is set.'
  return `Extra charge: ${Number(rules.extra_charge_percent)}% of the material estimate is added to the bid.`
}

export function UploadRulesNotice({allowed,scopes=[],rules,failed}){
  const names=LAYOUT_TYPES.filter(([id])=>allowed.includes(id)).map(([,label])=>label)
  const all=['lighting','power','data'].every(id=>allowed.includes(id))
  return <section className="upload-rules-notice" aria-label="Floor-plan upload rules">
    <strong>What you can add</strong>
    <ul>
      <li>Floor-plan files in JPG, PNG or PDF. Each row is one floor.</li>
      <li>Layout types for this project: {names.join(', ')}.{scopes.includes('cctv')?' CCTV work uses the Data layout.':''}</li>
      {all && <li>"All layouts" sends separate lighting, power and data files for one floor. They are saved together or not at all.</li>}
      <li>Floor plans are optional for maintenance or repair work.</li>
      <li>{extraChargeText(rules,failed)}</li>
    </ul>
  </section>
}
