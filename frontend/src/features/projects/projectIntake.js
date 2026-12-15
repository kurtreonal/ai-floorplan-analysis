export const SERVICE_TYPES = [
  ['new_construction', 'New construction'], ['renovation', 'Renovation'],
  ['electrical_installation', 'Electrical installation'], ['data_installation','Data installation'], ['cctv_installation','CCTV installation'], ['maintenance_repair', 'Maintenance / repair'], ['other', 'Other'],
]
export const BLUEPRINT_AVAILABILITY = [['available_now', 'Available now'], ['later', 'Will be provided later'], ['unavailable', 'Unavailable — create from scratch']]
export const LAYOUT_TYPES=[['lighting','Lighting layout'],['power','Power layout'],['data','Data layout']]

export function intakeValues(project = {}) {
  return { name: project.name || '', clientName: project.client_name || '', location: project.location || '',
    allocatedBudget:project.allocated_budget ?? '',contactNumber: project.contact_number || '',layoutType:project.layout_type || '',serviceType: project.service_type || '',serviceTypes:project.service_types || (project.service_type?[project.service_type]:[]),
    serviceTypeOther: project.service_type_other || '', preferredStartDate: project.preferred_start_date || '',
    blueprintAvailability: project.blueprint_availability || '', designerInstructions: project.designer_instructions || '' }
}

export function intakePayload(values, includeEmpty = false, admin = false) {
  const result = { name: values.name.trim(), client_name: values.clientName.trim() || (includeEmpty ? null : ''), location: values.location.trim() || (includeEmpty ? null : '') }
  const services=values.serviceTypes || (values.serviceType?[values.serviceType]:[])
  if(values.allocatedBudget!=='' && values.allocatedBudget!=null)result.allocated_budget=String(values.allocatedBudget)
  result.service_types=services
  // Layout types belong to Designer-managed floor plans, not project intake.
  const optional = { contact_number: values.contactNumber.trim(), service_type: services[0] || null,
    service_type_other: services.includes('other') ? values.serviceTypeOther.trim() : '',
    preferred_start_date: values.preferredStartDate, blueprint_availability: values.blueprintAvailability }
  for (const [key, value] of Object.entries(optional)) if (value || includeEmpty) result[key] = value || null
  if (admin) result.designer_instructions = values.designerInstructions?.trim() || null
  return result
}

export function layoutValues(value){return Array.isArray(value)?value:value?[value]:[]}

// Local calendar date as YYYY-MM-DD (toISOString would use UTC).
export function localToday(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
