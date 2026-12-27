// Devices the placement rules suggest (T6.2). They wait in `draft.proposals`, apart from the devices, so nothing counts
// one, draws a wire to it or shows it to someone else before the designer accepts it.
import { reviewGeometryPayload } from './devicePresentation.js'

/** The plan with these suggestions on it, as devices the designer placed. */
export function acceptProposals(draft, ids) {
  const wanted = new Set(ids), taken = (draft.proposals || []).filter(item => wanted.has(item.id))
  return taken.length ? { ...removeProposals(draft, ids), symbols: [...draft.symbols, ...taken.map(({ id, center, symbol_legend_id }) => ({ id, center, disposition: 'added', symbol_legend_id }))] } : draft
}

export function removeProposals(draft, ids) {
  const wanted = new Set(ids), proposals = (draft.proposals || []).filter(item => !wanted.has(item.id))
  return proposals.length === (draft.proposals || []).length ? draft : { ...draft, proposals }
}

/** The plan on screen, saved or not, as the server needs it to follow the rules. */
export const placementQuestion = (draft, runId, firstNumber) => ({
  candidate_run_id: runId, first_number: firstNumber, ...reviewGeometryPayload(draft),
  openings: (draft.openings || []).filter(item => item.disposition !== 'rejected').map(({ id, disposition, kind, points, swing }) => ({ id, disposition, kind, points, swing })),
})
