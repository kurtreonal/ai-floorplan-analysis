import { useEffect } from 'react'
import { ChoiceGroup } from '../../components/ui/form-field.jsx'
import { LAYOUT_TYPES, layoutValues } from './projectIntake.js'

// `allowed` comes from the project's service scopes (T1.3); the backend enforces the same rule.
export function LayoutTypeChoices({ value, onChange, disabled = false, allowed, legend = 'The plan shows', error }) {
  const restricted = Array.isArray(allowed) && allowed.length > 0
  const choices = restricted ? LAYOUT_TYPES.filter(([id]) => allowed.includes(id)) : LAYOUT_TYPES
  const selected = layoutValues(value)
  const outside = restricted ? selected.filter(id => !allowed.includes(id)) : []
  // Drop a pre-selected layout the project's scope does not allow, so it is never submitted.
  useEffect(() => { if (outside.length) onChange(selected.filter(id => allowed.includes(id))) }, [outside.join(','), selected.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  return <ChoiceGroup legend={legend} options={choices} value={selected} onChange={onChange} multiple inline disabled={disabled} error={error}
    hint={restricted && choices.length < LAYOUT_TYPES.length ? 'Only what the project includes is listed.' : undefined}/>
}
