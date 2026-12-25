import { useEffect, useId, useRef, useState } from 'react'
import { fetchProcessingJob, startDrawingRegionProcessing } from '../../api/processingJobs.js'
import { getDemoInterpretationHref } from '../../routes/projectRoutes.js'
import { Button } from '../../components/ui/button.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { CardMore, Note, NumberField, SmallButton } from './editor/CardParts.jsx'

/** Reads one part of the page again as a plan of its own. The result opens as a new version of the plan. */
export function DrawingRegionPanel({ record, region, onRegionChange, onSelectRegion, onFreezeRegion, projectId, projectFloorId, floorPlanId, unsaved = false, onSaveDraft }) {
  const id = useId()
  const [state, setState] = useState({ status: 'idle', job: null, message: null, locked: false })
  const [refresh, setRefresh] = useState(0)
  const requestRef = useRef(null)
  const controllerRef = useRef(null)
  const inFlightRef = useRef(false)
  const jobId = state.job?.job_id
  const jobStatus = state.job?.status
  const source = record.candidate.provenance
  const plane = record.candidate.payload.source_plane
  const busy = state.status === 'submitting'
  const locked = state.locked
  const validRegion = region && [region.x, region.y].every((value) => Number.isInteger(value) && value >= 0)
    && [region.width, region.height].every((value) => Number.isInteger(value) && value > 0)
    && region.x + region.width <= plane.width_pixels && region.y + region.height <= plane.height_pixels

  useEffect(() => () => controllerRef.current?.abort(), [])
  useEffect(() => {
    if (!jobId || !['queued', 'processing'].includes(jobStatus)) return undefined
    let active = true
    let timer
    let requestController
    let failures = 0
    async function poll() {
      requestController = new AbortController()
      const timeout = setTimeout(() => requestController.abort(), 15000)
      try {
        const job = await fetchProcessingJob(jobId, { signal: requestController.signal })
        if (!active) return
        if (job.job_id !== jobId) {
          setState((current) => ({ ...current, message: 'That answer belongs to another plan. Check again.' }))
          return
        }
        failures = 0
        setState({ status: 'accepted', job, message: null, locked: true })
        if (['queued', 'processing'].includes(job.status)) {
          timer = setTimeout(poll, 1500)
        }
      } catch (error) {
        if (!active) return
        if (error.status >= 400 && error.status < 500 && ![408, 425, 429].includes(error.status)) {
          setState((current) => ({ ...current, message: error.status === 401
            ? 'Sign in again, then check again.'
            : error.status === 403 ? 'You can no longer open this plan.'
              : 'VED cannot say how far it is. Check again.' }))
          return
        }
        setState((current) => ({ ...current, message: 'No connection. Trying again…' }))
        // Retry the same job only; a status outage must never submit new work.
        failures = Math.min(failures + 1, 5)
        timer = setTimeout(poll, Math.min(30000, 1500 * 2 ** failures))
      } finally {
        clearTimeout(timeout)
      }
    }
    poll()
    return () => { active = false; requestController?.abort(); clearTimeout(timer) }
  }, [jobId, jobStatus, refresh])

  async function start() {
    if (inFlightRef.current || busy || state.job || unsaved || !validRegion) return
    inFlightRef.current = true
    if (!requestRef.current) requestRef.current = {
      intent: 'process_drawing_region', candidate_run_id: record.candidate_run_id,
      expected_source_artifact_sha256: source.source_artifact_sha256,
      region: { ...region }, request_id: crypto.randomUUID(),
    }
    const controller = new AbortController()
    controllerRef.current = controller
    onFreezeRegion?.(requestRef.current.region)
    setState({ status: 'submitting', job: null, message: null, locked: true })
    try {
      const job = await startDrawingRegionProcessing(floorPlanId, requestRef.current, { signal: controller.signal })
      if (!controller.signal.aborted) setState({ status: 'accepted', job, message: null, locked: true })
    } catch (error) {
      if (controller.signal.aborted) return
      // A network/503 outcome is ambiguous: retain exact identity and pixels.
      const ambiguous = !error.status || error.status >= 500
      if (!ambiguous) { requestRef.current = null; onFreezeRegion?.(null) }
      setState({ status: 'error', job: null, locked: ambiguous, message: ambiguous
        ? 'No answer came back. Try again. VED does not read the plan twice.'
        : error.existingJobId ? 'VED is still reading this drawing, so this part was not started.'
          : 'This part could not be read. Draw the box again, inside the page.' })
    } finally { inFlightRef.current = false }
  }

  const running = ['queued', 'processing'].includes(jobStatus), change = field => value => onRegionChange({ x: 0, y: 0, width: 1, height: 1, ...region, [field]: value })
  return <section aria-label="The plan to measure" className="flex flex-col gap-3.5">
    <div className="flex flex-wrap gap-2">
      <SmallButton data-select-plan-area variant={region ? 'outline' : 'secondary'} disabled={locked || busy} onClick={onSelectRegion}>{region ? 'Draw the box again' : 'Draw a box around it'}</SmallButton>
      {region && <SmallButton disabled={locked || busy} onClick={() => onRegionChange(null)}>Remove the box</SmallButton>}
    </div>
    {validRegion && !state.job && <>
      <Note role="status">VED reads the part in the box again and opens it as a new version. This version keeps your changes.</Note>
      {unsaved && <div className="flex flex-wrap items-center gap-2"><Note>Save your draft first.</Note><SmallButton onClick={onSaveDraft}>Save draft</SmallButton></div>}
      <SmallButton variant="secondary" className="self-start" disabled={busy || unsaved} onClick={start}>{busy ? 'Starting…' : locked ? 'Try again' : 'Read this plan'}</SmallButton>
    </>}
    {running && <><Loading label="Reading the plan…" plain/><SmallButton className="self-start" onClick={() => setRefresh(value => value + 1)}>Check again</SmallButton></>}
    {state.message && <p role={state.status === 'error' ? 'alert' : 'status'} className={state.status === 'error' ? 'm-0 text-[15px] text-destructive' : 'm-0 text-[15px]'}>{state.message}</p>}
    {jobStatus === 'completed' && <><Note role="status">The plan is ready.</Note><Button asChild variant="secondary" size="sm" className="self-start"><a href={getDemoInterpretationHref(projectId, projectFloorId, floorPlanId, jobId)}>Open the new version</a></Button></>}
    {['failed', 'cancelled'].includes(jobStatus) && <><p role="alert" className="m-0 text-[15px] text-destructive">VED could not read this part. {state.job.error_message || ''}</p><SmallButton className="self-start" onClick={() => {
      requestRef.current = null
      onFreezeRegion?.(null)
      setState({ status: 'idle', job: null, locked: false, message: null })
    }}>Start again</SmallButton></>}
    {region && <CardMore title="Exact place of the box"><fieldset disabled={locked || busy} className="m-0 grid min-w-0 grid-cols-2 gap-3 border-0 p-0">
      <legend className="sr-only">Exact place of the box, in pixels of the drawing</legend>
      {[['x', 'From the left', plane.width_pixels], ['y', 'From the top', plane.height_pixels], ['width', 'Width', plane.width_pixels], ['height', 'Height', plane.height_pixels]].map(([field, label, max]) => <NumberField key={field} id={`${id}-${field}`} label={label} whole empty={false} min={['x', 'y'].includes(field) ? 0 : 1} max={max} value={region[field]} onChange={change(field)}/>)}
    </fieldset></CardMore>}
  </section>
}
