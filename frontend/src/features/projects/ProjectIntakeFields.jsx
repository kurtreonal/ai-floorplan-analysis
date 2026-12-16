import { useState } from 'react'
import { BLUEPRINT_AVAILABILITY, SERVICE_CATEGORIES, SERVICE_SCOPES, localToday } from './projectIntake.js'

export function ProjectIntakeFields({ values, onChange, disabled = false, hideClient = false, adminInstructions = false }) {
  // Past start dates are blocked; an older date already saved on the project can stay.
  const [savedDate] = useState(values.preferredStartDate)
  const today = localToday()
  const minDate = savedDate && savedDate < today ? savedDate : today
  return <>
    <label><span>Project name</span><input name="name" value={values.name} onChange={onChange} required maxLength={255} autoComplete="off" disabled={disabled} /></label>
    {!hideClient && <label><span>Client name <small>Optional</small></span><input name="clientName" value={values.clientName} onChange={onChange} maxLength={255} autoComplete="organization" disabled={disabled} /></label>}
    <label><span>Phone number</span><input name="contactNumber" type="tel" required minLength={7} pattern="[+0-9() .\-]+" value={values.contactNumber} onChange={onChange} maxLength={64} autoComplete="tel" disabled={disabled} /></label>
    <label><span>Location</span><input name="location" value={values.location} required onChange={onChange} maxLength={500} autoComplete="street-address" disabled={disabled} /></label>
    <label><span>Allocated budget (PHP)</span><input name="allocatedBudget" type="number" required min="0" max="999999999999.99" step="0.01" value={values.allocatedBudget} onChange={onChange} disabled={disabled}/><small>Admin can change this after the project is submitted.</small></label>
    <fieldset className="project-services" disabled={disabled}><legend>Service category</legend><p>Choose one.</p><div>{SERVICE_CATEGORIES.map(([value,label])=><label key={value}><input type="radio" name="serviceCategory" value={value} required checked={values.serviceCategory===value} onChange={onChange}/>{label}</label>)}</div></fieldset>
    <fieldset className="project-services" disabled={disabled}><legend>Service scope</legend><p>Choose at least one.</p><div>{SERVICE_SCOPES.map(([value,label],index)=><label key={value}><input type="checkbox" checked={(values.serviceScopes || []).includes(value)} required={index===0 && !(values.serviceScopes || []).length} onChange={event=>onChange({target:{name:'serviceScopes',value:event.target.checked?[...(values.serviceScopes || []),value]:(values.serviceScopes || []).filter(x=>x!==value)}})}/>{label}</label>)}</div></fieldset>
    <label><span>Preferred start date</span><input name="preferredStartDate" type="date" min={minDate} max="9999-12-31" value={values.preferredStartDate} onChange={onChange} disabled={disabled} /></label>
    <label><span>Floor-plan availability</span><select name="blueprintAvailability" required value={values.blueprintAvailability} onChange={onChange} disabled={disabled}>
      <option value="">Choose availability</option>{BLUEPRINT_AVAILABILITY.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    {adminInstructions && <label className="project-form-wide"><span>Instructions for the assigned Designer <small>Optional</small></span><textarea name="designerInstructions" rows={4} maxLength={2000} value={values.designerInstructions || ''} onChange={onChange} disabled={disabled} placeholder="Describe what the Designer should create, client requirements and measurements to confirm."/><small>The Designer can read these instructions in the project and drawing workspace. Admin can update them later.</small></label>}
  </>
}
