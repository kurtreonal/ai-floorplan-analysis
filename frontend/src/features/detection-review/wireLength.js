export function wirePlanMeasure(wire,pixelsPerMeter) {
  const points=wire?.points || []
  if(points.length<2 || points.some(p=>![p.x,p.y].every(Number.isFinite)))return null
  const spans=points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y))
  const pixels=spans.reduce((sum,length)=>sum+length,0)
  let remaining=pixels/2,point=points[0]
  for(let i=0;i<spans.length;i++) {
    if(remaining<=spans[i] && spans[i]>0) {
      const t=remaining/spans[i];point={x:points[i].x+(points[i+1].x-points[i].x)*t,y:points[i].y+(points[i+1].y-points[i].y)*t};break
    }
    remaining-=spans[i]
  }
  const scaled=Number.isFinite(pixelsPerMeter) && pixelsPerMeter>0
  return {point,length:scaled?pixels/pixelsPerMeter:pixels,label:scaled?`${(pixels/pixelsPerMeter).toLocaleString(undefined,{maximumFractionDigits:3})} mtrs`:`${pixels.toLocaleString(undefined,{maximumFractionDigits:1})} px · scale needed`}
}
