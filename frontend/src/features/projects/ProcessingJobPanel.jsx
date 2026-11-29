import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'

import {
  cancelProcessingJob,
  fetchProcessingJob,
  ProcessingJobApiError,
  startFloorPlanProcessing,
} from '../../api/processingJobs.js'
import { getDemoInterpretationHref, getDetectionReviewHref } from '../../routes/projectRoutes.js'
import { SourceConnectivityNotice } from './SourceConnectivityNotice.jsx'
import {workflowRequest} from '../../api/clientWorkflow.js'


export const PROCESSING_POLL_INTERVAL_MS = 2000

const ACTIVE_STATUSES = new Set(['queued', 'processing'])

function redirectToSignIn() {
  window.location.replace('#/signin?reason=session-expired')
}

function statusFailureMessage(error) {
  if (error instanceof ProcessingJobApiError) {
    if (error.status === 403) return 'You are not authorized to monitor this processing job.'
    if (error.status === 404) return 'This processing job is no longer available.'
    if (error.status === 422) return 'The processing job address is invalid.'
  }
  return 'Processing status is temporarily unavailable.'
}

function startFailureMessage(error) {
  if (error instanceof ProcessingJobApiError) {
    if (error.status === 403) return 'You are not authorized to start floor-plan processing.'
    if (error.status === 404) return 'This floor plan is no longer available.'
    if (error.status === 422) return error.message || 'Choose this plan’s layout type in Options before analysis.'
    if (error.status === 409) return 'An active processing job could not be resumed. Try again manually.'
  }
  return 'Floor-plan processing is temporarily unavailable.'
}

export function ProcessingJobPanel({
  projectId,
  projectFloorId,
  floorPlanId,
  originalFilename,
  initialJob = null,
  canStart = true,
  compact = false,
  children,
  optionsContent,
}) {
  const optionsId = useId()
  const [viewState, setViewState] = useState(initialJob?.status || 'ready')
  const [job, setJob] = useState(initialJob)
  const [message, setMessage] = useState(null)
  const [pageNumber, setPageNumber] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const mountedRef = useRef(true)
  const timerRef = useRef(null)
  const startControllerRef = useRef(null)
  const statusControllerRef = useRef(null)
  const cancellationControllerRef = useRef(null)
  const startLockedRef = useRef(false)
  const statusInFlightRef = useRef(false)
  const generationRef = useRef(0)
  const initialJobRef = useRef(initialJob)

  function clearTimer() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  function cancelStatusRequest() {
    clearTimer()
    statusControllerRef.current?.abort()
    statusControllerRef.current = null
    statusInFlightRef.current = false
  }

  function schedulePoll(jobId, generation, delay = PROCESSING_POLL_INTERVAL_MS) {
    clearTimer()
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      pollJob(jobId, generation)
    }, delay)
  }

  const scheduleInitialPoll = useEffectEvent((initialValue) => {
    generationRef.current += 1
    schedulePoll(initialValue.job_id, generationRef.current)
  })

  async function pollJob(jobId, generation) {
    if (
      !mountedRef.current
      || generation !== generationRef.current
      || statusInFlightRef.current
    ) {
      return
    }

    const controller = new AbortController()
    statusControllerRef.current = controller
    statusInFlightRef.current = true

    try {
      const nextJob = await fetchProcessingJob(jobId, { signal: controller.signal })
      if (!mountedRef.current || generation !== generationRef.current) return

      setJob(nextJob)
      setViewState(nextJob.status)
      setMessage(null)
      if (ACTIVE_STATUSES.has(nextJob.status)) {
        schedulePoll(jobId, generation)
      }
    } catch (error) {
      if (
        error.name === 'AbortError'
        || !mountedRef.current
        || generation !== generationRef.current
      ) {
        return
      }
      clearTimer()
      if (error instanceof ProcessingJobApiError && error.status === 401) {
        generationRef.current += 1
        redirectToSignIn()
        return
      }
      setMessage(statusFailureMessage(error))
      setViewState(
        error instanceof ProcessingJobApiError
        && [403, 404, 422].includes(error.status)
          ? 'unavailable'
          : 'monitor_error',
      )
    } finally {
      if (statusControllerRef.current === controller) {
        statusControllerRef.current = null
        statusInFlightRef.current = false
      }
    }
  }

  function adoptJob(jobId, notice = null) {
    cancelStatusRequest()
    generationRef.current += 1
    const generation = generationRef.current
    setJob({
      job_id: jobId,
      type: 'floor_plan_analysis',
      status: 'queued',
      progress: 0,
      error_message: null,
    })
    setViewState('queued')
    setMessage(notice)
    schedulePoll(jobId, generation)
  }

  async function startProcessing() {
    if (startLockedRef.current) return

    startLockedRef.current = true
    startControllerRef.current?.abort()
    cancelStatusRequest()
    generationRef.current += 1
    setViewState('starting')
    setMessage(null)

    const controller = new AbortController()
    startControllerRef.current = controller
    try {
      const options = { signal: controller.signal }
      if (pageNumber !== '') {
        options.pageNumber = Number(pageNumber)
      }
      const layout=await workflowRequest(`/projects/${projectId}/floor-plans/${floorPlanId}/layout-type`,{signal:controller.signal})
      if(!layout.layout_type){setMessage('Choose Lighting, Power or Data in this plan’s Options before analysis.');setViewState(job?.status || 'ready');const menu=document.getElementById(optionsId);menu?.showPopover?.();menu?.querySelector('.plan-layout-settings input')?.focus();return}
      const startedJob = await startFloorPlanProcessing(floorPlanId, options)
      if (mountedRef.current && startControllerRef.current === controller) {
        adoptJob(startedJob.job_id)
      }
    } catch (error) {
      if (error.name === 'AbortError' || !mountedRef.current) return
      if (error instanceof ProcessingJobApiError && error.status === 401) {
        redirectToSignIn()
        return
      }
      if (
        error instanceof ProcessingJobApiError
        && error.status === 409
        && error.existingJobId !== null
      ) {
        adoptJob(error.existingJobId, 'Resumed monitoring the active processing job.')
        return
      }
      setJob(null)
      setMessage(startFailureMessage(error))
      setViewState('start_error')
    } finally {
      if (startControllerRef.current === controller) {
        startControllerRef.current = null
        startLockedRef.current = false
      }
    }
  }

  function retryStatus() {
    if (!job || statusInFlightRef.current) return
    setMessage(null)
    setViewState(job.status)
    pollJob(job.job_id, generationRef.current)
  }

  async function requestCancellation() {
    if (!job || cancelling || !ACTIVE_STATUSES.has(job.status)) return
    const controller = new AbortController()
    cancellationControllerRef.current?.abort()
    cancellationControllerRef.current = controller
    setCancelling(true)
    try {
      const result = await cancelProcessingJob(job.job_id, { signal: controller.signal })
      if (!mountedRef.current || cancellationControllerRef.current !== controller) return
      if (result.status === 'cancelled') {
        cancelStatusRequest()
        generationRef.current += 1
        setJob((current) => ({ ...current, status: 'cancelled' }))
        setViewState('cancelled')
        setMessage(null)
      } else {
        setMessage('Cancellation requested. Active work will stop cooperatively at a safe checkpoint.')
      }
    } catch (error) {
      if (error.name === 'AbortError' || !mountedRef.current) return
      if (error instanceof ProcessingJobApiError && error.status === 401) {
        redirectToSignIn()
        return
      }
      setMessage('The cancellation request could not be completed safely.')
    } finally {
      if (cancellationControllerRef.current === controller) {
        cancellationControllerRef.current = null
        setCancelling(false)
      }
    }
  }

  useEffect(() => {
    mountedRef.current = true
    if (initialJobRef.current && ACTIVE_STATUSES.has(initialJobRef.current.status)) {
      scheduleInitialPoll(initialJobRef.current)
    }
    return () => {
      mountedRef.current = false
      generationRef.current += 1
      clearTimer()
      startControllerRef.current?.abort()
      statusControllerRef.current?.abort()
      cancellationControllerRef.current?.abort()
    }
  }, [])

  const progress = job?.progress ?? 0
  const isActive = viewState === 'queued' || viewState === 'processing'

  if (compact) {
    const labels = { ready: 'Not analyzed', starting: 'Starting', queued: 'Queued', processing: 'Processing',
      completed: 'Analysis finished', failed: 'Failed', cancelled: 'Cancelled', monitor_error: 'Monitoring paused',
      unavailable: 'Unavailable', start_error: 'Not started' }
    const failure = viewState === 'failed' ? job?.error_message || 'Processing failed. Try again.'
      : ['monitor_error', 'unavailable', 'start_error'].includes(viewState) ? message : null
    return <>
      <td className="plan-status-cell">
        <span className="plan-status-badge" data-state={viewState} role="status">{job?.type==='manual_drawing' ? 'Manual drawing' : labels[viewState] || viewState}</span>
        <SourceConnectivityNotice summary={job?.source_connectivity} />
        {isActive && <div className="plan-row-progress"><progress value={progress} max="100" aria-label={`Processing progress for ${originalFilename}`} /><span>{progress}%</span></div>}
      </td>
      <td className="plan-actions-cell">
        <section aria-label={`Processing controls for ${originalFilename}`}>
          <div className="plan-row-actions">
            {viewState === 'completed' && <a className="btn plan-row-primary" href={getDemoInterpretationHref(projectId, projectFloorId, floorPlanId, job.job_id)}>Open editor</a>}
            {canStart && ['ready', 'failed', 'cancelled', 'start_error'].includes(viewState) && <button className="btn plan-row-primary" type="button" onClick={startProcessing}>
              {viewState === 'failed' || viewState === 'start_error' ? 'Retry analysis' : 'Analyze'}
            </button>}
            {viewState === 'starting' && <button className="btn plan-row-primary" type="button" disabled>Starting…</button>}
            {isActive && canStart && <button className="btn btn-outline-dark" type="button" disabled={cancelling} onClick={requestCancellation}>{cancelling ? 'Cancelling…' : 'Cancel'}</button>}
            {viewState === 'monitor_error' && <button className="btn btn-outline-dark" type="button" onClick={retryStatus}>Retry status</button>}
            <button type="button" className="btn plan-row-options-trigger" popoverTarget={optionsId} style={{anchorName:`--${optionsId.replaceAll(':','')}`}} aria-label={`Options for ${originalFilename}`}>Options<ChevronDown size={14} aria-hidden="true" /></button>
              <div id={optionsId} popover="auto" className="plan-row-options-body" style={{positionAnchor:`--${optionsId.replaceAll(':','')}`}} aria-label={`Analysis options for ${originalFilename}`}>
                <header className="plan-options-heading"><strong>Floor-plan options</strong><button type="button" className="btn" popoverTarget={optionsId} popoverTargetAction="hide" aria-label="Close floor-plan options">×</button></header>
                {job && <small className="mono">Job #{job.job_id}</small>}
                {canStart && import.meta.env.DEV && !isActive && viewState !== 'starting' && <label>Page (blank = all)
                  <input type="number" min="1" max="50" step="1" value={pageNumber} onChange={(event) => setPageNumber(event.target.value)} />
                </label>}
                {viewState === 'completed' && <>
                  {canStart && <button className="btn btn-outline-dark" type="button" onClick={startProcessing}>Re-analyze</button>}
                  {job?.type!=='manual_drawing' && <a className="plan-row-review-link" href={getDetectionReviewHref(projectId, floorPlanId, job.job_id)}>Review detections</a>}
                </>}
                {optionsContent}
                {children && <details className="plan-options-metadata"><summary>File details</summary>{children}</details>}
              </div>
          </div>
          {failure && <p className="plan-row-error" role="alert">{failure}</p>}
          {!failure && message && <p className="plan-row-notice" role="status">{message}</p>}
        </section>
      </td>
    </>
  }

  return (
    <section
      className={`processing-job-panel processing-job-${viewState}${compact ? ' is-compact' : ''}`}
      aria-label={`Processing controls for ${originalFilename}`}
    >
      {!compact && <div className="processing-job-heading">
        <div>
          <span className="mono">AI PROCESSING</span>
          <h4>Floor-plan analysis</h4>
        </div>
        {job && <span className="processing-job-id mono">JOB #{job.job_id}</span>}
      </div>}
      <SourceConnectivityNotice summary={job?.source_connectivity} />

      {canStart && import.meta.env.DEV && !isActive && viewState !== 'starting' && (
        <details className="processing-detector-selection"><summary>Analysis options</summary>
          {!compact && <p role="note">Automatic development analysis using the configured trained legend detector. Edit results in the plan editor; draft saving needs no per-item confirmation. Independent accuracy remains unverified.</p>}
          <label>Page selection (blank processes all uploaded pages)
            <input type="number" min="1" max="50" step="1" value={pageNumber}
              onChange={(event) => setPageNumber(event.target.value)} />
          </label>
        </details>
      )}

      {viewState === 'ready' && (
        <>
          {compact && !canStart && <p>No analysis yet.</p>}
          {!compact && <p>{canStart
            ? 'Ready to create a processing job for this uploaded floor plan.'
            : 'No processing jobs have been recorded for this floor plan.'}</p>}
          {canStart && (
            <button className="btn btn-dark" type="button" onClick={startProcessing}>
              Start processing
            </button>
          )}
        </>
      )}

      {viewState === 'starting' && (
        <div className="processing-job-live" role="status" aria-live="polite">
          <span className="auth-spinner" aria-hidden="true" />
          <span>Starting processing…</span>
          <button className="btn btn-dark" type="button" disabled>
            Starting…
          </button>
        </div>
      )}

      {isActive && (
        <div className="processing-job-active" role="status" aria-live="polite">
          {message && <p className="processing-job-notice">{message}</p>}
          <div className="processing-job-statusline">
            <strong>{viewState === 'queued' ? 'Queued' : 'Processing'}</strong>
            <span>{progress}%</span>
          </div>
          <progress value={progress} max="100" aria-label="Processing progress">
            {progress}%
          </progress>
          <p>Monitoring job #{job.job_id}. Progress is reported by the backend.</p>
          {canStart && (
            <button className="btn btn-outline-dark" type="button" disabled={cancelling} onClick={requestCancellation}>
              {cancelling ? 'Requesting cancellation...' : 'Cancel processing'}
            </button>
          )}
        </div>
      )}

      {viewState === 'completed' && (
        <div className="processing-job-result processing-job-success" role="status">
          <strong>Analysis finished.</strong>
          {!compact && <p>Next: open the room workspace to explore 2D and unfinished 3D. No symbol legend or dimension approval is needed for the draft preview.</p>}
          <a className="btn btn-outline-dark" href={getDemoInterpretationHref(projectId, projectFloorId, floorPlanId, job.job_id)}>
            Open plan editor
          </a>
          {!compact && <p>Edit devices, walls and wiring directly in 2D or 3D.</p>}
          {canStart && <button className="btn btn-outline-dark" type="button" onClick={startProcessing}>Re-analyze room geometry</button>}
          <details><summary>Advanced symbol review</summary><a className="btn btn-outline-dark" href={getDetectionReviewHref(projectId, floorPlanId, job.job_id)}>
            Review detections
          </a></details>
        </div>
      )}

      {viewState === 'failed' && (
        <div className="processing-job-result processing-job-failure" role="alert">
          <strong>Processing failed.</strong>
          <p>{job.error_message || 'The processing job failed without a public error message.'}</p>
          {canStart && (
            <button className="btn btn-outline-dark" type="button" onClick={startProcessing}>
              Retry processing
            </button>
          )}
        </div>
      )}

      {viewState === 'cancelled' && (
        <div className="processing-job-result" role="status">
          <strong>Processing was cancelled.</strong>
          <p>You can start a new processing attempt.</p>
          {canStart && (
            <button className="btn btn-outline-dark" type="button" onClick={startProcessing}>
              Start new attempt
            </button>
          )}
        </div>
      )}

      {viewState === 'monitor_error' && (
        <div className="processing-job-result processing-job-failure" role="alert">
          <strong>Monitoring paused.</strong>
          <p>{message}</p>
          <button className="btn btn-outline-dark" type="button" onClick={retryStatus}>
            Retry status
          </button>
        </div>
      )}

      {viewState === 'unavailable' && (
        <div className="processing-job-result processing-job-failure" role="alert">
          <strong>Monitoring stopped.</strong>
          <p>{message}</p>
        </div>
      )}

      {viewState === 'start_error' && (
        <div className="processing-job-result processing-job-failure" role="alert">
          <strong>Processing did not start.</strong>
          <p>{message}</p>
          <button className="btn btn-outline-dark" type="button" onClick={startProcessing}>
            Try again
          </button>
        </div>
      )}
    </section>
  )
}
