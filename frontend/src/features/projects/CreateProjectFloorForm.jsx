import { useEffect, useRef, useState } from 'react'
import { createProjectFloor, ProjectFloorApiError } from '../../api/projectFloors.js'
import { Button } from '../../components/ui/button.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'

function getCreationError(error) {
  if (error instanceof ProjectFloorApiError) {
    if (error.status === 401) {
      window.location.replace('#/signin?reason=session-expired')
      return null
    }
    if (error.status === 403) return 'You are not authorized to add floors.'
    if (error.status === 404) return 'This project is no longer available.'
    if (error.status === 422) return 'Check the floor name and the number of floors.'
    if (error.status === 503 || error.status === 0) return 'Floors can’t be added right now. Try again in a moment.'
  }
  return 'The floor could not be added. Try again.'
}

export function CreateProjectFloorForm({ projectId, onStart, onCreated, onDone, onClose, existingCount = 0 }) {
  const [name, setName] = useState('')
  const [count, setCount] = useState(1)
  const [error, setError] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const submissionLocked = useRef(false)
  const activeController = useRef(null)
  useEffect(() => () => activeController.current?.abort(), [])

  async function handleSubmit(event) {
    event.preventDefault()
    if (submissionLocked.current) return
    const trimmedName = name.trim(), total = Number(count)
    if (trimmedName.length > 100 || !Number.isInteger(total) || total < 1 || total > 30) {
      setError('Use a name of at most 100 characters, and add 1 to 30 floors.')
      return
    }
    submissionLocked.current = true
    setIsSubmitting(true)
    setError(null)
    onStart()
    const controller = activeController.current = new AbortController()
    let created = 0
    try {
      for (; created < total; created++) {
        onCreated(await createProjectFloor(projectId, { name: trimmedName ? total > 1 ? `${trimmedName} ${created + 1}` : trimmedName : `Floor ${existingCount + created + 1}` }, { signal: controller.signal }))
      }
      onDone()
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        if (created) setCount(total - created)
        setError(`${created ? `${created} added. Try the other ${total - created} again. ` : ''}${getCreationError(requestError) || ''}`)
      }
    } finally {
      submissionLocked.current = false
      setIsSubmitting(false)
      activeController.current = null
    }
  }

  return <form className="flex flex-col gap-4.5" onSubmit={handleSubmit} noValidate>
    <div className="grid grid-cols-[minmax(0,1fr)_180px] gap-4 phone:grid-cols-1">
      <FormField label="Floor name" optional>{props => <Input maxLength={100} value={name} disabled={isSubmitting} onChange={event => setName(event.target.value)} {...props}/>}</FormField>
      <FormField label="How many floors">{props => <Input type="number" min="1" max="30" step="1" value={count} disabled={isSubmitting} onChange={event => setCount(event.target.value)} {...props}/>}</FormField>
    </div>
    <p className="m-0 text-[15px] text-muted-foreground">Without a name, VED numbers the new floors.</p>
    <FieldError>{error}</FieldError>
    <div className="flex flex-wrap gap-2.5"><Button type="submit" variant="secondary" disabled={isSubmitting}>{isSubmitting ? 'Adding…' : 'Add'}</Button><Button variant="outline" disabled={isSubmitting} onClick={onClose}>Cancel</Button></div>
  </form>
}
