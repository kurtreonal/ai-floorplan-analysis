import { useEffect, useState } from 'react'
import { displayUnit } from '../../utils/displayUnits.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { bidLines } from '../estimation/bidLines.js'
import { PDFExportButton } from '../estimation/PDFExportButton.jsx'
// Captured documents from before panel audit A-14 stored metres as "9.6000".
const quantity=value=>new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(Number(value))
const money=(value,currency)=>value==null?'Not priced':new Intl.NumberFormat(undefined,{style:'currency',currency:currency || 'PHP'}).format(Number(value))

// bidUrl: the bid summary for this reader (T3.4b). Clients get it once the finalized bid's
// quotation is published; Admins also see a non-binding preview before finalizing.
// decision: the Client's decision on this BOM, printed on both PDFs (T4.2). The buttons to
// decide are on the Client's own page, never here, because staff see this component too.
export function ApprovedClientBOM({estimate,project,projectId,bidUrl,decision}){
  const totals=estimate.totals || (estimate.currency && estimate.total!=null?{[estimate.currency]:estimate.total}:{})
  const [bid,setBid]=useState(null)
  useEffect(()=>{
    if(!bidUrl)return
    const c=new AbortController()
    workflowRequest(bidUrl,{signal:c.signal}).then(setBid).catch(()=>{})  // optional extra; the BOM still shows
    return ()=>c.abort()
  },[bidUrl])
  const lines=bidLines(bid)
  return <section className="workflow-panel"><h2>{estimate.kind==='approved_bom'?'Approved project BOM':'Approved estimate'}</h2>
    <PDFExportButton project={project} projectId={projectId} estimate={estimate} decision={decision} subject="Approved project bill of materials"/>
    <PDFExportButton project={project} projectId={projectId} estimate={estimate} bid={bid} decision={decision} subject="Approved project cost estimate" label="Export cost estimate PDF"/>
    <p>{estimate.estimated?'Estimated total':'Captured quantities and prices'}{estimate.incomplete?' · Some items need measurements or prices.':''}</p>
    <div className="studio-table-scroll"><table className="studio-project-table"><thead><tr><th>Category</th><th>Product / brand</th><th>Quantity</th><th>Unit price</th><th>Cost</th></tr></thead><tbody>{estimate.items.map((item,index)=>{
      const shared=Number(item.quantity)===0 && item.cost!=null && Number(item.cost)===0
      return <tr key={index}><td>{item.category || 'Material'}</td><th scope="row">{item.name}{item.brand && <small>{item.brand}</small>}{item.item_number && <small>{item.item_number}</small>}</th><td>{item.quantity==null?'Not measured':shared?'—':`${quantity(item.quantity)} ${displayUnit(item.unit)}`}</td><td>{money(item.unit_price,item.currency || estimate.currency)}</td><td>{shared?'Included in shared purchase':money(item.cost,item.currency || estimate.currency)}</td></tr>
    })}</tbody><tfoot>{Object.entries(totals).map(([currency,total])=><tr key={currency}><th colSpan={4}>{estimate.incomplete?'Priced subtotal':estimate.estimated?'Estimated total':'Total'} ({currency})</th><td>{money(total,currency)}</td></tr>)}{!Object.keys(totals).length && <tr><th colSpan={4}>Total</th><td>Not priced yet</td></tr>}</tfoot></table></div>
    {lines?.binding && <table className="studio-project-table bid-lines" aria-label="Final bid"><tbody>{lines.lines.map(([label,amount])=><tr key={label}><th scope="row">{label}</th><td>{money(amount,lines.currency)}</td></tr>)}</tbody><tfoot><tr><th scope="row">Final bid total</th><td>{money(lines.total,lines.currency)}</td></tr></tfoot></table>}
    {lines && !lines.binding && <p className="client-muted bid-preview">{lines.note}</p>}
  </section>
}
