import { useId } from 'react'
import { FormField } from '../../../components/ui/form-field.jsx'
import { Icon } from '../../../components/ui/icon.jsx'
import { NativeSelect } from '../../../components/ui/native-select.jsx'
import { furnitureByGroup, furniturePiece } from '../../furniture/catalog.js'
import { fullTurn, HIGH, SIDE, sizeOf } from '../../furniture/placing.js'
import { roomAt } from '../deviceScores.js'
import { CardTitle, Note, NumberField, SmallButton } from './CardParts.jsx'

const SIDES = [['Width, m', SIDE], ['Depth, m', SIDE], ['Height, m', HIGH]]

/** A piece of furniture: what it is, how large, and which way it stands. */
export function FurnitureCard({ editor, moving, onMove }) {
  const { canEdit, draft, selectedEntity: item, changeFurniture, turnFurniture, copyFurniture, removeFurniture } = editor, id = useId(), size = sizeOf(item), place = roomAt(item.center, draft.rooms)
  return <>
    <CardTitle note={place && `In ${place}`}>{furniturePiece(item.kind)?.name}</CardTitle>
    <fieldset disabled={!canEdit} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
      <FormField id={`${id}-kind`} label="Type">{field => <NativeSelect {...field} value={item.kind} onChange={event => changeFurniture({ kind: event.target.value, size_meters: undefined })}>
        {furnitureByGroup().map(({ name, pieces }) => <optgroup key={name} label={name}>{pieces.map(piece => <option key={piece.id} value={piece.id}>{piece.name}</option>)}</optgroup>)}
      </NativeSelect>}</FormField>
      <div className="grid grid-cols-3 items-start gap-2">{SIDES.map(([label, [min, max]], index) => <NumberField key={label} id={`${id}-size-${index}`} label={label} min={min} max={max} step="0.05" empty={false} value={size[index]} onChange={value => changeFurniture({ size_meters: size.map((meters, side) => side === index ? value : meters) })}/>)}</div>
      {canEdit && item.size_meters && <SmallButton className="-mt-1.5 self-start" onClick={() => changeFurniture({ size_meters: undefined })}>Use the usual size</SmallButton>}
      <div className="grid grid-cols-[1fr_auto_auto] items-end gap-2">
        <NumberField id={`${id}-turn`} label="Turned, degrees" min={0} max={360} step="1" empty={false} value={item.turn_degrees} onChange={value => changeFurniture({ turn_degrees: fullTurn(value) })}/>
        {canEdit && [[-90, 'rotate-left', 'Turn to the left'], [90, 'rotate-right', 'Turn to the right']].map(([by, icon, label]) => <SmallButton key={by} title={label} aria-label={label} className="min-h-11 min-w-11 px-2.5" onClick={() => turnFurniture(by)}><Icon name={icon}/></SmallButton>)}
      </div>
      {canEdit && <div className="flex flex-wrap gap-2"><SmallButton aria-pressed={moving} variant={moving ? 'secondary' : 'outline'} onClick={onMove}>{moving ? 'Stop moving' : 'Move'}</SmallButton><SmallButton onClick={() => copyFurniture(item)}>Copy</SmallButton><SmallButton variant="destructive" onClick={() => removeFurniture(item.id)}>Remove</SmallButton></div>}
    </fieldset>
    <Note>Only how it looks. It is not in the materials, the cost or the report.</Note>
  </>
}
