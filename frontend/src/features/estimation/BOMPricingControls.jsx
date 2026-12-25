import { useState } from 'react'
import { Button } from '../../components/ui/button.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'

/** What the uploaded client prices did, and how to take them away again. */
export function BOMPricingControls({model:m}) {
  const result=m.result,skipped=result ? [...result.skipped_rows,...result.skipped] : [],lists=m.imports?.length || 0,one=lists===1
  const [asking,setAsking]=useState(false)
  return <div className="mt-3 flex flex-col items-start gap-1 text-[15px] empty:hidden">
    {lists>0 && <div className="flex flex-wrap items-center gap-x-3"><span>{one ? 'The client’s price list is in use.':`${lists} price lists of the client are in use.`}</span><Button id="client-prices-remove" variant="link" className="px-0" disabled={m.locked} onClick={()=>setAsking(true)}>{one ? 'Remove it':'Remove them'}</Button></div>}
    {m.busy && <p role="status" className="m-0">{m.removing ? 'Removing the client’s prices…':'Adding the client’s prices…'}</p>}
    {m.error && !(asking && m.removing) && <p role="alert" className="m-0 text-destructive">{m.error}</p>}
    {asking && <ConfirmDialog title={one ? 'Remove the client’s price list?':'Remove the client’s price lists?'} description="This project goes back to VED’s own prices. Prices that were set by hand stay, and so do saved estimates." confirm={one ? 'Remove the list':'Remove the lists'} variant="destructive" busy={m.busy} error={m.removing ? m.error:undefined} returnTo={['client-prices-remove','client-prices-add']} onConfirm={async()=>{if(await m.remove())setAsking(false)}} onClose={()=>setAsking(false)}/>}
    {m.uncertain && <Button disabled={m.busy} onClick={m.retry}>Try the upload again</Button>}
    {result && <p role="status" className="m-0">{result.applied ? `${result.applied} ${result.applied===1 ? 'item now has':'items now have'} the client’s price.`:'No price from the file fits this plan.'}{skipped.length ? ` ${skipped.length} ${skipped.length===1 ? 'row or item was':'rows or items were'} not matched.`:''}</p>}
  </div>
}
