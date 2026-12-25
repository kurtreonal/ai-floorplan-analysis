import { useId, useState } from 'react'
import { FormField } from '../../components/ui/form-field.jsx'
import { NativeSelect } from '../../components/ui/native-select.jsx'
import { SmallButton } from './editor/CardParts.jsx'
import { deleteWireVertex, detachWireJunction, insertWireVertex } from './wireJunctions.js'

/** Adds and removes the corners of a wire, and takes it off a wire it is joined to. */
export function WireJunctionEditor({ wire, disabled, onEdit }) {
  const id = useId(), [chosen, setChosen] = useState(0), index = Math.min(chosen, wire.points.length - 1)
  return <fieldset disabled={disabled} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
    <FormField id={`${id}-corner`} label="Corners">{field => <NativeSelect {...field} value={index} onChange={event => setChosen(Number(event.target.value))}>{wire.points.map((_, point) => <option key={point} value={point}>{point === 0 ? 'Start' : point === wire.points.length - 1 ? 'End' : `Corner ${point}`}</option>)}</NativeSelect>}</FormField>
    <div className="flex flex-wrap gap-2">
      <SmallButton disabled={index >= wire.points.length - 1 || wire.points.length >= 2048} onClick={() => onEdit(current => insertWireVertex(current, wire.id, index))}>Add a corner after it</SmallButton>
      <SmallButton disabled={wire.points.length <= 2} onClick={() => onEdit(current => deleteWireVertex(current, wire.id, index))}>Remove it</SmallButton>
      {wire.junction_attachments?.some(contact => contact.point_index === index) && <SmallButton onClick={() => onEdit(current => detachWireJunction(current, wire.id, index))}>Take it off the other wire</SmallButton>}
    </div>
  </fieldset>
}
