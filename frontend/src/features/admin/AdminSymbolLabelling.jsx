import { useEffect, useState } from 'react'
import { listAdminLegends } from '../../api/adminLegends.js'
import { fetchSymbolLegends } from '../../api/symbolLegends.js'
import { createLabellingSet, getLabellingCapabilities, listLabellingSets } from '../../api/symbolLabelling.js'
import { Button } from '../../components/ui/button.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { FormDialog } from '../../components/ui/form-dialog.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableName, TableRow } from '../../components/ui/table.jsx'
import { useLoaded } from '../../lib/useLoaded.js'
import { useSend } from '../../lib/useSend.js'
import { count } from './catalogWords.js'
import { LabellingSetPage } from './LabellingSetPage.jsx'
import { SettingsHeading } from './SettingsHeading.jsx'

const USES = { training: ['Teaches the software', 'The software may suggest boxes on these sheets.'], validation: ['Checks it while it learns', 'You draw every box yourself.'], sealed_test: ['Final test only', 'You draw every box yourself. These sheets must never teach the software.'] }
// Only an Admin may read the symbols that were turned off, so a Designer gets the ones in use.
const inUse = async options => (await fetchSymbolLegends(options)).map(row => ({ ...row, is_active: true }))
const loader = names => async signal => {
  const capabilities = await getLabellingCapabilities({ signal })
  if (!capabilities.can_label && !capabilities.can_approve) return { capabilities }
  const [sets, legends] = await Promise.all([listLabellingSets({ signal }), capabilities.can_label ? names({ signal }) : []])
  return { capabilities, sets, legends }
}
const forAdmin = loader(listAdminLegends), forDesigner = loader(inUse)

function CreateSet({ onCreated, onClose }) {
  const [name, setName] = useState(''), [purpose, setPurpose] = useState('training')
  const { busy, error, run } = useSend()
  return <FormDialog title="Create a set" submit="Create set" busy={busy} blocked={!name.trim()} error={error} returnTo="create-set" onSubmit={() => run(async () => { const made = await createLabellingSet({ name, purpose }); onCreated(made.id) })} onClose={onClose}>
    <FormField label="Name">{props => <Input autoComplete="off" maxLength={120} value={name} onChange={event => setName(event.target.value)} {...props}/>}</FormField>
    <FormField label="Used for" hint={USES[purpose][1]}>{props => <NativeSelect value={purpose} onChange={event => setPurpose(event.target.value)} {...props}>{Object.entries(USES).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}</NativeSelect>}</FormField>
  </FormDialog>
}

/** Sheets with a box around every symbol: they teach the software and measure it. `page`: a Designer opens this as a
 *  page of its own, an Admin as a part of Settings. `onWork` says that a set is open, which needs the whole page. */
export function AdminSymbolLabelling({ page = false, userId, onWork }) {
  const { data, state, retry, reload } = useLoaded(page ? forDesigner : forAdmin)
  const [setId, setSetId] = useState(null), [lastId, setLastId] = useState(null), [creating, setCreating] = useState(false)
  useEffect(() => { onWork?.(setId !== null); return () => onWork?.(false) }, [setId, onWork])
  const allowed = data && (data.capabilities.can_label || data.capabilities.can_approve)
  if (setId !== null) return <LabellingSetPage setId={setId} capabilities={data.capabilities} legends={data.legends} userId={userId} onClose={() => { setLastId(setId); setSetId(null); reload() }}/>
  const Heading = page ? PageHeading : SettingsHeading
  const add = data?.capabilities.can_label && <Button id="create-set" onClick={() => setCreating(true)}><Icon name="plus"/>Create a set</Button>
  return <section aria-label="Symbol labelling">
    <Heading title="Symbol labelling" intro="Draw a box around each symbol and name it. The sheets teach the software to find devices. Someone else must approve each sheet.">{add}</Heading>
    {state === 'loading' ? <Loading label="Loading the sets…" rows={3}/> : state === 'error' ? <Empty role="alert"><EmptyTitle>The sets did not load</EmptyTitle><EmptyDescription>VED could not get them.</EmptyDescription><Button variant="outline" onClick={retry}>Try again</Button></Empty>
      : !allowed ? <Empty><EmptyTitle>You can’t open these sheets</EmptyTitle><EmptyDescription className="mb-0">Only an admin, a designer or the person who approves the labels can.</EmptyDescription></Empty>
        : !data.sets.length ? <Empty><EmptyTitle>No sets yet</EmptyTitle><EmptyDescription className="mb-0">Create a set, then add floor plans to it.</EmptyDescription></Empty>
          : <div className="@container"><Table>
            <caption className="sr-only">Sets of sheets</caption>
            <TableHeader><TableRow><TableHead>Set</TableHead>{['Sheets', 'Approved', 'To approve', 'Not finished'].map(title => <TableHead key={title} className="w-29 text-right @max-[620px]:hidden">{title}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{data.sets.map(set => <TableRow key={set.id}>
              <TableName><button type="button" autoFocus={set.id === lastId} className="-my-1.5 min-h-11 cursor-pointer border-0 bg-transparent p-0 text-left font-semibold text-foreground underline underline-offset-3 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring" onClick={() => setSetId(set.id)}>{set.name}</button><span className="block font-normal text-muted-foreground">{USES[set.purpose][0]}</span><span className="hidden font-normal text-muted-foreground @max-[620px]:block">{count(set.layout_page_count, 'sheet', 'sheets')}, {set.state_counts.approved} approved, {set.state_counts.complete} to approve</span></TableName>
              {[set.layout_page_count, set.state_counts.approved, set.state_counts.complete, set.state_counts.unlabelled + set.state_counts.in_progress].map((number, index) => <TableCell key={index} className="text-right tabular-nums @max-[620px]:hidden">{number}</TableCell>)}
            </TableRow>)}</TableBody>
          </Table></div>}
    {creating && <CreateSet onCreated={id => { setCreating(false); setSetId(id) }} onClose={() => setCreating(false)}/>}
  </section>
}
