import { useEffect, useRef, useState } from 'react'
import { importMaterialPrices } from '../../api/materialPrices.js'
import { Badge } from '../../components/ui/badge.jsx'
import { Checkbox } from '../../components/ui/checkbox.jsx'
import { ChosenFile, FilePick } from '../../components/ui/file-pick.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { ListSearch, ShowMore } from '../../components/ui/list-search.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { SidePanel } from '../../components/ui/side-panel.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableName, TableRow } from '../../components/ui/table.jsx'
import { matches } from '../../lib/matches.js'
import { orderList, orderNamed } from '../../utils/listOrder.js'
import { count, CURRENCIES, price } from './catalogWords.js'

const PAGE = 50
const all = rows => Object.fromEntries(rows.map(row => [row.row_id, row.version]))
const same = (row, currency) => row.current_price !== null && row.current_currency === currency && Number(row.current_price) === Number(row.unit_price)

/** Reads an Excel file, shows every price in it, and saves the ones that stay ticked. */
export function AdminMaterialImport({ returnTo, onSaved, onClose }) {
  const [file, setFile] = useState(null), [preview, setPreview] = useState(null), [currency, setCurrency] = useState('PHP')
  const [chosen, setChosen] = useState({}), [typed, setTyped] = useState(''), [limit, setLimit] = useState(PAGE)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const request = useRef(null)
  useEffect(() => () => request.current?.abort(), [])

  const ready = preview ? orderNamed(preview.rows.filter(row => row.eligible)) : []
  const skipped = preview ? [...preview.rows.filter(row => !row.eligible).map(row => ({ id: row.row_id, text: `${row.name}: ${row.reason}` })), ...preview.issues.map(row => ({ id: row.row_id, text: row.reason }))] : []
  const found = ready.filter(row => matches({ label: row.name, description: row.code }, typed))
  const number = Object.keys(chosen).length

  function pick(chosenFile, problem) { setFile(chosenFile); setPreview(null); setChosen({}); setTyped(''); setLimit(PAGE); setError(problem) }
  async function send() {
    if (!file) { setError('Choose a file first.'); return }
    if (preview && !number) { setError('Choose at least one price.'); return }
    const controller = request.current = new AbortController()
    setBusy(true); setError('')
    try {
      const result = await importMaterialPrices(file, preview && { file_sha256: preview.file_sha256, currency, expected_versions: chosen, confirmed: true }, { signal: controller.signal })
      if (controller.signal.aborted) return
      if (preview) { onSaved(result); return }
      setPreview(result); setChosen(all(result.rows.filter(row => row.eligible)))
    } catch (failure) {
      if (controller.signal.aborted) return
      // Nobody knows whether a save that failed went through, so the file is read again first.
      setError(preview ? `${failure.message} Check the file again before you save.` : failure.message)
      setPreview(null); setChosen({})
    }
    setBusy(false)
  }
  const tick = (row, on) => setChosen(current => { const next = { ...current }; if (on) next[row.row_id] = row.version; else delete next[row.row_id]; return next })

  return <SidePanel title="Import prices from Excel" description="You check every price before it is saved." className={preview ? 'w-[min(960px,100vw)]' : 'w-[min(560px,100vw)]'} submit={preview ? `Save ${count(number, 'price', 'prices')}` : 'Check the file'} busy={busy} busyText={preview ? 'Saving…' : 'Reading the file…'} error={error} dirty={Boolean(preview)} returnTo={returnTo} onSubmit={send} onClose={onClose}>
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2"><FilePick label="Excel file with prices" file={file} accept=".xlsx" check={one => /\.xlsx$/i.test(one.name) ? '' : 'Choose an .xlsx file.'} disabled={busy} onPick={pick}/><ChosenFile file={file} none="An .xlsx file"/></div>
    {preview && <div className="flex animate-in flex-col gap-5 duration-200 fade-in-0">
      <p className="m-0">{count(ready.length, 'price', 'prices')} can be saved: {ready.filter(row => row.current_price === null).length} new and {ready.filter(row => row.current_price !== null && !same(row, currency)).length} changed. Estimates you already saved keep their old prices.</p>
      <FormField label="Prices in this file are in" className="max-w-70">{props => <NativeSelect value={currency} disabled={busy} onChange={event => setCurrency(event.target.value)} {...props}>{CURRENCIES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</NativeSelect>}</FormField>
      {ready.length > 0 && <div>
        <ListSearch id="import-search" placeholder="Name or code" value={typed} onChange={text => { setTyped(text); setLimit(PAGE) }} count={`${number} of ${ready.length} chosen`}/>
        <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 font-semibold"><Checkbox checked={number === ready.length} disabled={busy} onChange={event => setChosen(event.target.checked ? all(ready) : {})}/>Use every price</label>
        <div className="@container"><Table className="table-fixed"><caption className="sr-only">Prices in the file</caption>
          <TableHeader><TableRow><TableHead className="w-13">Use</TableHead><TableHead>Material</TableHead><TableHead className="w-24 @max-[640px]:hidden">Sold by</TableHead><TableHead className="w-32 text-right @max-[640px]:hidden">Now</TableHead><TableHead className="w-32 text-right">New</TableHead></TableRow></TableHeader>
          <TableBody>{found.slice(0, limit).map(row => <TableRow key={row.row_id}>
            <TableCell><Checkbox aria-label={`Use the price of ${row.name}`} disabled={busy} checked={row.row_id in chosen} onChange={event => tick(row, event.target.checked)}/></TableCell>
            <TableName>{row.name}<span className="block text-[15px] font-normal text-muted-foreground">{row.code}<span className="hidden @max-[640px]:inline">, {row.unit}{row.current_price !== null && `, now ${price(row.current_price, row.current_currency)}`}</span></span></TableName>
            <TableCell className="@max-[640px]:hidden">{row.unit}</TableCell>
            <TableCell className="text-right @max-[640px]:hidden">{row.current_price === null ? <Badge variant="warning">No price</Badge> : price(row.current_price, row.current_currency)}</TableCell>
            <TableCell className="text-right">{same(row, currency) ? <span className="text-muted-foreground">No change</span> : <strong className="font-semibold">{price(row.unit_price, currency)}</strong>}</TableCell>
          </TableRow>)}</TableBody>
        </Table></div>
        {!found.length && <p className="m-0 py-3 text-muted-foreground">Nothing matches “{typed}”.</p>}
        <ShowMore left={found.length - limit} step={PAGE} onMore={() => setLimit(limit + PAGE)}/>
      </div>}
      {skipped.length > 0 && <details className="group"><summary className="flex min-h-11 w-fit cursor-pointer items-center font-semibold underline underline-offset-3">{count(skipped.length, 'line is', 'lines are')} skipped</summary><ul className="m-0 list-none p-0">{orderList(skipped, row => row.id).map(row => <li key={row.id} className="border-t border-border py-2.5 wrap-anywhere"><span className="block text-[15px] text-muted-foreground">{row.id}</span>{row.text}</li>)}</ul></details>}
    </div>}
  </SidePanel>
}
