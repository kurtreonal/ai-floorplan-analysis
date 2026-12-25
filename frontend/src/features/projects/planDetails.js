import { getDemoInterpretationHref } from '../../routes/projectRoutes.js'

export const planName = plan => plan.name || plan.display_name || plan.original_filename
export const isBlankPlan = plan => plan.latest_job?.type === 'manual_drawing'

/** The plan editor, once the software has read the plan. Null before that. */
export const planHref = (projectId, plan, job = plan.latest_job) => job?.status === 'completed' ? getDemoInterpretationHref(projectId, plan.project_floor_id, plan.id, job.job_id) : null

const FILE_TYPES = { 'application/pdf': 'PDF', 'image/jpeg': 'JPG picture', 'image/png': 'PNG picture' }
export const fileType = plan => FILE_TYPES[plan.mime_type] || plan.mime_type
export const fileSize = bytes => bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`

/** The status label of a plan: what the software is doing first, then where VED's review stands. */
export function planStatus(plan, reading) {
  const { state } = reading
  const software = {
    ready: ['Not read yet', 'warning'], starting: ['Starting', 'default'], queued: ['Waiting to be read', 'default'], processing: ['Finding devices', 'default'],
    failed: ['Could not be read', 'destructive'], cancelled: ['Stopped', 'default'], start_error: ['Not started', 'destructive'], monitor_error: ['Progress unknown', 'warning'], unavailable: ['Not available', 'destructive'],
  }[state]
  if (software) return software
  const { status, decided_by_name: by } = plan.submission || {}
  if (status === 'returned') return [`Returned${by ? ` by ${by}` : ''}`, 'destructive']
  if (status === 'approved') return ['Approved by VED', 'success']
  if (status === 'submitted') return ['Sent for review', 'default']
  return ['Not sent yet', 'warning']
}
