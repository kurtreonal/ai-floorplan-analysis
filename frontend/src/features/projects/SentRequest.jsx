import { useState } from 'react'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { DetailsList } from './DetailsList.jsx'
import { PartHeading } from './PartHeading.jsx'
import { requestDetails } from './projectWords.js'
import { FloorFiles } from './RequestFields.jsx'
import { checkFloors, useRequestSend } from './requestParts.js'
import { SentFiles } from './SentFiles.jsx'
import { WhatHappensNext } from './WhatHappensNext.jsx'

/** Floor plans that come after the request, until a designer is assigned. */
function AddFloorPlans({ projectId, allowed, floors, onSent }) {
  const [rows, setRows] = useState([]), [tried, setTried] = useState(false)
  const { busy, failure, send } = useRequestSend(), wrong = checkFloors(rows, allowed)
  async function submit(event) {
    event.preventDefault()
    setTried(true)
    if (busy || Object.keys(wrong).length) return
    if (await send({ request: async () => projectId, rows, allowed, onSent: id => setRows(current => current.map(row => row.id === id ? { ...row, sent: true } : row)) })) {
      await onSent(rows.length === 1 ? 'Your floor plan was sent to VED.' : 'Your floor plans were sent to VED.')
      setRows([]); setTried(false)
    }
  }
  return <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-4">
    <FloorFiles rows={rows} setRows={setRows} allowed={allowed} floors={floors} errors={tried ? wrong : {}} disabled={busy} needed={false}/>
    {failure && <Alert variant="destructive">{failure.message}</Alert>}
    {rows.length > 0 && <Button type="submit" variant="secondary" className="w-fit phone:w-full" aria-disabled={busy || undefined}>{busy ? 'Sending…' : rows.length === 1 ? 'Send the floor plan' : 'Send the floor plans'}</Button>}
  </form>
}

/** A request that VED has: what the Client wrote, its files, and room for more of them. */
export function SentRequest({ project, request, floors, onSent }) {
  const has = floors.some(floor => floor.plans.length)
  const details = <section aria-labelledby="sent-title" className="min-w-0"><PartHeading id="sent-title" title="What you sent"/><DetailsList items={requestDetails(request)}/></section>
  const files = <section aria-labelledby="files-title" className="min-w-0"><PartHeading id="files-title" title="Floor plans"/>
    {has ? <div className="mt-2.5"><SentFiles floors={floors}/></div> : <p className="mt-1.5 mb-0 text-muted-foreground">VED has no floor plan yet.</p>}
    <AddFloorPlans projectId={project.id} allowed={project.allowed_layout_types} floors={floors} onSent={onSent}/>
  </section>
  return <div className="grid grid-cols-2 items-start gap-x-14 gap-y-9 max-[1080px]:grid-cols-1">
    {project.workflow_stage === 'submitted' ? <><div className="flex min-w-0 flex-col gap-8">{details}{files}</div><WhatHappensNext/></> : <>{details}{files}</>}
  </div>
}
