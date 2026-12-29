import { useEffect, useState } from 'react'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { bidLines } from '../estimation/bidLines.js'
import { PDFExportButton } from '../estimation/PDFExportButton.jsx'
import { CostTable, MaterialTable } from './ClientCosts.jsx'
import { money, onDay } from './projectSteps.js'
import { WIRE_COUNT_CHECK } from '../admin/catalogWords.js'

/** What the Client sees, for the Designer and the Admin: the approved list and, once there is one, the final bid.
 *  bidUrl: the bid summary for this reader (T3.4b). The Admin also gets the amounts that are not final yet.
 *  decision: the Client's decision on this list, printed on both PDFs (T4.2). */
export function ApprovedClientBOM({ estimate, project, projectId, publishedAt, bidUrl, decision }) {
  const [bid, setBid] = useState(null)
  useEffect(() => {
    if (!bidUrl) return undefined
    const controller = new AbortController()
    workflowRequest(bidUrl, { signal: controller.signal }).then(setBid).catch(() => {})  // An extra: the list shows without it.
    return () => controller.abort()
  }, [bidUrl])
  const lines = bidLines(bid)
  return <section aria-labelledby="client-list-title">
    <h2 id="client-list-title" className="m-0 text-[22px] leading-tight font-semibold tracking-[-.01em]">What the Client sees</h2>
    <p className="mt-1.5 mb-0 leading-normal text-muted-foreground">The list from the plan that was approved{publishedAt ? ` ${onDay(publishedAt)}` : ''}. Later changes to the plans don’t change it until an Admin approves again.</p>
    <div className="mt-3 grid items-start gap-x-14 gap-y-7 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="min-w-0"><MaterialTable estimate={estimate} label="What the Client sees"/>
        {estimate.incomplete && <p className="mt-3.5 mb-0 leading-normal">Some items still need measurements or prices, so the total can change.</p>}
        {estimate.conduit_fill_estimated && <p className="mt-3.5 mb-0 leading-normal">The number of wires in one conduit is an estimate. {WIRE_COUNT_CHECK}</p>}
      </div>
      <div className="grid min-w-0 gap-5">
        {lines?.binding && <CostTable label="Final bid" heads={['Final bid', 'Amount']} rows={lines.lines.map(([name, value]) => ({ key: name, name, value: money(value, lines.currency) }))} foot={[{ name: 'Final bid total', value: money(lines.total, lines.currency), total: true }]}/>}
        {lines && !lines.binding && <p className="m-0 rounded-lg bg-muted px-5 py-4 leading-normal">{lines.note}</p>}
        <div className="flex flex-wrap gap-3">
          <PDFExportButton project={project} projectId={projectId} estimate={estimate} decision={decision} subject="Approved project bill of materials"/>
          <PDFExportButton project={project} projectId={projectId} estimate={estimate} bid={bid} decision={decision} subject="Approved project cost estimate" label="Download the costs as PDF"/>
        </div>
      </div>
    </div>
  </section>
}
