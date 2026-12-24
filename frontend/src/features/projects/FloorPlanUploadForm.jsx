import { useEffect, useRef, useState } from 'react'
import { FloorPlanApiError, uploadFloorPlan } from '../../api/floorPlans.js'
import { ProcessingJobApiError, startFloorPlanProcessing } from '../../api/processingJobs.js'
import { Button } from '../../components/ui/button.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { LayoutTypeChoices } from './LayoutTypeChoices.jsx'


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
    return 'Choose a PDF, JPG or PNG file.'
  }
  if (!file.type || file.type.toLowerCase() !== expectedMime) {
    return 'This file is not what its name says. Save it again as a PDF, JPG or PNG.'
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
      return 'The file is too large.'
    }
    if (error.status === 415 || error.status === 422) return error.message
    if (error.status === 403) return 'You are not authorized to upload floor plans.'
    if (error.status === 404) return 'This project or floor is no longer available.'
    if (error.status === 503 || error.status === 0) {
      return 'Plans can’t be uploaded right now. Try again in a moment.'
    }
  }
  return 'The plan could not be uploaded. Try again.'
}

export function FloorPlanUploadForm({
  projectId,
  floors,
  floorId,
  onFloorChange,
  allowedLayouts,
  onUploaded,
  onUnavailable = () => {},
  onClose,
}) {
  const [file, setFile] = useState(null)
  const [layoutType, setLayoutType]=useState([])
  const [error, setError] = useState(null)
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
    if (!file) {
      setError('Choose a PDF, JPG or PNG file.')
      return
    }
    if (!layoutType.length) {
      setError('Choose what the plan shows.')
      return
    }

    uploadLocked.current = true
    setIsUploading(true)
    setError(null)
    const controller = new AbortController()
    activeController.current = controller

    try {
      const uploadedFloorPlan = await uploadFloorPlan(
        projectId,
        { projectFloorId: floorId, file, layoutType },
        { signal: controller.signal },
      )
      // Preserve a successfully stored original even when analysis cannot queue.
      // Never retry the upload to recover a failed processing request.
      let initialJob = null, notStarted = false
      try {
        initialJob = await startFloorPlanProcessing(uploadedFloorPlan.id, { signal: controller.signal })
      } catch (processingError) {
        if (processingError instanceof ProcessingJobApiError && processingError.existingJobId) {
          initialJob = { job_id: processingError.existingJobId, status: 'queued' }
        } else if (processingError.name !== 'AbortError') {
          notStarted = true
        }
      }
      onUploaded({ ...uploadedFloorPlan, initial_job: initialJob }, notStarted)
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
      activeController.current = null
    }
  }

  return <form className="flex flex-col gap-4.5" onSubmit={handleSubmit}>
    <FormField label="Floor">{props => <NativeSelect value={floorId} disabled={isUploading} onChange={event => onFloorChange(event.target.value)} {...props}>{floors.map(floor => <option key={floor.id} value={floor.id}>{floor.name}</option>)}</NativeSelect>}</FormField>
    <FormField label="File" hint="PDF, JPG or PNG. VED keeps the original unchanged.">{props => <Input ref={fileInput} type="file" accept={FLOOR_PLAN_ACCEPT} disabled={isUploading} onChange={handleFileChange} className="py-1.75 file:mr-3 file:min-h-7 file:cursor-pointer file:rounded-sm file:border-0 file:bg-accent file:px-3 file:font-semibold file:text-foreground" {...props}/>}</FormField>
    <LayoutTypeChoices value={layoutType} onChange={setLayoutType} disabled={isUploading} allowed={allowedLayouts}/>
    <p className="m-0 text-[15px] text-muted-foreground">The software starts to find the devices as soon as the plan is uploaded.</p>
    <FieldError>{error}</FieldError>
    <div className="flex flex-wrap gap-2.5"><Button type="submit" variant="secondary" disabled={isUploading}>{isUploading ? 'Uploading…' : 'Upload this plan'}</Button><Button variant="outline" disabled={isUploading} onClick={onClose}>Cancel</Button></div>
  </form>
}
