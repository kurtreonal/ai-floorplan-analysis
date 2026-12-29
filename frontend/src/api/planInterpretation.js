import { API_BASE_URL } from './auth.js'


const GENERIC_ERROR = 'VED could not complete this plan request. Please try again.'


export class PlanInterpretationApiError extends Error {
  constructor(message = GENERIC_ERROR, status = 0, code = null) {
    super(message)
    this.name = 'PlanInterpretationApiError'
    this.status = status
    this.code = code
  }
}


async function request(path, { method = 'GET', body, signal } = {}) {
  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new PlanInterpretationApiError('Could not reach VED. Keep this page open and try again.')
  }
  if (!response.ok) {
    let error = null, validation = null
    try {
      const result = await response.json()
      error = result?.detail?.error ?? result?.error
      validation = Array.isArray(result?.detail) ? result.detail : null
    } catch {
      // Use the bounded public fallback.
    }
    const invalidWire = validation?.some(item => item.loc?.some?.(key => ['observed_wiring','generated_wiring'].includes(key)))
    const fallback = response.status === 422
      ? invalidWire ? 'A wiring point or connection is invalid. Check the edited path and reconnect its endpoints before saving.'
        : 'A draft setting is invalid. Check the edited item before saving.'
      : response.status === 401 ? 'Your session expired. Sign in again to continue.' : GENERIC_ERROR
    throw new PlanInterpretationApiError(
      typeof error?.message === 'string' ? error.message.slice(0,500) : fallback,
      response.status,
      typeof error?.code === 'string' ? error.code : null,
    )
  }
  if (response.status === 204) return null
  try {
    return await response.json()
  } catch {
    throw new PlanInterpretationApiError()
  }
}


export function fetchPlanInterpretation(floorPlanId, options = {}) {
  const { processingJobId, ...requestOptions } = options
  if (processingJobId !== undefined && (!Number.isInteger(processingJobId) || processingJobId <= 0)) {
    return Promise.reject(new PlanInterpretationApiError())
  }
  const query = processingJobId === undefined ? '' : `?processing_job_id=${processingJobId}`
  return request(`/api/floor-plans/${floorPlanId}/interpretation${query}`, requestOptions)
}


export function savePlanReview(floorPlanId, body, options = {}) {
  return request(`/api/floor-plans/${floorPlanId}/interpretation/reviews`, {
    ...options,
    method: 'POST',
    body,
  })
}


/** The devices VED's placement rules suggest for the plan on screen. Nothing is saved. */
export function suggestPlacement(floorPlanId, body, options = {}) {
  return request(`/api/floor-plans/${floorPlanId}/interpretation/placement-proposals`, { ...options, method: 'POST', body })
}


/** The suggested ways from the homerun marks on screen to their panels. Nothing is saved. */
export function fetchHomerunRoutes(floorPlanId, body, options = {}) {
  return request(`/api/floor-plans/${floorPlanId}/interpretation/homerun-routes`, { ...options, method: 'POST', body })
}


/** The plans of the project's other floors, with the panels a homerun can go to. */
export function fetchOtherFloors(floorPlanId, options = {}) {
  return request(`/api/floor-plans/${floorPlanId}/interpretation/other-floors`, options)
}
/** How much higher the floor of this plan is than the floor of the other one. */
export function saveFloorHeight(floorPlanId, { otherFloorPlanId, differenceMeters }) {
  return request(`/api/floor-plans/${floorPlanId}/interpretation/floor-height`, { method: 'PUT', body: { other_floor_plan_id: otherFloorPlanId, difference_meters: differenceMeters } })
}


/** What VED's placement rules say about a device in the room with this name. */
export function fetchPlacementHints(floorPlanId, body, options = {}) {
  return request(`/api/floor-plans/${floorPlanId}/interpretation/placement-hints`, { ...options, method: 'POST', body })
}


/** The changes this designer made and did not save yet, or nothing. */
export function fetchWorkingCopy(floorPlanId, { processingJobId, ...options }) {
  return request(`/api/floor-plans/${floorPlanId}/interpretation/working-copy?processing_job_id=${processingJobId}`, options)
}
export function saveWorkingCopy(floorPlanId, body) {
  return request(`/api/floor-plans/${floorPlanId}/interpretation/working-copy`, { method: 'PUT', body })
}
export function discardWorkingCopy(floorPlanId, { processingJobId, version }) {
  return request(`/api/floor-plans/${floorPlanId}/interpretation/working-copy?processing_job_id=${processingJobId}&version=${version}`, { method: 'DELETE' })
}


export function savePlanLayout(projectId, floorId, floorPlanId, body, options = {}) {
  return request(
    `/api/projects/${projectId}/floors/${floorId}/floor-plans/${floorPlanId}/interpretation/layout`,
    { ...options, method: 'POST', body },
  )
}
