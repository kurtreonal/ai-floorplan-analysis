import { API_BASE_URL } from './auth.js'


export class ProjectApiError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'ProjectApiError'
    this.status = status
  }
}

async function requestProjectJson(path, options = {}) {
  let response
  const { headers, ...requestOptions } = options

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...requestOptions,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...headers,
      },
    })
  } catch (error) {
    if (error.name === 'AbortError') {
      throw error
    }
    throw new ProjectApiError('The project service could not be reached.')
  }

  if (!response.ok) {
    throw new ProjectApiError('The project request could not be completed.', response.status)
  }

  return response.status === 204 ? null : response.json()
}

export function listProjects({ signal } = {}) {
  return requestProjectJson('/api/projects', { signal })
}

export function createProject(projectData, { signal } = {}) {
  const payload = { name: projectData.name }
  payload.designer_instructions = projectData.designer_instructions || null
  if(projectData.allocated_budget!=null)payload.allocated_budget=projectData.allocated_budget
  for (const key of ['client_id', 'designer_id']) if (projectData[key]) payload[key] = Number(projectData[key])

  if (projectData.client_name) {
    payload.client_name = projectData.client_name
  }
  if (projectData.location) {
    payload.location = projectData.location
  }
  for (const key of ['contact_number', 'layout_type','service_type', 'service_types', 'service_type_other', 'preferred_start_date', 'blueprint_availability']) {
    if (projectData[key]) payload[key] = projectData[key]
  }

  return requestProjectJson('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  })
}

export function fetchProject(projectId, { signal } = {}) {
  return requestProjectJson(`/api/projects/${encodeURIComponent(projectId)}`, { signal })
}

export function deleteProject(projectId) {
  return requestProjectJson(`/api/projects/${encodeURIComponent(projectId)}`, { method: 'DELETE' })
}

export function updateProject(projectId, projectData, { signal } = {}) {
  const allowed = ['allocated_budget','name', 'client_name', 'location', 'contact_number', 'layout_type','service_type', 'service_types', 'service_type_other',
    'preferred_start_date', 'blueprint_availability', 'designer_instructions', 'expected_details_revision']
  const payload = Object.fromEntries(allowed.filter(key => Object.hasOwn(projectData, key)).map(key => [key, projectData[key]]))
  return requestProjectJson(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal,
  })
}
