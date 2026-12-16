import { useEffect, useRef, useState } from 'react'
import {LayoutTypeChoices} from './LayoutTypeChoices.jsx'
import {layoutValues} from './projectIntake.js'

import { FloorPlanApiError, uploadFloorPlan } from '../../api/floorPlans.js'
import { ProcessingJobApiError, startFloorPlanProcessing } from '../../api/processingJobs.js'


export const FLOOR_PLAN_ACCEPT = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf'

const MIME_BY_EXTENSION = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.pdf': 'application/pdf',
}

function validateSelectedFile(file) {
  const dotIndex = file.name.lastIndexOf('.')
  const extension = dotIndex >= 0 ? file.name.slice(dotIndex).toLowerCase() : ''
  const expectedMime = MIME_BY_EXTENSION[extension]

  if (!expectedMime) {
    return 'Choose a JPEG, PNG, or PDF floor plan.'
  }
  if (!file.type || file.type.toLowerCase() !== expectedMime) {
    return 'The selected file type does not match its filename extension.'
  }
  return null
}

function getUploadError(error) {
  if (error instanceof FloorPlanApiError) {
    if (error.status === 401) {
      window.location.replace('#/signin?reason=session-expired')
      return null
    }
    if (error.status === 413) {
      return 'The selected file exceeds the configured upload-size limit.'
    }
    if (error.status === 415 || error.status === 422) return error.message
    if (error.status === 403) return 'You are not authorized to upload floor plans.'
    if (error.status === 404) return 'The selected project or floor is no longer available.'
    if (error.status === 503 || error.status === 0) {
      return 'The floor-plan upload service is temporarily unavailable.'
    }
  }
  return 'The floor-plan upload could not be completed. Please try again.'
}

export function FloorPlanUploadForm({
  projectId,
  projectFloorId,
  initialLayoutType='',
  allowedLayouts,
  onUploaded,
  onUploadingChange = () => {},
  onUnavailable = () => {},
}) {
  const [file, setFile] = useState(null)
  const [layoutType,setLayoutType]=useState(()=>layoutValues(initialLayoutType))
  const [error, setError] = useState(null)
  const [analysisNotice, setAnalysisNotice] = useState(null)
  const [isUploading, setIsUploading] = useState(false)
  const uploadLocked = useRef(false)
  const fileInput = useRef(null)
  const activeController = useRef(null)

  useEffect(() => () => activeController.current?.abort(), [])

  function handleFileChange(event) {
    const selectedFile = event.target.files?.[0] || null
    setError(null)
    if (!selectedFile) {
      setFile(null)
      return
    }

    const validationError = validateSelectedFile(selectedFile)
    if (validationError) {
      setFile(null)
      setError(validationError)
      event.target.value = ''
      return
    }
    setFile(selectedFile)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (uploadLocked.current) return
    if (!projectFloorId) {
      setError('Select a project floor before uploading.')
      return
    }
    if (!file) {
      setError('Choose a JPEG, PNG, or PDF floor plan.')
      return
    }
    if (!layoutType.length) {setError('Select at least one layout type for this file.');return}

    const validationError = validateSelectedFile(file)
    if (validationError) {
      setError(validationError)
      return
    }

    uploadLocked.current = true
    setIsUploading(true)
    onUploadingChange(true)
    setError(null)
    setAnalysisNotice(null)
    const controller = new AbortController()
    activeController.current = controller

    try {
      const uploadedFloorPlan = await uploadFloorPlan(
        projectId,
        { projectFloorId, file,layoutType },
        { signal: controller.signal },
      )
      // Preserve a successfully stored original even when analysis cannot queue.
      // Never retry the upload to recover a failed processing request.
      let initialJob = null
      try {
        initialJob = await startFloorPlanProcessing(uploadedFloorPlan.id, { signal: controller.signal })
      } catch (processingError) {
        if (processingError instanceof ProcessingJobApiError && processingError.existingJobId) {
          initialJob = { job_id: processingError.existingJobId, status: 'queued' }
        } else if (processingError.name !== 'AbortError') {
          setAnalysisNotice('Original uploaded. Automatic analysis could not start; use Analyze on the saved floor plan. Do not upload it again.')
        }
      }
      onUploaded({ ...uploadedFloorPlan, initial_job: initialJob })
      setFile(null)
      if (fileInput.current) fileInput.current.value = ''
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        setError(getUploadError(requestError))
        if (requestError instanceof FloorPlanApiError && requestError.status === 404) {
          onUnavailable()
        }
      }
    } finally {
      uploadLocked.current = false
      setIsUploading(false)
      onUploadingChange(false)
      activeController.current = null
    }
  }

  return (
    <form className="floor-plan-upload-form" onSubmit={handleSubmit}>
      <LayoutTypeChoices value={layoutType} onChange={setLayoutType} disabled={isUploading} allowed={allowedLayouts}/>
      <label htmlFor="floor-plan-file">
        Floor-plan file
        <input
          ref={fileInput}
          id="floor-plan-file"
          type="file"
          accept={FLOOR_PLAN_ACCEPT}
          disabled={isUploading}
          onChange={handleFileChange}
        />
      </label>
      <p className="floor-plan-form-help">JPEG, PNG or PDF. Analysis starts automatically after upload; recovery and unresolved connections are included.</p>
      {file && (
        <p className="floor-plan-selected-file">
          Selected: <strong>{file.name}</strong> ({file.size.toLocaleString()} bytes)
        </p>
      )}
      {isUploading && (
        <div className="floor-plan-uploading" role="status" aria-live="polite">
          <span className="auth-spinner" aria-hidden="true" />
          Uploading floor plan…
        </div>
      )}
      {error && <div className="project-alert project-alert-error" role="alert">{error}</div>}
      {analysisNotice && <div className="project-alert" role="alert">{analysisNotice}</div>}
      <button className="btn btn-accent" type="submit" disabled={isUploading}>
        {isUploading ? 'Uploading…' : 'Upload floor plan'}
      </button>
    </form>
  )
}
