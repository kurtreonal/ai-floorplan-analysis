import { useState } from 'react'
import { groupLegendChoices, legendDescription, legendSearchText } from '../../api/legendChoices.js'
import { adminAssemblies, adminMaterialCatalog, downloadAssemblyPriceList } from '../../api/materialPrices.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Badge } from '../../components/ui/badge.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { ListSearch, ShowMore } from '../../components/ui/list-search.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { HeadingActions } from '../../components/ui/page-heading.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableName, TableRow } from '../../components/ui/table.jsx'
import { matches } from '../../lib/matches.js'
import { useLoaded } from '../../lib/useLoaded.js'
import { useSend } from '../../lib/useSend.js'
import { saveFile } from '../../lib/saveFile.js'
import { orderNamed } from '../../utils/listOrder.js'
import { GAPS, partsText } from './assemblies.js'
import { AssemblyPanel } from './AssemblyPanel.jsx'
import { count, price } from './catalogWords.js'
import { materialOptions } from './materialOptions.js'

const PAGE = 40
const load = async signal => { const [record, materials] = await Promise.all([adminAssemblies(null, null, { signal }), adminMaterialCatalog({ signal })]); return { record, materials } }

/** Devices on the symbol list whose cost is not complete, each with the assembly that would fix it. */
function GapTable({ gaps, assemblies, writable, onAdd, onEdit }) {
  const [picked, setPicked] = useState({})
  return <div className="@container"><Table className="table-fixed"><caption className="sr-only">Devices without a complete cost</caption>
    <TableHeader><TableRow><TableHead>Device</TableHead><TableHead className="w-[22%] @max-[640px]:hidden">What is missing</TableHead><TableHead className="w-[40%] @max-[640px]:w-[46%]"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
    <TableBody>{gaps.map(gap => {
      const name = legendDescription(gap.name), fits = assemblies.filter(one => gap.compatible_material_ids.includes(one.material_id))
      const choice = fits.find(one => String(one.material_id) === picked[gap.id]) || fits[0]
      return <TableRow key={gap.id}>
        <TableName>{name}<span className="mt-0.5 hidden text-[15px] font-normal text-muted-foreground @max-[640px]:block">{GAPS[gap.reason]}</span></TableName>
        <TableCell className="@max-[640px]:hidden">{GAPS[gap.reason]}</TableCell>
        <TableCell><div className="flex flex-wrap items-center justify-end gap-2.5">
          {fits.length > 1 && <div className="min-w-40 flex-1"><NativeSelect aria-label={`Assembly for ${name}`} value={choice.material_id} onChange={event => setPicked({ ...picked, [gap.id]: event.target.value })}>{fits.map(one => <option key={one.material_id} value={one.material_id}>{one.name}, {one.brand}</option>)}</NativeSelect></div>}
          <Button id={`gap-${gap.id}`} variant="outline" disabled={!writable} aria-label={choice ? `Edit the assembly for ${name}` : `Add an assembly for ${name}`} onClick={() => choice ? onEdit(choice, `gap-${gap.id}`) : onAdd(gap, `gap-${gap.id}`)}>{choice ? 'Edit parts' : 'Add an assembly'}</Button>
        </div></TableCell>
      </TableRow>
    })}</TableBody></Table></div>
}

/** Every complete device VED can price, and what it is made of. */
export function AdminAssemblies() {
  const { data, state, retry, reload } = useLoaded(load)
  const [typed, setTyped] = useState(''), [limit, setLimit] = useState(PAGE), [showGaps, setShowGaps] = useState(false)
  const [act, setAct] = useState(null), [note, setNote] = useState(null) // act: { assembly, gap, from }, from is the button that opened it
  const file = useSend()

  if (state === 'loading') return <Loading label="Loading the assemblies…" rows={6}/>
  if (state === 'error') return <Empty role="alert"><EmptyTitle>The assemblies did not load</EmptyTitle><EmptyDescription>VED could not get them.</EmptyDescription><Button variant="outline" onClick={retry}>Try again</Button></Empty>

  const { writable, assemblies, name_examples: examples = {}, price_gaps = [] } = data.record
  const names = new Map(data.materials.map(row => [row.id, row.name]))
  const gaps = groupLegendChoices(price_gaps.map(gap => ({ ...gap, id: gap.legend_id, is_active: true })))
  const rows = orderNamed(assemblies).map(one => ({ ...one, parts: partsText(one.components, names) }))
  const found = rows.filter(row => matches({ label: legendSearchText(`${row.name} ${row.brand} ${row.code} ${row.parts}`) }, legendSearchText(typed)))
  // A part keeps its place in an assembly when it lost its price, so it stays in that list of choices.
  const partChoices = assembly => materialOptions(data.materials.filter(row => assembly?.components.some(part => part.material_id === row.id) || row.is_active && !row.is_assembly && ['piece', 'unit', 'set'].includes(row.unit) && row.unit_price !== null), true)
  const open = next => { setNote(null); file.setError(''); setAct(next) }
  async function saved(record, name) {
    await reload(); setAct(null)
    setNote({ id: record.assemblies.find(one => one.name === name)?.material_id, text: `Saved ${name}. Estimates you already saved do not change.` })
  }

  return <div className="animate-in duration-200 fade-in-0">
    <HeadingActions><Button id="assembly-add" disabled={!writable} onClick={() => open({ from: 'assembly-add' })}><Icon name="plus"/>Add an assembly</Button></HeadingActions>
    <p className="mt-0 mb-5 max-w-[68ch] leading-normal">An assembly is one complete device made of priced parts. Estimates use it when a designer places that device.</p>
    <div className="flex flex-col gap-3 not-empty:mb-5">
      {!writable && <Alert variant="warning">Assemblies can’t be changed now, because the database is not set up for them.</Alert>}
      {gaps.length > 0 && <Alert variant="warning"><div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2"><span><strong className="block font-semibold">{count(gaps.length, 'device on the symbol list has', 'devices on the symbol list have')} no complete cost.</strong>Add the assembly or the price that is missing.</span><Button variant="outline" aria-pressed={showGaps} onClick={() => setShowGaps(!showGaps)}>{showGaps ? 'Show all assemblies' : gaps.length === 1 ? 'Show it' : 'Show them'}</Button></div></Alert>}
      {note && <Alert variant="success">{note.text}</Alert>}
      {file.error && <Alert variant="destructive">{file.error}</Alert>}
    </div>
    {showGaps && gaps.length > 0 ? <GapTable gaps={gaps} assemblies={assemblies} writable={writable} onAdd={(gap, from) => open({ gap, from })} onEdit={(assembly, from) => open({ assembly, from })}/>
      : !rows.length ? <Empty><EmptyTitle>No assemblies yet</EmptyTitle><EmptyDescription className="mb-0">Add the first one from the parts in your price list.</EmptyDescription></Empty> : <>
        <ListSearch id="assembly-search" placeholder="Device or part" value={typed} onChange={text => { setTyped(text); setLimit(PAGE) }} count={found.length === rows.length ? count(rows.length, 'assembly', 'assemblies') : `${found.length} of ${count(rows.length, 'assembly', 'assemblies')}`}
          end={<Button variant="outline" disabled={file.busy} onClick={() => file.run(async () => saveFile(await downloadAssemblyPriceList(), 'VED-Device-Price-List.csv'))}>{file.busy ? 'Getting the list…' : 'Download the price list'}</Button>}/>
        {!found.length ? <Empty><EmptyTitle>No assembly matches</EmptyTitle><EmptyDescription>Try another word.</EmptyDescription><Button variant="outline" onClick={() => setTyped('')}>Show all assemblies</Button></Empty> : <div className="@container"><Table className="table-fixed">
          <caption className="sr-only">Assemblies and their parts</caption>
          <TableHeader><TableRow><TableHead>Device</TableHead><TableHead className="w-[42%] @max-[760px]:hidden">Parts</TableHead><TableHead className="w-[15%] text-right @max-[760px]:w-34 @max-[500px]:hidden">Price for one</TableHead><TableHead className="w-32 @max-[760px]:w-25"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
          <TableBody>{found.slice(0, limit).map(row => <TableRow key={row.material_id} className={note?.id === row.material_id ? 'animate-lit' : undefined}>
            <TableName>{row.name}<span className="block text-[15px] font-normal text-muted-foreground">{row.brand}{row.is_default && ', standard for this device'}</span><span className="hidden font-normal @max-[500px]:block">{row.unit_price === null ? 'A part has no price' : `${price(row.unit_price, row.currency)} for one`}</span></TableName>
            <TableCell className="pr-4 wrap-anywhere @max-[760px]:hidden"><span className="line-clamp-2">{row.parts}</span></TableCell>
            <TableCell className="text-right @max-[500px]:hidden">{row.unit_price === null ? <Badge variant="warning" className="whitespace-normal">Part has no price</Badge> : price(row.unit_price, row.currency)}</TableCell>
            <TableCell className="text-right"><Button id={`assembly-${row.material_id}`} variant="ghost" className="px-2 underline underline-offset-3" disabled={!writable} aria-label={`Edit the parts of ${row.name}`} onClick={() => open({ assembly: row, from: `assembly-${row.material_id}` })}>Edit parts</Button></TableCell>
          </TableRow>)}</TableBody>
        </Table></div>}
        <ShowMore left={found.length - limit} step={PAGE} onMore={() => setLimit(limit + PAGE)}/>
      </>}
    {act && <AssemblyPanel assembly={act.assembly} gap={act.gap} materials={partChoices(act.assembly)} examples={examples} returnTo={[act.from, 'assembly-search', 'assembly-add']} onSaved={saved} onClose={() => setAct(null)}/>}
  </div>
}
