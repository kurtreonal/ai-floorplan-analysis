import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { cancelProcessingJob, fetchProcessingJob, ProcessingJobApiError, startFloorPlanProcessing } from '../../api/processingJobs.js'

export const PROCESSING_POLL_INTERVAL_MS = 2000
const ACTIVE = ['queued', 'processing']

const signInAgain = () => window.location.replace('#/signin?reason=session-expired')
const signedOut = error => error instanceof ProcessingJobApiError && error.status === 401

function statusProblem(error) {
  if (error instanceof ProcessingJobApiError) {
    if (error.status === 403) return 'You are not authorized to follow this plan.'
    if (error.status === 404) return 'This reading is no longer available.'
    if (error.status === 422) return 'The address of this reading is invalid.'
  }
  return 'The progress is temporarily unavailable.'
}
function startProblem(error) {
  if (error instanceof ProcessingJobApiError) {
    if (error.status === 403) return 'You are not authorized to start this.'
    if (error.status === 404) return 'This floor plan is no longer available.'
    if (error.status === 422) return error.message || 'Choose what the plan shows first.'
    if (error.status === 409) return 'The software is already reading this plan, but its progress could not be opened. Try again.'
  }
  return 'The software is temporarily unavailable. Try again.'
}

/** Whether the page's list knows more about a plan's reading than its row does: a later reading, or the end of this one. */
function isNews(listed, own) {
  if (!listed) return false
  if (!own || Number(listed.job_id) > Number(own.job_id)) return true
  return Number(listed.job_id) === Number(own.job_id) && ACTIVE.includes(own.status) && !ACTIVE.includes(listed.status)
}

/** Has the software read a plan (find its devices and walls), and follows it until it is done.
 *  `state` is the job's own status, or: ready, starting, start_error, monitor_error, unavailable.
 *  `onChanged` tells the page that a reading started or ended. The page then loads its list again and hands
 *  over what that says as `initialJob`; the row stays, so a button pressed meanwhile still counts. */
export function usePlanReading({ projectId, planId, initialJob = null, onChanged, onNeedsLayout }) {
  const [state, setState] = useState(initialJob?.status || 'ready')
  const [job, setJob] = useState(initialJob)
  const [message, setMessage] = useState(null)
  const [cancelling, setCancelling] = useState(false)
  const mounted = useRef(true), timer = useRef(null), generation = useRef(0), first = useRef(initialJob)
  const startRequest = useRef(null), statusRequest = useRef(null), cancelRequest = useRef(null), starting = useRef(false)

  function stopFollowing() {
    window.clearTimeout(timer.current); timer.current = null
    statusRequest.current?.abort(); statusRequest.current = null
  }
  function followLater(jobId, turn) {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { timer.current = null; follow(jobId, turn) }, PROCESSING_POLL_INTERVAL_MS)
  }
  // One question at a time. An answer to an older question is dropped.
  async function follow(jobId, turn) {
    const old = () => !mounted.current || turn !== generation.current
    if (old() || statusRequest.current) return
    const controller = statusRequest.current = new AbortController()
    try {
      const next = await fetchProcessingJob(jobId, { signal: controller.signal })
      if (old()) return
      setJob(next); setState(next.status); setMessage(null)
      if (ACTIVE.includes(next.status)) followLater(jobId, turn)
      else onChanged?.()
    } catch (error) {
      if (error.name === 'AbortError' || old()) return
      if (signedOut(error)) { generation.current += 1; signInAgain(); return }
      setMessage(statusProblem(error))
      setState(error instanceof ProcessingJobApiError && [403, 404, 422].includes(error.status) ? 'unavailable' : 'monitor_error')
    } finally { if (statusRequest.current === controller) statusRequest.current = null }
  }
  function adopt(jobId, notice = null) {
    stopFollowing(); generation.current += 1
    setJob({ job_id: jobId, type: 'floor_plan_analysis', status: 'queued', progress: 0, error_message: null })
    setState('queued'); setMessage(notice)
    followLater(jobId, generation.current); onChanged?.()
  }

  async function start(pageNumber) {
    if (starting.current) return
    starting.current = true; stopFollowing(); generation.current += 1
    setState('starting'); setMessage(null)
    const controller = startRequest.current = new AbortController(), { signal } = controller
    try {
      const layout = await workflowRequest(`/projects/${projectId}/floor-plans/${planId}/layout-type`, { signal })
      if (!layout.layout_type) { setMessage('Choose what the plan shows first, then try again.'); setState(job?.status || 'ready'); onNeedsLayout?.(); return }
      const started = await startFloorPlanProcessing(planId, { signal, ...(pageNumber ? { pageNumber: Number(pageNumber) } : {}) })
      if (mounted.current && startRequest.current === controller) adopt(started.job_id)
    } catch (error) {
      if (error.name === 'AbortError' || !mounted.current) return
      if (signedOut(error)) { signInAgain(); return }
      if (error instanceof ProcessingJobApiError && error.status === 409 && error.existingJobId !== null) { adopt(error.existingJobId, 'The software was already reading this plan.'); return }
      setMessage(startProblem(error)); setState('start_error')
    } finally { if (startRequest.current === controller) { startRequest.current = null; starting.current = false } }
  }
  function retry() {
    if (!job || statusRequest.current) return
    setMessage(null); setState(job.status); follow(job.job_id, generation.current)
  }
  async function cancel() {
    if (!job || cancelling || !ACTIVE.includes(job.status)) return
    const controller = cancelRequest.current = new AbortController()
    setCancelling(true)
    try {
      const result = await cancelProcessingJob(job.job_id, { signal: controller.signal })
      if (!mounted.current) return
      if (result.status !== 'cancelled') { setMessage('The software stops as soon as it safely can.'); return }
      stopFollowing(); generation.current += 1
      setJob(current => ({ ...current, status: 'cancelled' })); setState('cancelled'); setMessage(null); onChanged?.()
    } catch (error) {
      if (error.name === 'AbortError' || !mounted.current) return
      if (signedOut(error)) signInAgain()
      else setMessage('It could not be stopped. Try again.')
    } finally { if (mounted.current) setCancelling(false) }
  }

  const followFirst = useEffectEvent(value => { generation.current += 1; followLater(value.job_id, generation.current) })
  const takeOver = useEffectEvent(listed => {
    if (listed === first.current || starting.current || !isNews(listed, job)) return
    stopFollowing(); generation.current += 1
    setJob(listed); setState(listed.status); setMessage(null)
    if (ACTIVE.includes(listed.status)) followLater(listed.job_id, generation.current)
  })
  const stopAll = useEffectEvent(() => { stopFollowing(); startRequest.current?.abort(); cancelRequest.current?.abort() })
  useEffect(() => {
    mounted.current = true
    if (first.current && ACTIVE.includes(first.current.status)) followFirst(first.current)
    return () => { mounted.current = false; generation.current += 1; starting.current = false; stopAll() }
  }, [])
  useEffect(() => { takeOver(initialJob) }, [initialJob])
  return { state, job, message, cancelling, active: ACTIVE.includes(state), start, cancel, retry }
}
