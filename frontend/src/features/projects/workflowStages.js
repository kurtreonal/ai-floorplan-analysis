// Project workflow stages (T1.1). The backend owns the stages and their labels
// (workflow_stage / workflow_stage_label); this only groups them for summaries.
export const STAGE_GROUPS = [
  ['Intake', ['submitted', 'for_validation', 'returned_to_client', 'site_visit_scheduled', 'for_quotation']],
  ['Design', ['for_design', 'for_review']],
  ['Client approval', ['for_approval', 'client_approved', 'client_rejected']],
  ['Delivery', ['bid_finalized', 'in_progress', 'completed']],
]

export function stageGroup(stage) {
  return STAGE_GROUPS.find(([, stages]) => stages.includes(stage))?.[0] || 'Design'
}

export function stageLabel(project) {
  return project.workflow_stage_label || (project.intake_status === 'pending_admin' ? 'Submitted' : 'For design')
}
