import { useId, useState } from 'react'
import { legendSearchText } from '../../../api/legendChoices.js'
import { Button } from '../../../components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '../../../components/ui/dialog.jsx'
import { FormDialog } from '../../../components/ui/form-dialog.jsx'
import { FormField } from '../../../components/ui/form-field.jsx'
import { Input } from '../../../components/ui/input.jsx'
import { Textarea } from '../../../components/ui/textarea.jsx'
import { focusBack } from '../../../lib/focusBack.js'
import { useSend } from '../../../lib/useSend.js'
import { count } from '../../admin/catalogWords.js'
import { DetailsList } from '../../projects/DetailsList.jsx'
import { LAYOUT_NAMES } from '../../projects/projectIntake.js'
import { isBlankPlan } from '../../projects/planDetails.js'
import { listed, money, onDay } from '../../projects/projectSteps.js'
import { WiringRecoveryStatus } from '../WiringRecoveryStatus.jsx'
import { adminOf } from './editorWords.js'
import { KindPicture } from './KindPicture.jsx'
import { deviceTitles, live, namedDevices } from './planTodo.js'
import { SuggestDialog } from './SuggestDialog.jsx'

const HELP = {
  help: ['Help with this screen', [['Height', 'From the finished floor to the middle of the device.'], ['Route', 'The path a wire follows, with every drop down the wall.'], ['Separate wires', 'How many single wires follow the route. A 10 m route with 3 wires needs 30 m of wire.'], ['Conduit', 'The pipe around the wires.'], ['Score', 'How sure the software is about a device, from 0 to 1. Compare a low one with the drawing.']]],
  keys: ['Keyboard shortcuts', [['Ctrl + Z', 'Undo'], ['Ctrl + Y', 'Redo'], ['Ctrl + S', 'Save'], ['Delete', 'Remove what is selected'], ['Esc', 'Stop drawing or placing'], ['Tab, then arrows', 'Move the mark while you draw, or turn the 3D view'], ['Enter', 'Place it there'], ['R', 'Turn the furniture. Shift + R turns it back'], ['Ctrl + C, Ctrl + V', 'Copy a device or furniture'], ['Shift + click', 'Select more than one']]],
  move3d: ['How to move in 3D', [['Drag', 'Turn the building'], ['Drag a device', 'Move it. Hold Alt to move one on a wall up or down'], ['Drag the furniture you chose', 'Move it. Pull the round knob in front of it to turn it'], ['Shift + drag, or right-drag', 'Move sideways'], ['Scroll', 'Zoom'], ['Arrow keys', 'Turn, after you select the view with Tab'], ['W A S D', 'Move'], ['Q and E', 'Go down and up'], ['A room, then Look inside', 'Go close to that room']]],
}

function InfoDialog({ title, returnTo, onClose, actions, children }) {
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}><DialogContent aria-describedby={undefined} onCloseAutoFocus={focusBack(returnTo)}>
    <DialogTitle>{title}</DialogTitle><div className="mt-3 flex flex-col gap-3">{children}</div>
    <DialogFooter>{actions}<Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
  </DialogContent></Dialog>
}

/** What the software did with this plan and where it can be wrong. */
function AboutDialog({ editor, ...dialog }) {
  const { state, draft, presentations, scores, toCheck } = editor, { payload, provenance } = state.record.candidate, detector = provenance?.model_release_id
  const byHand = detector === 'manual_workspace_v1' || isBlankPlan(state.plan || {}), found = Object.keys(scores).length, cut = ['walls', 'rooms', 'symbols'].filter(key => payload[key]?.truncated)
  const early = { experimental_pull_station_template: 'It was read by an early version that finds only pull stations.', experimental_reviewed_symbol_yolo: 'It was read by an early version that finds only lights, smoke detectors and pull stations.', experimental_linked_legend_yolo: 'It was read by an early version that finds only five types of device.', development_multiclass56_yolo: 'It learned the types from VED’s own symbol legends. Some of them had few examples, so it can miss a device or give it the wrong type.' }[detector]
  const wiring = state.record.draft_wiring_limitations || []
  return <InfoDialog title="About this plan" {...dialog}><DetailsList items={[
    ['File', byHand ? 'None. This plan was drawn from scratch.' : `${state.plan?.original_filename || 'The drawing you uploaded'}. VED keeps the original unchanged.`],
    !byHand && ['Found by the software', <>{count(found, 'device', 'devices')}{toCheck.length > 0 && `, ${toCheck.length} of them to check`}. It can take a line or a number for a wall or a device, so compare it with the original drawing. {early}{cut.length > 0 && ` It stopped early, because there were too many ${listed(cut.map(key => key === 'symbols' ? 'devices' : key))} to list them all.`}</>],
    payload.observed_routes?.recovery && ['Wires', <WiringRecoveryStatus report={payload.observed_routes.recovery} titles={deviceTitles({ draft, presentations })}/>],
    wiring.length > 0 && ['Suggested wires', wiring.map(text => /No proximity-based A\* joins/.test(text) ? 'VED joined a wire to a device only where you did. It added no wires of its own.' : text).join(' ')],
    ['Use', 'For planning and estimating. It is not a permit-ready drawing.'],
  ].filter(Boolean)}/></InfoDialog>
}

/** The plan is not sent past open questions without a look at them first. */
function MissingDialog({ editor, admin, onShow, onAnyway, ...dialog }) {
  const names = namedDevices(editor), { toCheck } = editor
  return <InfoDialog title={toCheck.length === 1 ? '1 device still needs an answer' : `${toCheck.length} devices still need an answer`} actions={<><Button variant="secondary" onClick={onShow}>Show the first one</Button><Button variant="outline" onClick={onAnyway}>Send anyway</Button></>} {...dialog}>
    <ul className="m-0 max-h-[40vh] list-none overflow-auto p-0">{toCheck.map(({ id }) => <li key={id} className="flex justify-between gap-3.5 border-b border-border py-2.5"><span>{names[id].name}</span><span className="text-muted-foreground">{names[id].room}</span></li>)}</ul>
    <p className="m-0">Answer them, then send the plan to {admin}. If you send it now, they see the same list.</p>
  </InfoDialog>
}

function SendDialog({ editor, admin, version, onSend, returnTo, onClose }) {
  const { draft, studioBOM, toCheck, submission } = editor, id = useId(), [note, setNote] = useState(''), { busy, error, run } = useSend()
  const devices = draft.symbols.filter(live), by = (items, disposition) => items.filter(item => item.disposition === disposition).length, removed = by(draft.symbols, 'rejected')
  const totals = Object.entries(studioBOM?.planning?.cost_summary?.currencies || {}).map(([currency, costs]) => money(costs.total, currency))
  const changes = listed([[by(devices, 'added'), 'placed'], [by(devices, 'corrected'), 'changed'], [removed, 'removed']].filter(([number]) => number).map(([number, word]) => `${number} ${word}`))
  return <FormDialog title={`Send version ${version} to ${admin}?`} submit="Send for review" keep="Keep editing" busy={busy} error={error} returnTo={returnTo} onClose={onClose} onSubmit={() => run(async () => { await onSend(note.trim()); onClose() })}>
    <DetailsList items={[
      submission.submission?.status === 'returned' && submission.submission.message && [`What ${submission.submission.decided_by_name || 'the Admin'} asked for`, submission.submission.message],
      ['On the plan', listed([count(devices.length, 'device', 'devices'), count(draft.wirings.filter(live).length, 'wire', 'wires'), count(draft.rooms.filter(live).length, 'room', 'rooms'), draft.furniture?.length > 0 && count(draft.furniture.length, 'piece of furniture', 'pieces of furniture')].filter(Boolean))],
      changes && ['Devices you worked on', changes], toCheck.length > 0 && ['Still open', count(toCheck.length, 'device to check', 'devices to check')],
      draft.proposals?.length > 0 && ['Suggested devices', `${draft.proposals.length} without your answer. They are not part of what you send.`],
      ['Total materials', totals.length ? <b>{totals.join(' and ')}</b> : 'Not known yet'],
    ].filter(Boolean)}/>
    <FormField id={`${id}-note`} label={`Note for ${admin}`} optional>{field => <Textarea {...field} rows={3} maxLength={500} value={note} onChange={event => setNote(event.target.value)}/>}</FormField>
  </FormDialog>
}

/** Every type VED has. The ones this plan leaves out come last and say what the plan has to show first. */
function FindDialog({ editor, choices, others, onChoose, returnTo, onClose }) {
  const id = useId(), [find, setFind] = useState(''), words = legendSearchText(find).split(' ').filter(Boolean)
  const used = new Set(editor.draft.symbols.filter(live).map(symbol => editor.presentations[symbol.id]?.legendId)), here = item => item.aliases.some(alias => used.has(alias.id))
  const matching = items => items.filter(item => words.every(word => legendSearchText(`${item.displayName} ${item.name}`).includes(word))).sort((one, other) => here(other) - here(one))
  const found = [...matching(choices), ...matching(others)]
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}><DialogContent onCloseAutoFocus={focusBack(returnTo)}>
    <DialogTitle>Find a device</DialogTitle><DialogDescription>Choose a type, then click the plan to place it.</DialogDescription>
    <FormField id={`${id}-name`} label="Name" className="mt-3">{field => <Input {...field} type="search" autoComplete="off" value={find} onChange={event => setFind(event.target.value)}/>}</FormField>
    <ul className="mx-0 mt-2 mb-0 max-h-[46vh] list-none overflow-auto p-0">{found.map(item => <li key={item.id}><button type="button" onClick={() => { onClose(); onChoose(item) }} className="flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-1.5 py-1 text-left text-base text-foreground transition-colors duration-150 hover:bg-accent focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring"><KindPicture legendId={item.id}/><span>{item.displayName}{(item.layout || here(item)) && <span className="block text-[15px] text-muted-foreground">{item.layout ? `${here(item) ? 'On this plan but not counted: it needs' : 'Needs'} ${LAYOUT_NAMES[item.layout]}` : 'On this plan'}</span>}</span></button></li>)}</ul>
    {!found.length && <p role="status" className="m-0 text-muted-foreground">{choices.length + others.length ? `No device matches “${find.trim()}”.` : 'VED has no device types yet. The Admin adds them under Prices and materials.'}</p>}
    <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
  </DialogContent></Dialog>
}

/** Every dialog of the editor. `open` names the one on screen. */
export function EditorDialogs({ open, setOpen, editor, choices, others, version, onSend, onChoose, onShowOpen, returnTo }) {
  const { state, submission: { submission } } = editor, admin = adminOf(submission), dialog = { returnTo, onClose: () => setOpen(null) }
  if (HELP[open]) return <InfoDialog title={HELP[open][0]} {...dialog}><DetailsList items={HELP[open][1]}/></InfoDialog>
  if (open === 'about') return <AboutDialog editor={editor} {...dialog}/>
  if (open === 'find') return <FindDialog editor={editor} choices={choices} others={others} onChoose={onChoose} {...dialog} returnTo="find-device"/>
  if (open === 'suggest') return <SuggestDialog editor={editor} {...dialog} returnTo={['suggest-devices', 'lists']}/>
  if (open === 'missing') return <MissingDialog editor={editor} admin={admin} onShow={() => { setOpen(null); onShowOpen() }} onAnyway={() => setOpen('send')} {...dialog} returnTo="plan-send"/>
  if (open === 'send') return <SendDialog editor={editor} admin={admin} version={version} onSend={onSend} {...dialog} returnTo="plan-send"/>
  if (open === 'instructions') return <InfoDialog title={`Instructions from ${admin}`} {...dialog}><p className="m-0 whitespace-pre-wrap">{state.project?.designer_instructions || 'There are no instructions for this project yet.'}</p></InfoDialog>
  if (open === 'note') return <InfoDialog title={submission.decided_by_name ? `${submission.decided_by_name}’s note` : 'The Admin’s note'} {...dialog}><p className="m-0 whitespace-pre-wrap">{submission.message}</p>{submission.decided_at && <p className="m-0 text-muted-foreground">Returned {onDay(submission.decided_at)}. Change the plan, then send it again.</p>}</InfoDialog>
  if (open === 'sent') return <InfoDialog title={submission.status === 'approved' ? `Approved by ${admin}` : `Waiting for ${admin}`} {...dialog}><DetailsList items={[['Version', String(submission.revision_number)], submission.note && ['Your note', submission.note], ['What happens next', submission.status === 'approved' ? 'The client sees this version. If you change the plan, send it again.' : 'They approve the plan or send it back with a note. You can keep working on it; then send it again.']].filter(Boolean)}/></InfoDialog>
  return null
}
