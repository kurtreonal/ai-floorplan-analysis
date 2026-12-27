import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { discardWorkingCopy, saveWorkingCopy } from '../../../api/demoInterpretation.js'

const PAUSE = 800, RETRY = 5000
const LISTS = ['walls', 'rooms', 'symbols', 'wirings', 'openings']

/** A working copy the editor can open. Anything else is left alone, so a damaged copy never blocks a plan. */
export const usableCopy = copy => Boolean(copy?.version > 0 && LISTS.every(list => Array.isArray(copy.draft?.[list])))

/** Keeps the changes nobody saved yet on the server, a moment after each one, so a reload or a closed window loses nothing.
 *  It makes no version of the plan: only Save does. `kept.status` is idle, saving, kept, failed or elsewhere. */
export function useAutoSave({ floorPlanId, processingJobId, runId, base, draft, unsaved, enabled }) {
  const [kept, setKept] = useState({ status: 'idle', at: null })
  // `sent` is the draft the server has. Requests go one after the other, so an older one never lands last.
  const box = useRef({ version: 0, sent: null, timer: null, queue: Promise.resolve(), held: false, stopped: false, gone: false })
  const now = useRef({})
  useEffect(() => { now.current = { floorPlanId, processingJobId, runId, base, draft, unsaved, enabled } })

  const [actions] = useState(() => {
    async function send() {
      const state = box.current, { floorPlanId, processingJobId, runId, base, draft, unsaved, enabled } = now.current
      if (!enabled || !draft || state.held || state.stopped || draft === state.sent) return
      try {
        if (unsaved) {
          setKept(current => ({ ...current, status: 'saving' }))
          const { version } = await saveWorkingCopy(floorPlanId, { candidate_run_id: runId, base_revision_number: base, expected_version: state.version, draft })
          state.version = version
          setKept({ status: 'kept', at: new Date() })
        } else {
          if (state.version) await discardWorkingCopy(floorPlanId, { processingJobId, version: state.version })
          state.version = 0
          setKept({ status: 'idle', at: null })
        }
        state.sent = draft
      } catch (error) {
        state.stopped = error?.status === 409
        setKept({ status: state.stopped ? 'elsewhere' : 'failed', at: null })
        if (!state.stopped && !state.gone) actions.later(RETRY)
      }
    }
    const actions = {
      /** The draft that is on screen when the plan opens, and the copy it came from, if any. */
      begin(draft, version = 0) {
        clearTimeout(box.current.timer)
        Object.assign(box.current, { version, sent: draft, held: false, stopped: false })
        setKept({ status: version ? 'kept' : 'idle', at: null })
      },
      later(wait = PAUSE) { clearTimeout(box.current.timer); box.current.timer = setTimeout(actions.flush, wait) },
      flush() { clearTimeout(box.current.timer); box.current.queue = box.current.queue.then(send); return box.current.queue },
      /** Saving the plan removes the copy, so nothing may be on its way at that moment. */
      async hold() { clearTimeout(box.current.timer); box.current.held = true; await box.current.queue },
      release() { box.current.held = false; actions.later() },
    }
    return actions
  })

  useEffect(() => { if (enabled && draft && draft !== box.current.sent) actions.later() }, [draft, unsaved, enabled, actions])

  const waiting = useEffectEvent(() => enabled && unsaved && draft !== box.current.sent)
  useEffect(() => {
    const state = box.current
    state.gone = false
    // The browser asks before it leaves only in the moment before a change is kept, or when the server cannot be reached.
    const leaving = event => { if (waiting()) { actions.flush(); event.preventDefault() } }
    const hidden = () => { if (document.visibilityState === 'hidden' && waiting()) actions.flush() }
    window.addEventListener('beforeunload', leaving)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('beforeunload', leaving)
      document.removeEventListener('visibilitychange', hidden)
      state.gone = true
      actions.flush()
    }
  }, [actions])
  return { kept, ...actions }
}
