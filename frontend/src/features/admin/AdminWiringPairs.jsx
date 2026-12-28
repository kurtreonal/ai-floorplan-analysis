import { useCallback, useMemo, useState } from 'react'
import { applicationDefaults } from '../../api/applicationDefaults.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { adminMaterialCatalog } from '../../api/materialPrices.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Badge } from '../../components/ui/badge.jsx'
import { Button } from '../../components/ui/button.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { HeadingActions } from '../../components/ui/page-heading.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table.jsx'
import { matches } from '../../lib/matches.js'
import { useLoaded } from '../../lib/useLoaded.js'
import { useSend } from '../../lib/useSend.js'
import { orderList } from '../../utils/listOrder.js'
import { PairPanel } from './PairPanel.jsx'
import { allowedConduits, brokenPairs, conduitSizes, pairProducts } from './wirePairs.js'

const PAGE = 15
const GONE = 'No longer in the catalog'
const load = async signal => { const [record, materials] = await Promise.all([applicationDefaults(null, signal), adminMaterialCatalog({ signal })]); return { record, materials } }
const count = (number, one, many) => `${number} ${number === 1 ? one : many}`

/** Which conduit goes with each wire, and what a Designer may pick instead. */
export function AdminWiringPairs() {
  const { data, state, retry } = useLoaded(load)
  const [saved, setSaved] = useState(null) // The newest answer to a change made here.
  const [typed, setTyped] = useState(''), [limit, setLimit] = useState(PAGE), [note, setNote] = useState(null)
  const [act, setAct] = useState(null) // { what: edit | add | remove, pair }
  const single = useSend()
  const products = useMemo(() => pairProducts(data?.materials || []), [data])
  const latest = useCallback(record => { setSaved(record); return record }, [])

  if (state === 'loading') return <Loading label="Loading the wires and conduits…" rows={6}/>
  if (state === 'error') return <Empty role="alert"><EmptyTitle>This page did not load</EmptyTitle><EmptyDescription>VED could not get the wires and conduits.</EmptyDescription><Button variant="outline" onClick={retry}>Try again</Button></Empty>

  const record = saved && saved.revision >= data.record.revision ? saved : data.record
  const { wires, conduits, byId } = products
  const pairs = record.settings.wire_conduit_pairs || []
  const paired = new Set(pairs.map(pair => pair.wire_material_id)), lone = wires.filter(wire => !paired.has(wire.id))
  const broken = brokenPairs(pairs, byId), sizeName = new Map(conduitSizes(conduits, { conduit_fill: pairs.flatMap(pair => pair.conduit_fill || []) }).map(size => [size.inches, size.label]))
  const nameOf = id => byId.get(id)?.name || GONE
  const rows = orderList(pairs.map(pair => ({ id: pair.wire_material_id, pair, name: nameOf(pair.wire_material_id), code: byId.get(pair.wire_material_id)?.code, conduit: nameOf(pair.conduit_material_id) })), row => row.name)
  const found = rows.filter(row => matches({ label: `${row.name} ${row.conduit}`, description: row.code }, typed)), shown = found.slice(0, limit)

  // Every pair is saved in one list, so a change is applied to the newest list the server has.
  async function store(change) {
    try { latest(await applicationDefaults({ ...record.settings, wire_conduit_pairs: change(pairs), expected_revision: record.revision })) } catch (failure) {
      if (failure.status !== 409) throw failure
      const now = await applicationDefaults()
      latest(now)
      throw new Error(now.revision === record.revision ? 'VED did not accept this. Check that every product is still in the catalog.' : 'Someone changed the shared settings meanwhile. Your entries are still here. Check them, then save again.', { cause: failure })
    }
  }
  const savePair = async pair => {
    await store(current => [...current.filter(other => other.wire_material_id !== pair.wire_material_id), pair])
    setNote({ text: `Saved the conduits for ${nameOf(pair.wire_material_id)}.`, id: pair.wire_material_id })
  }
  const suggest = () => single.run(async () => {
    const added = (await workflowRequest('/admin/application-defaults/pairing-proposals')).filter(pair => !paired.has(pair.wire_material_id))
    if (added.length) await store(current => [...current, ...added])
    setNote({ plain: !added.length, text: added.length ? `${count(added.length, 'suggested pair was', 'suggested pairs were')} added. They are planning guesses, so check each one.` : 'There is no suggestion for these wires. Add a pair for each one.' })
  })
  const remove = async () => {
    if (!await single.run(() => store(current => current.filter(pair => pair.wire_material_id !== act.pair.wire_material_id)))) return
    setNote({ text: `Removed the conduits for ${nameOf(act.pair.wire_material_id)}.` }); setAct(null)
  }
  const open = (what, pair) => { single.setError(''); setNote(null); setAct({ what, pair }) }
  const close = () => { single.setError(''); setAct(null) }

  return <div className="animate-in duration-200 fade-in-0">
    {lone.length > 0 && <HeadingActions><Button id="pair-add" disabled={!record.writable} onClick={() => open('add')}><Icon name="plus"/>Add a pair</Button></HeadingActions>}
    <p className="mt-0 mb-5 max-w-[68ch] leading-normal">Each wire has a standard conduit. Designers can also pick the other conduits you allow.</p>
    <div className="flex flex-col gap-3 not-empty:mb-5">
      {!record.writable && <Alert variant="warning">Pairs can’t be changed now, because the shared settings can’t be saved.</Alert>}
      {broken.length > 0 && <Alert variant="warning">{count(broken.length, 'pair uses', 'pairs use')} a product that left the catalog. Edit or remove {broken.length === 1 ? 'it' : 'them'} first: {broken.map(pair => nameOf(pair.wire_material_id)).join(', ')}.</Alert>}
      {lone.length > 0 && <Alert variant="warning" className="items-center"><div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2"><span>{count(lone.length, 'wire has', 'wires have')} no conduit yet, so {lone.length === 1 ? 'its' : 'their'} routes have no conduit cost.</span><Button variant="outline" disabled={single.busy || !record.writable} onClick={suggest}>{single.busy && !act ? 'Adding…' : 'Add suggested pairs'}</Button></div></Alert>}
      {note && <Alert variant={note.plain ? 'default' : 'success'}>{note.text}</Alert>}
      {single.error && !act && <Alert variant="destructive">{single.error}</Alert>}
    </div>
    {!pairs.length ? <Empty><EmptyTitle>No pairs yet</EmptyTitle><EmptyDescription className="mb-0">{lone.length ? 'Add the suggested pairs, or make your own.' : 'Add wires and conduits in Prices first.'}</EmptyDescription></Empty> : <>
      <div className="mb-2 flex flex-wrap items-end gap-x-4.5 gap-y-1">
        <FormField id="pair-search" label="Search" className="w-full max-w-95">{props => <Input type="search" autoComplete="off" placeholder="Wire, conduit or code" value={typed} onChange={event => { setTyped(event.target.value); setLimit(PAGE) }} {...props}/>}</FormField>
        <p role="status" className="m-0 pb-2.5 text-muted-foreground">{typed.trim() ? `${found.length} of ${count(pairs.length, 'pair', 'pairs')}` : count(pairs.length, 'pair', 'pairs')}</p>
      </div>
      {!found.length ? <Empty><EmptyTitle>No pair matches</EmptyTitle><EmptyDescription>Try another word.</EmptyDescription><Button variant="outline" onClick={() => setTyped('')}>Show all pairs</Button></Empty> : <div className="@container"><Table className="table-fixed">
        <caption className="sr-only">Wires and their conduits</caption>
        <TableHeader><TableRow>
          <TableHead className="@max-[760px]:w-[70%]">Wire</TableHead><TableHead className="@max-[760px]:hidden">Standard conduit</TableHead><TableHead className="w-[11%] @max-[980px]:hidden">Designers can pick</TableHead>
          <TableHead className="w-[9%] @max-[1180px]:hidden">Wires in a route</TableHead><TableHead className="w-[20%] @max-[980px]:hidden">Based on</TableHead><TableHead className="w-48 @max-[760px]:w-[30%]"><span className="sr-only">Actions</span></TableHead>
        </TableRow></TableHeader>
        <TableBody>{shown.map(({ id, pair, name, code, conduit }) => <TableRow key={id} className={note?.id === id ? 'animate-lit' : undefined}>
          <th scope="row" className="py-3 pr-4 text-left align-top font-normal wrap-anywhere"><span className="font-semibold">{name}</span><span className="block text-[15px] text-muted-foreground">{code}</span><span className="mt-1 hidden @max-[760px]:block">{conduit}</span></th>
          <TableCell className="pr-4 align-top wrap-anywhere @max-[760px]:hidden">{conduit}{pair.under_floor_conduit_material_id && pair.under_floor_conduit_material_id !== pair.conduit_material_id && <span className="mt-0.5 block text-[15px] text-muted-foreground">Under the floor: {nameOf(pair.under_floor_conduit_material_id)}</span>}{pair.conduit_fill?.length > 0 && <span className="mt-0.5 block text-[15px] text-muted-foreground">Shared by homeruns: {pair.conduit_fill.map(limit => `${limit.max_wires} wires in ${sizeName.get(limit.nominal_inches)}`).join(', ')}</span>}</TableCell>
          <TableCell className="align-top @max-[980px]:hidden">{allowedConduits(pair).filter(option => byId.has(option)).length} of {conduits.length}</TableCell>
          <TableCell className="align-top @max-[1180px]:hidden">{pair.conductor_count ?? <span className="text-muted-foreground">As planned</span>}</TableCell>
          <TableCell className="pr-4 align-top @max-[980px]:hidden"><Badge variant={pair.assumed ? 'warning' : 'success'}>{pair.assumed ? 'Planning guess' : 'Checked by VED'}</Badge><span className="mt-1 line-clamp-2 text-[15px] text-muted-foreground">{pair.specification}</span></TableCell>
          <TableCell className="text-right align-top"><span className="inline-flex flex-wrap justify-end gap-1"><Button id={`pair-edit-${id}`} variant="outline" aria-label={`Edit ${name}`} disabled={!record.writable} onClick={() => open('edit', pair)}>Edit</Button><Button id={`pair-remove-${id}`} variant="ghost" className="px-2.5" aria-label={`Remove ${name}`} disabled={!record.writable} onClick={() => open('remove', pair)}>Remove</Button></span></TableCell>
        </TableRow>)}</TableBody>
      </Table></div>}
      {found.length > limit && <Button variant="ghost" className="mt-2 px-1.5 underline underline-offset-3" onClick={() => setLimit(found.length)}>Show {found.length - limit} more</Button>}
    </>}
    {['add', 'edit'].includes(act?.what) && <PairPanel pair={act.pair} wires={act.pair ? wires : lone} conduits={conduits} wireName={act.pair && nameOf(act.pair.wire_material_id)} returnTo={act.pair ? `pair-edit-${act.pair.wire_material_id}` : ['pair-add', 'pair-search']} onSave={savePair} onClose={close}/>}
    {act?.what === 'remove' && <ConfirmDialog title="Remove this pair?" description={`${nameOf(act.pair.wire_material_id)} will have no conduit until you add a new pair.`} confirm="Remove the pair" keep="Keep the pair" variant="destructive" busy={single.busy} error={single.error} returnTo={[`pair-remove-${act.pair.wire_material_id}`, 'pair-search', 'pair-add']} onConfirm={remove} onClose={close}/>}
  </div>
}
