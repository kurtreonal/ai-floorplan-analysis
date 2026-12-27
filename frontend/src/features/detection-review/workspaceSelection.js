export function selectionItems(selection) {
  return selection ? selection.items || [{kind:selection.kind,id:selection.id}] : []
}

export function isSelected(selection,kind,id) {
  return selectionItems(selection).some(item=>item.kind===kind && item.id===id)
}

export function toggleSelection(current,item,event) {
  const shift=Boolean(event?.shiftKey || event?.evt?.shiftKey || event?.nativeEvent?.shiftKey)
  const alone=value=>['room','opening','proposal'].includes(value.kind) // Their cards are for one at a time.
  if(!item || !shift || alone(item))return item
  const items=selectionItems(current).filter(value=>!alone(value))
  const found=items.some(value=>value.kind===item.kind && value.id===item.id)
  const next=found ? items.filter(value=>value.kind!==item.kind || value.id!==item.id) : [...items,{kind:item.kind,id:item.id}]
  return next.length ? {...next.at(-1),...(next.length>1?{items:next}:{})} : null
}

export function liveSelection(selection,draft) {
  const items=selectionItems(selection).filter(item=>draft[`${item.kind}s`]?.some(row=>row.id===item.id && row.disposition!=='rejected' && !row.suppression_reason))
  return items.length ? {...items.at(-1),...(items.length>1?{items}:{})} : null
}
