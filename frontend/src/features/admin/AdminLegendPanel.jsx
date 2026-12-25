import { useState } from 'react'
import { importApprovedPdfLegends, importTrainedLegends, listAdminLegends, listLegendReferenceImages, setLegendAvailability } from '../../api/adminLegends.js'
import { groupLegendChoices, legendDescription, legendSearchText } from '../../api/legendChoices.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Badge } from '../../components/ui/badge.jsx'
import { Button } from '../../components/ui/button.jsx'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../components/ui/dropdown-menu.jsx'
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
import { useSend } from '../../lib/useSend.js'
import { useLegendArtwork } from '../detection-review/legendArtwork.js'
import { count } from './catalogWords.js'
import { LegendPanel } from './LegendPanel.jsx'

const PAGE = 40
// Without the PEC pictures the page still works: a picture can be uploaded.
const load = async signal => { const [legends, references] = await Promise.all([listAdminLegends({ signal }), listLegendReferenceImages({ signal }).catch(() => [])]); return { legends, references } }
const SHOW = [['active', 'In use'], ['inactive', 'Turned off'], ['all', 'All symbols']]

function Picture({ id }) {
  const { image, status } = useLegendArtwork(id)
  // Symbols are drawn in black, so they stand on white in both themes.
  return image ? <span className="flex size-12 items-center justify-center rounded-md border border-border bg-white p-1.5"><img src={image.src} alt="" className="max-h-full max-w-full"/></span>
    : <span className="text-[15px] text-muted-foreground">{status === 'loading' ? 'Loading…' : 'No picture'}</span>
}

/** The symbols a Designer can place on a plan. */
export function AdminLegendPanel() {
  const { data, state, retry, reload } = useLoaded(load)
  const [typed, setTyped] = useState(''), [show, setShow] = useState('active'), [limit, setLimit] = useState(PAGE)
  const [act, setAct] = useState(null), [note, setNote] = useState(null) // act: { legend }, without one it adds a symbol
  const { busy, error, setError, run } = useSend()

  if (state === 'loading') return <Loading label="Loading the symbols…" rows={6}/>
  if (state === 'error') return <Empty role="alert"><EmptyTitle>The symbols did not load</EmptyTitle><EmptyDescription>VED could not get the symbol legends.</EmptyDescription><Button variant="outline" onClick={retry}>Try again</Button></Empty>

  const groups = groupLegendChoices(data.legends, { combineInactive: true })
  const kind = groups.filter(group => show === 'all' || group.is_active === (show === 'active'))
  const found = kind.filter(group => matches({ label: legendSearchText(group.displayName) }, legendSearchText(typed)))
  const all = () => { setTyped(''); setShow('all'); setLimit(PAGE) }
  const open = legend => { setNote(null); setError(''); setAct({ legend }) }
  const turn = group => run(async () => {
    setNote(null)
    await setLegendAvailability(group.aliases.map(row => row.id), !group.is_active)
    await reload()
    setNote({ id: group.id, text: group.is_active ? `${group.displayName} is turned off. Designers no longer see it.` : `${group.displayName} is in use again.` })
    setTimeout(() => { if (!document.getElementById(`legend-${group.id}`)) document.getElementById('legend-search')?.focus() }) // Its line can leave the list.
  })
  const bring = (add, from) => run(async () => { setNote(null); await add(); await reload(); setNote({ text: `The symbols ${from} are in the list. Symbols you already had did not change.` }) })
  async function saved(legend) { await reload(); setAct(null); setNote({ id: legend.id, text: `Saved ${legendDescription(legend.name)}.` }) }

  return <div className="animate-in duration-200 fade-in-0">
    <HeadingActions><Button id="legend-add" onClick={() => open()}><Icon name="plus"/>Add a symbol</Button></HeadingActions>
    <p className="mt-0 mb-5 max-w-[68ch] leading-normal">These are the symbols designers can place on a plan. The ones you turn off are hidden from them.</p>
    <div className="flex flex-col gap-3 not-empty:mb-5">{note && <Alert variant="success">{note.text}</Alert>}{error && <Alert variant="destructive">{error}</Alert>}</div>
    <ListSearch id="legend-search" placeholder="Name of the device" value={typed} onChange={text => { setTyped(text); setLimit(PAGE) }} count={found.length === kind.length ? count(kind.length, 'symbol', 'symbols') : `${found.length} of ${count(kind.length, 'symbol', 'symbols')}`}
      end={<DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" disabled={busy}>{busy ? 'Working…' : 'Import'}<Icon name="down"/></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => bring(importTrainedLegends, 'from the trained software')}>From the trained software</DropdownMenuItem><DropdownMenuItem onSelect={() => bring(importApprovedPdfLegends, 'from the approved drawings')}>From approved drawings</DropdownMenuItem>
      </DropdownMenuContent></DropdownMenu>}>
      <FormField label="Show" className="w-50 max-w-full">{props => <NativeSelect value={show} onChange={event => { setShow(event.target.value); setLimit(PAGE) }} {...props}>{SHOW.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</NativeSelect>}</FormField>
    </ListSearch>
    {!groups.length ? <Empty><EmptyTitle>No symbols yet</EmptyTitle><EmptyDescription className="mb-0">Import them, or add the first one.</EmptyDescription></Empty>
      : !found.length ? <Empty><EmptyTitle>No symbol matches</EmptyTitle><EmptyDescription>Try another word.</EmptyDescription><Button variant="outline" onClick={all}>Show all symbols</Button></Empty> : <div className="@container"><Table className="table-fixed">
        <caption className="sr-only">Symbols and whether designers can use them</caption>
        <TableHeader><TableRow><TableHead className="w-[14%] @max-[640px]:w-18">Symbol</TableHead><TableHead>Device</TableHead><TableHead className="w-[18%] @max-[640px]:hidden">Status</TableHead><TableHead className="w-48 @max-[640px]:w-22"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
        <TableBody>{found.slice(0, limit).map(group => <TableRow key={group.id} className={note?.id === group.id ? 'animate-lit' : undefined}>
          <TableCell><Picture id={group.id}/></TableCell>
          <TableName>{group.displayName}{!group.is_active && <span className="hidden text-[15px] font-normal text-muted-foreground @max-[640px]:block">Turned off</span>}</TableName>
          <TableCell className="@max-[640px]:hidden"><Badge variant={group.is_active ? 'success' : 'default'}>{group.is_active ? 'In use' : 'Turned off'}</Badge></TableCell>
          <TableCell className="text-right"><span className="inline-flex flex-wrap justify-end gap-1"><Button id={`legend-${group.id}`} variant="ghost" className="px-2 underline underline-offset-3" aria-label={`Edit ${group.displayName}`} disabled={busy} onClick={() => open(group)}>Edit</Button><Button variant="ghost" className="px-2 underline underline-offset-3" aria-label={`Turn ${group.is_active ? 'off' : 'on'} ${group.displayName}`} disabled={busy} onClick={() => turn(group)}>Turn {group.is_active ? 'off' : 'on'}</Button></span></TableCell>
        </TableRow>)}</TableBody>
      </Table></div>}
    <ShowMore left={found.length - limit} step={PAGE} onMore={() => setLimit(limit + PAGE)}/>
    {act && <LegendPanel legend={act.legend} classId={Math.max(-1, ...data.legends.map(row => row.class_id)) + 1} references={data.references} returnTo={[act.legend ? `legend-${act.legend.id}` : 'legend-add', 'legend-search']} onSaved={saved} onClose={() => setAct(null)}/>}
  </div>
}
