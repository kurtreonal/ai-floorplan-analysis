import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { exportLabellingSet, getLabellingSet, PROJECT_GROUP_PATTERN, uploadLabellingPage } from '../../api/symbolLabelling.js'
import { PagePart } from '../../components/PagePart.jsx'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { ConfirmDialog } from '../../components/ui/confirm-dialog.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { FilePick } from '../../components/ui/file-pick.jsx'
import { ChoiceGroup, FormField } from '../../components/ui/form-field.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { PageHeading } from '../../components/ui/page-heading.jsx'
import { SidePanel } from '../../components/ui/side-panel.jsx'
import { lazyPart } from '../../lib/lazyPart.js'
import { cn } from '../../lib/utils.js'
import { saveFile } from '../../lib/saveFile.js'
import { useLoaded } from '../../lib/useLoaded.js'
import { useSend } from '../../lib/useSend.js'
import { count } from './catalogWords.js'

const LabellingSheet = lazyPart(() => import('./LabellingSheet.jsx'), 'LabellingSheet')

const ABOUT = {
  training: 'These sheets teach the software. Dashed boxes are its suggestions.',
  validation: 'These sheets check the software while it learns. It shows no suggestions here, so draw every box yourself.',
  sealed_test: 'These sheets are the final test. The software shows no suggestions here, so draw every box yourself. Never add a sheet that taught the software.',
}
const STATES = { unlabelled: 'not started', in_progress: 'in progress', complete: 'sent', approved: 'approved' }
const picture = file => ['image/png', 'image/jpeg'].includes(file.type) ? '' : 'Choose a PNG or JPG picture.'

/** Adds floor plans, or the legend that shows beside them. The files are kept unchanged. */
export function AddSheets({ setId, groups, returnTo, onAdded, onClose }) {
  const [group, setGroup] = useState(groups.at(-1) || ''), [kind, setKind] = useState('layout'), [files, setFiles] = useState([])
  const [skipped, setSkipped] = useState(''), [failed, setFailed] = useState([]), [at, setAt] = useState(0), [busy, setBusy] = useState(false), [tried, setTried] = useState(false), [over, setOver] = useState(false)
  const listId = useId(), named = PROJECT_GROUP_PATTERN.test(group.trim())
  const pick = (chosen, problems) => { setFiles(chosen); setSkipped(problems); setFailed([]) }
  function drop(event) {
    event.preventDefault(); setOver(false)
    if (busy) return
    const all = [...event.dataTransfer.files]
    pick(all.filter(file => !picture(file)), all.filter(picture).map(file => `${file.name}: ${picture(file)}`).join(' '))
  }
  async function add() {
    setTried(true)
    if (!files.length || !named) return
    setBusy(true); setSkipped(''); setFailed([])
    const problems = []
    for (const [index, file] of files.entries()) {
      setAt(index + 1)
      try { await uploadLabellingPage(setId, { file, pageKind: kind, projectGroup: group }) } catch (problem) { problems.push({ file, text: problem.message }) }
    }
    setBusy(false)
    const added = files.length - problems.length
    if (added) onAdded(`${count(added, kind === 'layout' ? 'floor plan' : 'legend sheet', kind === 'layout' ? 'floor plans' : 'legend sheets')} added.`)
    if (!problems.length) { onClose(); return }
    setFiles(problems.map(problem => problem.file)); setFailed(problems)
  }
  return <SidePanel title="Add sheets" description="The files are kept private and unchanged." submit="Add sheets" busy={busy} busyText={`Adding ${at} of ${files.length}…`} dirty={files.length > 0} returnTo={returnTo} onSubmit={add} onClose={onClose}>
    <ChoiceGroup legend="What do you add?" options={[['layout', 'Floor plans to label'], ['legend', 'Legend sheets, to read beside the plans']]} value={kind} onChange={setKind} disabled={busy}/>
    <FormField label="Building or project" hint="Floor plans and legends with the same name belong together. For example set-28." error={tried && !named ? 'Start with a letter or a number. Use only letters, numbers, spaces, dots, dashes and underscores.' : ''}>{props => <><Input list={listId} autoComplete="off" maxLength={64} disabled={busy} value={group} onChange={event => setGroup(event.target.value)} {...props}/><datalist id={listId}>{groups.map(value => <option key={value} value={value}/>)}</datalist></>}</FormField>
    <div onDragOver={event => { event.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop} className={cn('rounded-xl border-2 border-dashed border-input p-5 transition-colors duration-150', over && 'border-ring bg-accent')}>
      <p className="m-0 mb-3 text-[15px] font-semibold">Pictures</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><FilePick label="Pictures" multiple file={files.length ? files : null} accept="image/png,image/jpeg" check={picture} disabled={busy} describedBy="sheets-files" onPick={pick}/><span id="sheets-files" className="min-w-0 text-[15px] text-muted-foreground">{files.length ? `${count(files.length, 'picture', 'pictures')} chosen` : 'PNG or JPG. You can also drop them here.'}</span></div>
      {files.length > 0 && <ul className="mt-3 mb-0 max-h-60 list-none overflow-y-auto p-0">{files.map(file => <li key={`${file.name}-${file.size}`} className="py-1 wrap-anywhere">{file.name}</li>)}</ul>}
      {tried && !files.length && <p role="alert" className="mt-2 mb-0 font-semibold text-destructive">Choose at least one picture.</p>}
    </div>
    {skipped && <Alert variant="warning">{skipped}</Alert>}
    {failed.length > 0 && <Alert variant="destructive"><strong className="font-semibold">{count(failed.length, 'picture was', 'pictures were')} not added.</strong>{failed.map(({ file, text }) => <span key={file.name} className="block wrap-anywhere">{file.name}: {text}</span>)}</Alert>}
  </SidePanel>
}

/** The sheets of a set, by what they need. On a narrow page it is one list to choose from. */
function SheetList({ parts, openId, onOpen }) {
  const about = sheet => `${sheet.project_group}, ${STATES[sheet.state]}${sheet.annotation_count ? `, ${count(sheet.annotation_count, 'box', 'boxes')}` : ''}`
  return <>
    <nav aria-label="Sheets" className="sticky top-6 flex max-h-[calc(100dvh-3rem)] flex-col gap-6 overflow-y-auto overscroll-contain p-1 @max-[900px]:hidden">{parts.map(([title, sheets]) => <section key={title}>
      <h2 className="m-0 mb-1.5 px-2.5 text-[21px] leading-tight font-semibold">{title}</h2>
      {!sheets.length ? <p className="m-0 px-2.5 text-muted-foreground">None</p> : <ul className="m-0 list-none p-0">{sheets.map(sheet => <li key={sheet.id}><button type="button" aria-current={sheet.id === openId || undefined} onClick={() => onOpen(sheet.id)} className="block min-h-11 w-full cursor-pointer rounded-md border-0 bg-transparent px-2.5 py-2 text-left text-foreground transition-colors duration-150 hover:bg-accent focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=true]:bg-accent aria-[current=true]:shadow-[inset_0_0_0_2px_var(--ved-foreground)]"><span className="block font-semibold">{sheet.name}</span><span className="block text-[15px] text-muted-foreground wrap-anywhere">{about(sheet)}</span></button></li>)}</ul>}
    </section>)}</nav>
    <FormField label="Sheet" className="hidden @max-[900px]:flex">{props => <NativeSelect value={openId ?? ''} onChange={event => onOpen(Number(event.target.value))} {...props}>{parts.filter(([, sheets]) => sheets.length).map(([title, sheets]) => <optgroup key={title} label={title}>{sheets.map(sheet => <option key={sheet.id} value={sheet.id}>{sheet.name}, {about(sheet)}</option>)}</optgroup>)}</NativeSelect>}</FormField>
  </>
}

function OpenSet({ data, reload, capabilities, userId, legends, onClose }) {
  const sheets = useMemo(() => data.pages.filter(page => page.page_kind === 'layout').map((page, index) => ({ ...page, name: `Floor plan ${index + 1}` })), [data])
  const legendSheets = data.pages.length - sheets.length
  const parts = [['To label', sheets.filter(sheet => ['unlabelled', 'in_progress'].includes(sheet.state))], ['Waiting for approval', sheets.filter(sheet => sheet.state === 'complete')], ['Approved', sheets.filter(sheet => sheet.state === 'approved')]]
  const [toLabel, waiting] = parts.map(([, list]) => list)
  const first = ((capabilities.can_label && toLabel[0]) || (capabilities.can_approve && waiting[0]) || sheets[0])?.id ?? null
  const [chosen, setChosen] = useState(first), [dirty, setDirty] = useState(false), [leaving, setLeaving] = useState(null) // leaving: { to }, null goes back to the sets
  const [adding, setAdding] = useState(false), [said, setSaid] = useState('')
  const { busy, error, run } = useSend()
  useEffect(() => { document.getElementById('all-sets')?.focus() }, []) // The link that opened this page is gone.
  const open = sheets.find(sheet => sheet.id === chosen) || sheets[0], next = capabilities.can_label && toLabel.find(sheet => sheet.id !== open?.id)
  const move = to => { setLeaving(null); setDirty(false); setSaid(''); if (to === null) onClose(); else setChosen(to) }
  const go = to => { if (to === open?.id) return; if (dirty) setLeaving({ to }); else move(to) }
  const download = () => run(async () => saveFile(new Blob([JSON.stringify(await exportLabellingSet(data.id), null, 1)], { type: 'application/json' }), `labelling-set-${data.id}-export.json`))
  return <>
    <Button id="all-sets" variant="ghost" className="-ml-2.5 mb-1.5 px-2.5" onClick={() => go(null)}><Icon name="back"/>All sets</Button>
    <PageHeading title={data.name} intro={ABOUT[data.purpose]}>
      <div className="flex flex-wrap gap-2.5">{capabilities.can_label && <Button id="add-sheets" variant={sheets.length ? 'outline' : 'default'} onClick={() => setAdding(true)}><Icon name="upload"/>Add sheets</Button>}
        <Button variant="outline" disabled={busy || !parts[2][1].length} onClick={download}>{busy ? 'Getting the labels…' : 'Download approved labels'}</Button></div>
    </PageHeading>
    <div className="flex flex-col gap-3 not-empty:mb-5">
      {error && <Alert variant="destructive">{error}</Alert>}
      {said && <Alert variant="success">{said}</Alert>}
    </div>
    {!open ? <Empty><EmptyTitle>No floor plans yet</EmptyTitle><EmptyDescription className="mb-0">{capabilities.can_label ? 'Add floor plans, and their legend sheet so that you can read it beside them.' : 'Someone still has to add them.'}{legendSheets > 0 && ` ${count(legendSheets, 'legend sheet is', 'legend sheets are')} already here.`}</EmptyDescription></Empty>
      : <div className="@container"><div className="grid grid-cols-[220px_minmax(0,1fr)] items-start gap-x-8 gap-y-5 @max-[900px]:grid-cols-1">
        <SheetList parts={parts} openId={open.id} onOpen={go}/>
        <PagePart place={open.id} label="Opening the sheet…"><LabellingSheet key={open.id} pageId={open.id} name={open.name} capabilities={capabilities} userId={userId} legends={legends} onChanged={reload} onDirty={setDirty} onNext={next ? () => go(next.id) : null}/></PagePart>
      </div></div>}
    {adding && <AddSheets setId={data.id} groups={[...new Set(data.pages.map(page => page.project_group))]} returnTo="add-sheets" onAdded={text => { setSaid(text); reload() }} onClose={() => setAdding(false)}/>}
    {leaving && <ConfirmDialog title="Leave without saving?" description={`Your changes on ${open.name} will be lost.`} confirm="Leave" keep="Keep labelling" variant="destructive" onClose={() => setLeaving(null)} onConfirm={() => move(leaving.to)}/>}
  </>
}

/** One set of sheets: what still needs work beside the open sheet. */
export function LabellingSetPage({ setId, onClose, ...rest }) {
  const load = useCallback(signal => getLabellingSet(setId, { signal }), [setId])
  const { data, state, retry, reload } = useLoaded(load)
  if (state === 'loading') return <Loading label="Opening the set…" rows={5}/>
  if (state === 'error') return <Empty role="alert"><EmptyTitle>The set did not open</EmptyTitle><EmptyDescription>VED could not get its sheets.</EmptyDescription><div className="flex flex-wrap justify-center gap-2.5"><Button onClick={retry}>Try again</Button><Button variant="outline" onClick={onClose}>All sets</Button></div></Empty>
  return <OpenSet data={data} reload={reload} onClose={onClose} {...rest}/>
}
