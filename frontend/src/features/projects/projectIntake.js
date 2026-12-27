// T1.2: one category (single choice) and at least one scope. Older projects' multi-select
// services are mapped by the backend into service_category / service_scopes.
export const SERVICE_CATEGORIES = [['new_construction', 'New construction'], ['renovation', 'Renovation'], ['maintenance_repair', 'Maintenance / repair']]
export const SERVICE_SCOPES = [['electrical', 'Electrical'], ['data', 'Data'], ['cctv', 'CCTV']]
export const BLUEPRINT_AVAILABILITY = [['available_now', 'Available now'], ['later', 'Will be provided later'], ['unavailable', 'Unavailable — create from scratch']]
export const LAYOUT_NAMES={lighting:'Lighting',power:'Power',data:'Data'}
export const LAYOUT_TYPES=[['lighting','Lighting layout'],['power','Power layout'],['data','Data layout']]

export function intakeValues(project = {}) {
  return { name: project.name || '', clientName: project.client_name || '', location: project.location || '',
    allocatedBudget:project.allocated_budget ?? '',contactNumber: project.contact_number || '',layoutType:project.layout_type || '',serviceCategory: project.service_category || '', serviceScopes: project.service_scopes || [],
    preferredStartDate: project.preferred_start_date || '',
    blueprintAvailability: project.blueprint_availability || '', designerInstructions: project.designer_instructions || '' }
}

export function intakePayload(values, includeEmpty = false, admin = false) {
  const result = { name: values.name.trim(), client_name: values.clientName.trim() || (includeEmpty ? null : ''), location: values.location.trim() || (includeEmpty ? null : '') }
  if(values.allocatedBudget!=='' && values.allocatedBudget!=null)result.allocated_budget=String(values.allocatedBudget)
  result.service_category=values.serviceCategory || null
  result.service_scopes=values.serviceScopes || []
  // Layout types belong to Designer-managed floor plans, not project intake.
  const optional = { contact_number: values.contactNumber.trim(),
    preferred_start_date: values.preferredStartDate, blueprint_availability: values.blueprintAvailability }
  for (const [key, value] of Object.entries(optional)) if (value || includeEmpty) result[key] = value || null
  if (admin) result.designer_instructions = values.designerInstructions?.trim() || null
  return result
}

export function layoutValues(value){return Array.isArray(value)?value:value?[value]:[]}

// Layouts a set of scopes allows (T1.3; CCTV uses the data layout). Used only before a
// project exists; afterwards the backend sends project.allowed_layout_types and enforces it.
const LAYOUTS_BY_SCOPE={electrical:['lighting','power'],data:['data'],cctv:['data']}
export function allowedLayoutsForScopes(scopes=[]){
  if(!scopes.length)return LAYOUT_TYPES.map(([id])=>id)
  const allowed=new Set(scopes.flatMap(scope=>LAYOUTS_BY_SCOPE[scope] || []))
  return LAYOUT_TYPES.map(([id])=>id).filter(id=>allowed.has(id))
}

// "₱85,000" is a fine answer for 85000.
export const plainAmount = value => String(value).replace(/[₱,\s]/g, '')
export const isAmount = value => /^\d{1,12}(\.\d{1,2})?$/.test(plainAmount(value))
export const isPhone = value => /^[+0-9() .-]{7,64}$/.test(value.trim()) && value.replace(/\D/g, '').length >= 7

// Local calendar date as YYYY-MM-DD (toISOString would use UTC).
export function localToday(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

// Local wall-clock time as YYYY-MM-DDTHH:MM, the format datetime-local inputs use (T3.2).
export function localMinute(now = new Date()) {
  const pad = value => String(value).padStart(2, '0')
  return `${localToday(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`
}
