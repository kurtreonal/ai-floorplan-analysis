import { useMemo, useState } from 'react'
import { listAdminLegends } from '../../api/adminLegends.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { Alert } from '../../components/ui/alert.jsx'
import { Badge } from '../../components/ui/badge.jsx'
import { Button } from '../../components/ui/button.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table.jsx'
import { useLoaded } from '../../lib/useLoaded.js'
import { useSend } from '../../lib/useSend.js'
import { onDay } from '../projects/projectSteps.js'
import { count } from './catalogWords.js'
import { roomWords, ruleDevices, ruleWords, statusWord } from './placementRules.js'
import { RulePanel } from './RulePanel.jsx'
import { SettingsHeading } from './SettingsHeading.jsx'

const PATH = '/admin/placement-rules'
const load = async signal => { const [rules, legends] = await Promise.all([workflowRequest(PATH, { signal }), listAdminLegends({ signal })]); return { ...rules, legends } }

function Rules({ rules, devices, lit, onOpen }) {
  return <div className="@container"><Table className="table-fixed">
    <caption className="sr-only">Placement rules</caption>
    <TableHeader><TableRow><TableHead>Rule</TableHead><TableHead className="w-[26%] @max-[760px]:hidden">Device</TableHead><TableHead className="w-[24%] @max-[980px]:hidden">Based on</TableHead>{onOpen && <TableHead className="w-48 @max-[760px]:w-24"><span className="sr-only">Actions</span></TableHead>}</TableRow></TableHeader>
    <TableBody>{rules.map(rule => { const device = devices.byId.get(rule.parameters.symbol_legend_id), off = !device?.active, name = device?.name || 'A device that left the legends'; return <TableRow key={rule.id} className={lit === rule.id ? 'animate-lit' : undefined}>
      <th scope="row" className="py-3 pr-4 text-left align-top font-normal wrap-anywhere"><span className="font-semibold">{rule.description}</span><span className="mt-0.5 block text-[15px] text-muted-foreground">{ruleWords(rule)}. {roomWords(rule)}.</span>
        <span className="mt-1 hidden text-[15px] @max-[760px]:block">{name}{off && ' (turned off)'}</span><span className="mt-1 hidden text-[15px] text-muted-foreground @max-[980px]:block">{statusWord(rule)}: {rule.source}</span></th>
      <TableCell className="pr-4 align-top wrap-anywhere @max-[760px]:hidden">{name}{off && <span className="mt-0.5 block text-[15px] text-muted-foreground">Turned off</span>}</TableCell>
      <TableCell className="pr-4 align-top wrap-anywhere @max-[980px]:hidden"><Badge variant={rule.status === 'confirmed' ? 'success' : 'warning'}>{statusWord(rule)}</Badge><span className="mt-1 block text-[15px] text-muted-foreground">{rule.source}</span></TableCell>
      {onOpen && <TableCell className="text-right align-top"><span className="inline-flex flex-wrap justify-end gap-1"><Button id={`rule-edit-${rule.id}`} variant="outline" aria-label={`Edit: ${rule.description}`} onClick={() => onOpen('edit', rule)}>Edit</Button><Button id={`rule-remove-${rule.id}`} variant="ghost" className="px-2.5" aria-label={`Remove: ${rule.description}`} onClick={() => onOpen('remove', rule)}>Remove</Button></span></TableCell>}
    </TableRow> })}</TableBody>
  </Table></div>
}

/** The versions before the one in use. Each opens in place, exactly as it was saved. */
function Earlier({ versions, devices }) {
  const [read, setRead] = useState({}), [open, setOpen] = useState(null) // read: the rules of each version that was opened
  const { busy, error, setError, run } = useSend()
  const show = async number => {
    setError('')
    if (open === number) return setOpen(null)
    if (read[number] || await run(async () => { const version = await workflowRequest(`${PATH}/${number}`); setRead(current => ({ ...current, [number]: version.rules })) })) setOpen(number)
  }
  return <section className="mt-9"><h3 className="m-0 mb-1 text-[21px] leading-tight font-semibold">Earlier versions</h3>
    {error && <Alert variant="destructive" className="my-2">{error}</Alert>}
    <ul className="m-0 list-none p-0">{versions.map(item => <li key={item.version} className="border-b border-border py-2">
      <div className="flex items-center justify-between gap-4"><p className="m-0"><strong className="font-semibold">Version {item.version}</strong>, {count(item.rule_count, 'rule', 'rules')}, saved {onDay(item.created_at)}{item.created_by_name && ` by ${item.created_by_name}`}</p>
        <Button variant="ghost" className="px-2 underline underline-offset-3" disabled={busy} aria-expanded={open === item.version} aria-label={`${open === item.version ? 'Hide' : 'Read'} version ${item.version}`} onClick={() => show(item.version)}>{open === item.version ? 'Hide' : 'Read'}</Button></div>
      {open === item.version && <div className="my-3 animate-in rounded-xl border border-border px-5 py-2 duration-200 fade-in-0">{read[item.version].length ? <Rules rules={read[item.version]} devices={devices}/> : <p className="m-0 py-2">This version had no rules.</p>}</div>}
    </li>)}</ul></section>
}

/** How the plan editor suggests devices in a room. Each change is a new version, so an earlier suggestion can always be explained. */
export function AdminPlacementRules() {
  const { data, state, retry, reload } = useLoaded(load)
  const [act, setAct] = useState(null), [note, setNote] = useState(null) // act: { what: edit | add | remove, rule }
  const single = useSend()
  const devices = useMemo(() => ruleDevices(data?.legends || []), [data?.legends])
  const heading = button => <SettingsHeading title="Placement rules" intro="Rules suggest devices for the rooms of a plan. A suggestion counts only after a Designer accepts it.">{button}</SettingsHeading>

  if (state === 'loading') return <section aria-labelledby="settings-title">{heading()}<Loading label="Loading the placement rules…" rows={5}/></section>
  if (state === 'error') return <section aria-labelledby="settings-title">{heading()}<Empty role="alert"><EmptyTitle>The rules did not load</EmptyTitle><EmptyDescription>VED could not get the placement rules.</EmptyDescription><Button variant="outline" onClick={retry}>Try again</Button></Empty></section>

  const rules = data.current?.rules || [], unsure = rules.filter(rule => rule.status !== 'confirmed').length
  const lost = rules.filter(rule => !devices.byId.get(rule.parameters.symbol_legend_id)?.active)

  // All rules are saved as one new version, so a change is applied to the newest rules the server has.
  async function store(change) {
    try { await workflowRequest(PATH, { method: 'POST', body: { expected_version: data.current?.version ?? 0, rules: change(rules) } }) } catch (failure) {
      if (failure.status !== 409) throw failure
      await reload()
      throw new Error('Someone else changed the rules meanwhile. Your entries are still here. Check them, then save again.', { cause: failure })
    }
    await reload()
  }
  const saveRule = async rule => {
    await store(current => current.some(other => other.id === rule.id) ? current.map(other => other.id === rule.id ? rule : other) : [...current, rule])
    setNote({ id: rule.id, text: `Saved. Version ${(data.current?.version ?? 0) + 1} of the rules is in use now.` })
  }
  const remove = async () => {
    if (!await single.run(() => store(current => current.filter(rule => rule.id !== act.rule.id)))) return
    setNote({ text: 'The rule is removed. The earlier version still has it.' }); setAct(null)
  }
  const open = (what, rule) => { single.setError(''); setNote(null); setAct({ what, rule }) }
  const close = () => { single.setError(''); setAct(null) }

  return <section aria-labelledby="settings-title">
    {heading(<Button id="rule-add" onClick={() => open('add')}><Icon name="plus"/>Add a rule</Button>)}
    <div className="flex flex-col gap-3 not-empty:mb-5">
      {lost.length > 0 && <Alert variant="warning">{count(lost.length, 'rule places a device that is', 'rules place a device that is')} turned off, so {lost.length === 1 ? 'it suggests' : 'they suggest'} nothing. Choose another device, or remove {lost.length === 1 ? 'the rule' : 'the rules'}.</Alert>}
      {note && <Alert variant="success">{note.text}</Alert>}
    </div>
    {!rules.length ? <Empty><EmptyTitle>No rules yet</EmptyTitle><EmptyDescription className="mb-0">Until VED adds one, nothing is suggested. The app comes with no rules or numbers of its own.</EmptyDescription></Empty> : <div className="animate-in duration-200 fade-in-0">
      <p className="mt-0 mb-1 text-muted-foreground">Version {data.current.version}, saved {onDay(data.current.created_at)}{data.current.created_by_name && ` by ${data.current.created_by_name}`}. {unsure ? `${unsure} of ${count(rules.length, 'rule', 'rules')} still ${unsure === 1 ? 'needs' : 'need'} a yes from VED.` : 'VED confirmed every rule.'}</p>
      <Rules rules={rules} devices={devices} lit={note?.id} onOpen={open}/>
    </div>}
    {data.versions.some(item => !item.active) && <Earlier versions={data.versions.filter(item => !item.active)} devices={devices}/>}
    {['add', 'edit'].includes(act?.what) && <RulePanel rule={act.rule} devices={devices} returnTo={act.rule ? `rule-edit-${act.rule.id}` : 'rule-add'} onSave={saveRule} onClose={close}/>}
    {act?.what === 'remove' && <ConfirmDialog title="Remove this rule?" description={`“${act.rule.description}” suggests nothing from now on. Devices that are already on a plan stay.`} confirm="Remove the rule" keep="Keep the rule" variant="destructive" busy={single.busy} error={single.error} returnTo={[`rule-remove-${act.rule.id}`, 'rule-add']} onConfirm={remove} onClose={close}/>}
  </section>
}
