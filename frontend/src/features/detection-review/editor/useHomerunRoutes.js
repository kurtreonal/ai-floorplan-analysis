import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import { fetchHomerunRoutes } from '../../../api/planInterpretation.js'
import { wiringSavePayload } from '../observedWiringDraft.js'
import { reviewGeometryPayload } from '../devicePresentation.js'
import { routeKey } from '../homerunRoutes.js'

const PAUSE = 250

/** Keeps the suggested ways from the homeruns to their panel in step with the plan on screen, without saving it.
 *  A new change stops the question about the one before, so an older answer never lands on a newer plan.
 *  `status` is ready, working or failed; `notes` are what the server says about single marks, null before its first answer. */
export function useHomerunRoutes({ enabled, floorPlanId, runId, draft, presentations, onAnswer }) {
  // `known` is the plan the routes on screen belong to, `failed` the one the server could not answer for.
  const [state, setState] = useState({ known: null, failed: null, notes: null })
  const key = useMemo(() => enabled && draft ? routeKey(draft, presentations) : null, [enabled, draft, presentations])
  const open = Boolean(key) && key !== state.known, failed = open && key === state.failed, asking = open && !failed
  const question = useEffectEvent(() => ({ candidate_run_id: runId, ...reviewGeometryPayload(draft), ...wiringSavePayload(draft.wirings) }))
  const take = useEffectEvent(answer => setState({ known: routeKey(onAnswer(answer), presentations), failed: null, notes: answer.notes }))
  useEffect(() => {
    if (!asking) return undefined
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const answer = await fetchHomerunRoutes(floorPlanId, question(), { signal: controller.signal })
        if (!controller.signal.aborted) take(answer)
      } catch {
        if (!controller.signal.aborted) setState(current => ({ ...current, failed: key }))
      }
    }, PAUSE)
    return () => { clearTimeout(timer); controller.abort() }
  }, [asking, key, floorPlanId])
  const [actions] = useState(() => ({
    /** The server worked out the routes of this plan itself, when it was opened or saved. */
    begin: known => setState({ known, failed: null, notes: null }),
    retry: () => setState(current => ({ ...current, failed: null })),
    /** Asks once more, also when the plan did not change. */
    again: () => setState(current => ({ ...current, known: null, failed: null })),
  }))
  return { status: asking ? 'working' : failed ? 'failed' : 'ready', notes: state.notes, ...actions }
}
