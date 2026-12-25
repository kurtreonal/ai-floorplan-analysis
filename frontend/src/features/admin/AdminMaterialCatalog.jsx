import { useState } from 'react'
import { legendSearchText } from '../../api/legendChoices.js'
import { adminMaterialCatalog } from '../../api/materialPrices.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Badge } from '../../components/ui/badge.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { ListSearch, ShowMore } from '../../components/ui/list-search.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { HeadingActions } from '../../components/ui/page-heading.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableName, TableRow } from '../../components/ui/table.jsx'
import { matches } from '../../lib/matches.js'
import { useLoaded } from '../../lib/useLoaded.js'
import { getAdminHref } from '../../routes/projectRoutes.js'
import { compareLabels } from '../../utils/listOrder.js'
import { AdminMaterialImport } from './AdminMaterialImport.jsx'
import { count, price } from './catalogWords.js'
import { MaterialPanel } from './MaterialPanel.jsx'
import { PricePanel } from './PricePanel.jsx'

const PAGE = 40
const load = signal => adminMaterialCatalog({ signal })
const lacksPrice = row => row.is_active && row.unit_price === null

/** Every material VED buys, and what it costs. */
export function AdminMaterialCatalog() {
  const { data: rows, state, retry, reload } = useLoaded(load)
  const [typed, setTyped] = useState(''), [category, setCategory] = useState(''), [gaps, setGaps] = useState(false), [limit, setLimit] = useState(PAGE)
  const [act, setAct] = useState(null), [note, setNote] = useState(null) // act: { what: price | add | import, id }
  const filter = (set, value) => { set(value); setLimit(PAGE) }

  if (state === 'loading') return <Loading label="Loading the materials…" rows={6}/>
  if (state === 'error') return <Empty role="alert"><EmptyTitle>The materials did not load</EmptyTitle><EmptyDescription>VED could not get the prices.</EmptyDescription><Button variant="outline" onClick={retry}>Try again</Button></Empty>

  const categories = [...new Set(rows.map(row => row.category))].sort(compareLabels), without = rows.filter(lacksPrice).length
  // In this search, "receptacle" and "socket" find outlets too.
  const found = rows.filter(row => (!gaps || lacksPrice(row)) && (!category || row.category === category) && matches({ label: legendSearchText(`${row.name} ${row.code} ${row.category}`) }, legendSearchText(typed)))
  const all = () => { setTyped(''); setCategory(''); setGaps(false); setLimit(PAGE) }
  const open = (what, id) => { setNote(null); setAct({ what, id }) }
  const close = () => setAct(null)
  const material = act?.what === 'price' && rows.find(row => row.id === act.id)

  async function saved(row) { await reload(); setAct(null); setNote({ id: row.id, text: `Saved the price of ${row.name}. Estimates you already saved keep their old price.` }) }
  async function added(row) { await reload(); setAct(null); all(); setTyped(row.code); setNote({ id: row.id, text: `${row.name} was added. To use it on plans, add it to an assembly or a wire pair.` }) }
  async function imported({ created, updated, unchanged }) {
    await reload(); setAct(null)
    setNote({ text: `${count(created, 'new material', 'new materials')}, ${count(updated, 'price changed', 'prices changed')}, ${unchanged} stayed the same. Estimates you already saved keep their old prices.` })
  }

  return <div className="animate-in duration-200 fade-in-0">
    <HeadingActions><Button id="price-import" variant="outline" onClick={() => open('import')}><Icon name="upload"/>Import from Excel</Button><Button id="price-add" onClick={() => open('add')}><Icon name="plus"/>Add a material</Button></HeadingActions>
    <div className="flex flex-col gap-3 not-empty:mb-5">
      {without > 0 && <Alert variant="warning"><div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2"><span><strong className="block font-semibold">{count(without, 'material has', 'materials have')} no price.</strong>Estimates leave {without === 1 ? 'it' : 'them'} out until you add one.</span><Button variant="outline" aria-pressed={gaps} onClick={() => filter(setGaps, !gaps)}>{gaps ? 'Show all materials' : without === 1 ? 'Show it' : 'Show them'}</Button></div></Alert>}
      {note && <Alert variant="success">{note.text}</Alert>}
    </div>
    {!rows.length ? <Empty><EmptyTitle>No materials yet</EmptyTitle><EmptyDescription className="mb-0">Import your price list from Excel, or add the first material.</EmptyDescription></Empty> : <>
      <ListSearch id="price-search" placeholder="Name or code" value={typed} onChange={text => filter(setTyped, text)} count={found.length === rows.length ? count(rows.length, 'material', 'materials') : `${found.length} of ${count(rows.length, 'material', 'materials')}`}>
        <FormField label="Category" className="w-70 max-w-full phone:w-full">{props => <NativeSelect value={category} onChange={event => filter(setCategory, event.target.value)} {...props}><option value="">All categories</option>{categories.map(name => <option key={name}>{name}</option>)}</NativeSelect>}</FormField>
      </ListSearch>
      {!found.length ? <Empty><EmptyTitle>No material matches</EmptyTitle><EmptyDescription>Try another word or category.</EmptyDescription><Button variant="outline" onClick={all}>Show all materials</Button></Empty> : <div className="@container"><Table className="table-fixed">
        <caption className="sr-only">Materials and their prices</caption>
        <TableHeader><TableRow><TableHead>Material</TableHead><TableHead className="w-[15%] @max-[760px]:hidden">Code</TableHead><TableHead className="w-[17%] @max-[760px]:hidden">Category</TableHead><TableHead className="w-[9%] @max-[760px]:hidden">Sold by</TableHead><TableHead className="w-[14%] text-right @max-[760px]:w-28 @max-[500px]:hidden">Price</TableHead><TableHead className="w-32 @max-[760px]:w-25"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
        <TableBody>{found.slice(0, limit).map(row => <TableRow key={row.id} className={note?.id === row.id ? 'animate-lit' : undefined}>
          <TableName>{row.name}<span className="hidden text-[15px] font-normal text-muted-foreground @max-[760px]:block">{row.code}, {row.unit}</span><span className="hidden font-normal @max-[500px]:block">{row.unit_price === null ? 'No price' : price(row.unit_price, row.currency)}</span></TableName>
          <TableCell className="wrap-anywhere @max-[760px]:hidden">{row.code}</TableCell><TableCell className="wrap-anywhere @max-[760px]:hidden">{row.category}</TableCell><TableCell className="@max-[760px]:hidden">{row.unit}</TableCell>
          <TableCell className="text-right @max-[500px]:hidden">{row.unit_price === null ? <Badge variant="warning">No price</Badge> : price(row.unit_price, row.currency)}</TableCell>
          <TableCell className="text-right">{!row.is_active ? <span className="text-muted-foreground">Not in use</span> : row.is_assembly ? <Button asChild variant="ghost" className="px-2 underline underline-offset-3"><a href={getAdminHref('assemblies')} aria-label={`Edit the parts of ${row.name}`}>Edit parts</a></Button>
            : <Button id={`price-${row.id}`} variant="ghost" className="px-2 underline underline-offset-3" aria-label={`${row.unit_price === null ? 'Add the price of' : 'Change the price of'} ${row.name}`} onClick={() => open('price', row.id)}>{row.unit_price === null ? 'Add price' : 'Change'}</Button>}</TableCell>
        </TableRow>)}</TableBody>
      </Table></div>}
      <ShowMore left={found.length - limit} step={PAGE} onMore={() => setLimit(limit + PAGE)}/>
    </>}
    {material && <PricePanel material={material} returnTo={[`price-${material.id}`, 'price-search']} onSaved={saved} onNewer={reload} onClose={close}/>}
    {act?.what === 'add' && <MaterialPanel categories={categories} returnTo="price-add" onAdded={added} onClose={close}/>}
    {act?.what === 'import' && <AdminMaterialImport returnTo="price-import" onSaved={imported} onClose={close}/>}
  </div>
}
