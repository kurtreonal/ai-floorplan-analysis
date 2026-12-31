import { useId, useState } from 'react'
import { Input } from '../../../components/ui/input.jsx'
import { cn } from '../../../lib/utils.js'
import { furnitureByGroup } from '../../furniture/catalog.js'
import { FurnitureSymbol } from '../../furniture/FurnitureSymbol.jsx'
import { Note, Question, SmallButton } from './CardParts.jsx'
import { Flyout } from './pills.jsx'

const GROUPS = furnitureByGroup(), plain = text => text.normalize('NFKC').toLowerCase()
/** A longer piece has a longer symbol here too, but a chair stays large enough to see. */
function drawn([wide, deep], room) {
  const long = Math.max(wide, deep), most = room * Math.min(1, long / 3.2) ** .35
  return { width: most * wide / long, height: most * deep / long }
}

/** The pieces that fit all the words, by their own names or by the name of their room. So "bed" finds the beds, and
 *  "bedroom" all that stands in one. The beginning of a room's name counts too, when nothing else fits. */
function fitting(words) {
  const by = same => GROUPS.map(({ name, pieces }) => ({ name, pieces: pieces.filter(piece => words.every(word => plain(`${piece.name} ${piece.also || ''}`).includes(word) || plain(name).split(' ').some(part => same(part, word)))) })).filter(group => group.pieces.length)
  const found = by((part, word) => part === word)
  return found.length ? found : by((part, word) => part.startsWith(word))
}

/** All pieces by room, each with the symbol that it has on the plan. `task` is what the plan still needs before furniture has its real size. */
export function FurnitureFlyout({ value, task, onTask, onChoose, onClose }) {
  const id = useId(), [find, setFind] = useState(''), groups = fitting(plain(find).split(/\s+/).filter(Boolean))
  // On a phone the button of the lists lies over the lower corner, so there is room for it below the last piece.
  return <Flyout title="Furniture" onClose={onClose} className="w-86 @max-[480px]/ed:pb-14">
    {task && <div className="px-1 pb-2"><Question title="The plan needs its scale first" actions={onTask && <SmallButton variant="secondary" onClick={onTask}>{task.label}</SmallButton>}>Furniture has its real size. After that, choose a piece here.</Question></div>}
    <div className="sticky -top-2 z-1 bg-popover px-1 py-1.5"><label className="sr-only" htmlFor={`${id}-find`}>Find a piece</label><Input id={`${id}-find`} type="search" autoComplete="off" placeholder="Find a piece, for example bed" value={find} onChange={event => setFind(event.target.value)}/></div>
    {groups.map(({ name, pieces }) => <section key={name} aria-label={name}>
      <h3 className="m-0 px-1.5 pt-2 pb-1 text-[15px] font-semibold">{name}</h3>
      <div className="grid grid-cols-3 gap-1">{pieces.map(piece => <button key={piece.id} type="button" disabled={Boolean(task)} aria-pressed={value === piece.id} onClick={event => onChoose(piece.id, event)}
        className={cn('flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-lg border-0 bg-transparent px-1 pt-1.5 pb-2 text-center text-sm leading-tight font-medium text-foreground transition-colors duration-150 hover:not-disabled:bg-accent focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-pressed:bg-[#f3efe4] aria-pressed:text-[#a63c1a] disabled:cursor-default disabled:opacity-50')}>
        <span className="grid h-18 place-items-center"><FurnitureSymbol piece={piece} style={drawn(piece.size, 70)}/></span>{piece.name}
      </button>)}</div>
    </section>)}
    {!groups.length && <div className="px-1.5 py-2"><Note>Nothing matches “{find.trim()}”.</Note></div>}
  </Flyout>
}
