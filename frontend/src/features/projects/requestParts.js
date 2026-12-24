// The rules and the sending behind a Client's request (U8). The server checks everything again.
import { useCallback, useRef, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { isAmount, isPhone } from './projectIntake.js'

export const PAIR = 'grid grid-cols-2 gap-x-5 gap-y-4.5 phone:grid-cols-1 wide:grid-cols-3 wide:gap-x-8'
export const PLAN_FILES = [['lighting', 'Lighting'], ['power', 'Power'], ['data', 'Data']]

/** VED calls a floor "Pending floor 1" until someone gives it a name. */
export const floorLabel = floor => floor.name.replace(/^Pending floor (?=\d+$)/, 'Floor ')

/** One floor. `apart`: its lighting, power and data are three files, saved together or not at all (T2.4). */
export const newFloor = () => ({ id: crypto.randomUUID(), floor: '', file: null, types: [], apart: false, files: {}, problem: '', sent: false })
export const isApart = (row, allowed) => row.apart && PLAN_FILES.every(([id]) => allowed.includes(id))
export const shownTypes = (row, allowed) => allowed.length === 1 ? allowed : allowed.filter(id => row.types.includes(id))

/** What is wrong, by field name, in the order of the page. Empty when the request can be sent. */
export function checkRequest(values, { today, savedDate, sizeNeeded = false }) {
  return Object.fromEntries(Object.entries({
    name: values.name.trim() ? '' : 'Give the project a name.',
    location: values.location.trim() ? '' : 'Write the address or the town.',
    contactNumber: isPhone(values.contactNumber) ? '' : 'Write a phone number with at least 7 digits.',
    serviceCategory: values.serviceCategory ? '' : 'Choose the type of work.',
    serviceScopes: values.serviceScopes.length ? '' : 'Choose Electrical, Data or CCTV.',
    allocatedBudget: isAmount(values.allocatedBudget) ? '' : 'Write an amount in numbers, for example 40000.',
    preferredStartDate: !values.preferredStartDate || values.preferredStartDate >= today || values.preferredStartDate === savedDate ? '' : 'Choose today or a later date.',
    blueprintAvailability: values.blueprintAvailability ? '' : 'Tell VED if you have a floor plan.',
    size: !sizeNeeded || values.blueprintAvailability !== 'unavailable' || values.size.trim() ? '' : 'Write the size, for example 10 m by 8 m.',
  }).filter(([, problem]) => problem))
}

export function checkFloors(rows, allowed) {
  const wrong = {}
  for (const row of rows) {
    if (row.sent) continue
    const problem = isApart(row, allowed) ? PLAN_FILES.some(([id]) => !row.files[id]) && 'Choose the lighting, power and data files.'
      : !row.file ? 'Choose a file for this floor.' : !shownTypes(row, allowed).length && 'Tick what this file shows.'
    if (problem) wrong[`floor-${row.id}`] = problem
  }
  return wrong
}

/** Puts the keyboard on the first answer that needs a change. */
export function focusFirst(form, wrong) {
  const [name] = Object.keys(wrong), field = form?.elements.namedItem(name)
  ;(field instanceof RadioNodeList ? field[0] : field)?.focus()
}

export const problemCount = wrong => {
  const count = Object.keys(wrong).length
  return count === 1 ? 'One answer needs a change. It is marked in red.' : `${count} answers need a change. They are marked in red.`
}

function sendFloor(projectId, row, allowed) {
  const body = new FormData(), apart = isApart(row, allowed)
  body.append('request_id', row.id)
  if (row.floor) body.append('floor_id', row.floor)
  if (apart) for (const [id] of PLAN_FILES) body.append(`${id}_file`, row.files[id])
  else { body.append('file', row.file); for (const type of shownTypes(row, allowed)) body.append('layout_types', type) }
  return workflowRequest(`/client/projects/${projectId}/floor-plans${apart ? '/all' : ''}`, { method: 'POST', body })
}

/** Sends the request, then its files, then the size of the place as a message. After a problem, sending
 *  again goes on with what has not arrived, and nothing is sent twice. */
export function useRequestSend() {
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState(null), [projectId, setProjectId] = useState(null)
  const known = useRef(null), size = useRef({ id: crypto.randomUUID(), sent: false })
  const send = useCallback(async ({ request, rows, allowed, size: text, onSent }) => {
    setBusy(true); setFailure(null)
    try {
      if (!known.current) { known.current = await request(); setProjectId(known.current) }
      for (const row of rows) if (!row.sent) { await sendFloor(known.current, row, allowed); onSent(row.id) }
      if (text && !size.current.sent) {
        await workflowRequest(`/projects/${known.current}/messages`, { method: 'POST', body: { body: `Size of the place: ${text}`, request_id: size.current.id } })
        size.current.sent = true
      }
      return known.current
    } catch (problem) {
      if (problem.status === 401) window.location.replace('#/signin?reason=session-expired')
      setFailure(problem)
      return null
    } finally { setBusy(false) }
  }, [])
  return { busy, failure, projectId, send }
}
