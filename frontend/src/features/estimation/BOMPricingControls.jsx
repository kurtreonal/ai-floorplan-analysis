import { Button } from '../../components/ui/button.jsx'

/** What the uploaded client prices did, and how to take them away again. */
export function BOMPricingControls({model:m}) {
  const result=m.result,skipped=result ? [...result.skipped_rows,...result.skipped] : [],lists=m.imports?.length || 0
  return <div className="mt-3 flex flex-col items-start gap-1 text-[15px] empty:hidden">
    {lists>0 && <div className="flex flex-wrap items-center gap-x-3"><span>{lists===1 ? 'The client’s price list is in use.':`${lists} price lists of the client are in use.`}</span><Button variant="link" className="px-0" disabled={m.locked} onClick={m.remove}>{lists===1 ? 'Remove it':'Remove them'}</Button></div>}
    {m.busy && <p role="status" className="m-0">Adding the client’s prices…</p>}
    {m.error && <p role="alert" className="m-0 text-destructive">{m.error}</p>}
    {m.uncertain && <Button disabled={m.busy} onClick={m.retry}>Try the upload again</Button>}
    {result && <p role="status" className="m-0">{result.applied ? `${result.applied} ${result.applied===1 ? 'item now has':'items now have'} the client’s price.`:'No price from the file fits this plan.'}{skipped.length ? ` ${skipped.length} ${skipped.length===1 ? 'row or item was':'rows or items were'} not matched.`:''}</p>}
  </div>
}
