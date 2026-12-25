import { useCallback } from 'react'
import { workflowRequest } from '../../../api/clientWorkflow.js'
import { useLoaded } from '../../../lib/useLoaded.js'

/** Where VED's review of this plan stands, and sending a saved version to it. The status is null while it is not known. */
export function usePlanSubmission(projectId, floorPlanId) {
  const path = `/projects/${projectId}/floor-plans/${floorPlanId}/submission`
  const { data, reload } = useLoaded(useCallback(signal => workflowRequest(path, { signal }), [path]))
  const send = useCallback(async (saved, note = '') => {
    // The server refuses when the saved draft is no longer this version.
    await workflowRequest(path, { method: 'POST', body: { candidate_run_id: saved.candidate_run_id, revision_number: saved.review.revision_number, note: note.trim() || null } })
    await reload()
  }, [path, reload])
  return { submission: data, reload, send }
}
