import {useEffect} from 'react'
import {LAYOUT_TYPES,layoutValues} from './projectIntake.js'

// `allowed` comes from the project's service scopes (T1.3); the backend enforces the same rule.
export function LayoutTypeChoices({value,onChange,disabled=false,allowed}){
  const restricted=Array.isArray(allowed) && allowed.length>0
  const choices=restricted?LAYOUT_TYPES.filter(([id])=>allowed.includes(id)):LAYOUT_TYPES
  const selected=layoutValues(value)
  const outside=restricted?selected.filter(id=>!allowed.includes(id)):[]
  // Drop a pre-selected layout the project's scope does not allow, so it is never submitted.
  useEffect(()=>{if(outside.length)onChange(selected.filter(id=>allowed.includes(id)))},[outside.join(','),selected.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  return <fieldset className="layout-type-choices" disabled={disabled}><legend>Layout types</legend><small>Select every layout included in this file.{restricted && choices.length<LAYOUT_TYPES.length?' Only layouts in the project’s service scope are shown.':''}</small><div>{choices.map(([id,label])=><label key={id}><input type="checkbox" checked={selected.includes(id)} onChange={event=>onChange(choices.map(([key])=>key).filter(key=>key===id?event.target.checked:selected.includes(key)))}/>{label}</label>)}</div></fieldset>
}
