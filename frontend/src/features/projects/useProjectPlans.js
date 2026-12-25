import { useCallback, useEffect, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { FloorPlanApiError, listFloorPlans } from '../../api/floorPlans.js'
import { listProcessingJobs, ProcessingJobApiError } from '../../api/processingJobs.js'
import { listProjectFloors, ProjectFloorApiError } from '../../api/projectFloors.js'

function problem(error) {
  if ([ProjectFloorApiError, FloorPlanApiError, ProcessingJobApiError].some(kind => error instanceof kind)) {
    if (error.status === 401) { window.location.replace('#/signin?reason=session-expired'); return null }
    if (error.status === 403) return 'You are not authorized to view these floor plans.'
    if (error.status === 404) return 'This project or one of its plans is no longer available.'
  }
  return 'The floor plans are temporarily unavailable.'
}

/** The plans of a project, each with its readings, newest first, and what VED answered. */
export async function loadPlans(projectId, signal) {
  const plans = await listFloorPlans(projectId, { signal })
  return Promise.all(plans.map(async plan => {
    const [history, submission] = await Promise.all([listProcessingJobs(plan.id, { signal }),
      // Without it the plan still opens; only VED's answer is missing.
      workflowRequest(`/projects/${projectId}/floor-plans/${plan.id}/submission`, { signal }).catch(() => null)])
    return { ...plan, history, latest_job: history[0] || null, submission: submission?.status ? submission : null }
  }))
}

/** Every floor of a project, and every plan with its newest reading (`latest_job`) and what VED
 *  answered (`submission`). `reload` keeps what is on screen until the new answer is in. */
export function useProjectPlans(projectId) {
  const [floors, setFloors] = useState([]), [plans, setPlans] = useState([])
  const [state, setState] = useState('loading'), [error, setError] = useState(null)
  const request = useRef(null), added = useRef([])

  const reload = useCallback(async () => {
    request.current?.abort()
    const controller = request.current = new AbortController(), { signal } = controller
    try {
      const [foundFloors, details] = await Promise.all([listProjectFloors(projectId, { signal }), loadPlans(projectId, signal)])
      if (signal.aborted) return
      added.current = added.current.filter(plan => !details.some(found => found.id === plan.id))
      setFloors(foundFloors); setPlans([...details, ...added.current]); setError(null); setState('ready')
    } catch (failure) {
      if (!signal.aborted && failure.name !== 'AbortError') { setError(problem(failure)); setState('error') }
    }
  }, [projectId])
  useEffect(() => { reload(); return () => request.current?.abort() }, [reload])

  const retry = useCallback(() => { setState('loading'); setError(null); reload() }, [reload])
  // An uploaded plan shows at once, without waiting for the list.
  const addPlan = useCallback(({ initial_job: job, ...plan }) => {
    const shown = { ...plan, history: [], submission: null, latest_job: job ? { type: 'floor_plan_analysis', progress: 0, error_message: null, ...job } : null }
    added.current = [...added.current.filter(item => item.id !== plan.id), shown]
    setPlans(current => [...current.filter(item => item.id !== plan.id), shown]); reload()
  }, [reload])
  const removePlan = useCallback(planId => { added.current = added.current.filter(plan => plan.id !== planId); setPlans(current => current.filter(plan => plan.id !== planId)); reload() }, [reload])
  const addFloor = useCallback(floor => setFloors(current => [...current.filter(item => item.id !== floor.id), floor]), [])
  return { floors, plans, state, error, reload, retry, addPlan, removePlan, addFloor }
}
