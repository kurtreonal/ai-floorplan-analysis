import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { suggestPlacement } from '../../../api/planInterpretation.js'
import { Badge } from '../../../components/ui/badge.jsx'
import { Button } from '../../../components/ui/button.jsx'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '../../../components/ui/dialog.jsx'
import { Loading } from '../../../components/ui/loading.jsx'
import { focusBack } from '../../../lib/focusBack.js'
import { count } from '../../admin/catalogWords.js'

/** What VED's placement rules give for this plan, rule by rule, before anything appears on it. */
export function SuggestDialog({ editor, returnTo, onClose }) {
  const [answer, setAnswer] = useState(null), [error, setError] = useState(null), [round, setRound] = useState(0), shown = useRef(false)
  const ask = useEffectEvent(signal => suggestPlacement(editor.state.record.floor_plan_id, editor.placementQuestion(), { signal }))
  useEffect(() => {
    const controller = new AbortController()
    ask(controller.signal).then(setAnswer, problem => { if (problem.name !== 'AbortError') setError(problem) })
    return () => controller.abort()
  }, [round])
  const made = answer?.proposed_symbols || [], waiting = editor.draft.proposals?.length || 0
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}><DialogContent onCloseAutoFocus={event => focusBack(shown.current ? 'plan-now' : returnTo)(event)}>
    <DialogTitle>Suggested devices</DialogTitle>
    <DialogDescription role={error ? 'alert' : undefined} className={error ? 'text-foreground' : undefined}>{error ? error.message : answer ? `From VED’s placement rules, version ${answer.version}. You add or remove each one.` : 'VED’s placement rules are compared with the rooms on this plan.'}</DialogDescription>
    {!error && (!answer ? <Loading label="Looking at the rooms…" className="my-6"/>
        : <>
          <ul className="mx-0 mt-3 mb-0 max-h-[46vh] list-none overflow-auto p-0">{answer.rules.map(({ rule, count: number, notes }) => <li key={rule.id} className="flex items-start justify-between gap-3.5 border-b border-border py-2.5">
            <span className="min-w-0 wrap-anywhere">{rule.description}<span className="block text-[15px] text-muted-foreground">{rule.source}</span>
              {rule.status === 'reference' && <Badge variant="warning" className="mt-1">Reference, not confirmed yet</Badge>}
              {notes.map(note => <span key={note} className="mt-1 block text-[15px]">{note}</span>)}</span>
            <b className="shrink-0" aria-label={count(number, 'device', 'devices')}>{number}</b></li>)}</ul>
          {answer.rules.some(({ rule }) => rule.status === 'reference') && <p className="mt-3 mb-0 text-[15px]">VED has not confirmed the reference rules. Check what they suggest.</p>}
          {waiting > 0 && made.length > 0 && <p className="mt-3 mb-0 text-[15px]">These take the place of the {count(waiting, 'suggestion', 'suggestions')} you did not answer yet.</p>}
        </>)}
    <DialogFooter>
      {error && !error.code && <Button onClick={() => { setError(null); setRound(round + 1) }}>Try again</Button>}
      {made.length > 0 && <Button onClick={() => { shown.current = true; editor.showSuggestedDevices(made); onClose() }}>Show {made.length === 1 ? 'it' : `all ${made.length}`} on the plan</Button>}
      <Button variant="outline" onClick={onClose}>Close</Button>
    </DialogFooter>
  </DialogContent></Dialog>
}
