import fs from 'node:fs/promises';
import {PresentationFile,FileBlob} from 'file:///C:/Users/kupal/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs';
const base='C:/Users/kupal/Documents/ai-floorplan-analysis/docs/presentations/ved-thesis-20261104';
const deck=await PresentationFile.importPptx(await FileBlob.load('C:/Users/kupal/Downloads/VED Chapters 1–3 — Canva Asset Redesign.pptx'));
const snapshot=await deck.inspect({kind:'shape,textbox,image,table',maxChars:400000});
const records=snapshot.ndjson.trim().split('\n').map(s=>JSON.parse(s));
const remove=[];
for(const rec of records){
 const n=rec.slideIndex+1, p=rec.position, s=deck.slides.items[rec.slideIndex];
 if(rec.kind==='image'){remove.push(rec.id);continue;}
 if(rec.kind==='shape'){
  // Preserve the user's cover logo, the blueprint example, and semantic diagram/count blocks.
  const keepLogo=n===1&&p.left>1400&&p.top<240;
  const keepBlueprint=n===2&&!rec.fillColor&&p.left>1000&&p.top>200;
  if(!rec.fillColor&&!keepLogo&&!keepBlueprint){remove.push(rec.id);continue;}
  if(rec.fillColor&&![1,5,17,19,22].includes(n)){remove.push(rec.id);continue;}
  const a=deck.resolve(rec.id);
  if([1,22].includes(n)&&rec.fillColor){a.position={left:0,top:0,width:1920,height:1080};a.fill='#151515';}
  if(n===17&&rec.fillColor){const col=Math.round((p.left-90)/430);a.position={...p,left:90+col*600,width:550};}
  continue;
 }
 if(rec.kind!=='textbox')continue;
 const str=rec.text??'';
 if(/^VED ELECTRICAL SERVICES\s*\/\s*CHAPTER/.test(str)){remove.push(rec.id);continue;}
 const a=deck.resolve(rec.id),style={...(rec.style??{}),typeface:'Arial'};
 style.bold=!!style.bold||/bold/i.test(rec.style?.typeface??'');
 let next={...p};
 if(n!==1&&n!==22){
  if(p.top<260&&style.fontSize>=50){next={left:90,top:90,width:1740,height:160};style.fontSize=64;}
  if([4,9,10,12,21].includes(n)&&p.top>260&&p.top<990){
   next.left=n===4?(p.left<800?90:175):90;next.width=n===4?(p.left<800?70:1655):1740;
  }
  if([3,6,11,16,18].includes(n)&&p.top>250&&p.top<990&&p.width>700){next.width=1740;}
  if([4,6,9,10,11,12,16,18,21].includes(n)&&p.top>260&&p.top<990&&p.width>300&&style.fontSize>=27&&style.fontSize<40){style.fontSize=36;}
  if(n===17&&p.top>=280&&p.top<600){const col=Math.round((p.left-114)/430);next.left=114+col*600;next.width=p.width<100?p.width:490;}
  if(n===17&&p.top>=630&&p.width>900)next.width=p.left<200?1740:1410;
  if(![5,17].includes(n)&&['#FFFFFF','#E6EAF0','#C9DDEA','#A3ADBB','#90D5F1'].includes((style.color??'').toUpperCase()))style.color=style.bold?'#0F2030':'#41586B';
  if(p.top>990&&/^\d{2}$/.test(str))style.color='#C94E28';
 }
 if(n===1){
  if(str.startsWith('CAVITE'))next={left:90,top:70,width:1250,height:95};
  else if(str==='VED ELECTRICAL\nSERVICES'){next={left:90,top:240,width:1600,height:220};style.fontSize=86;}
  else if(str.startsWith('AI-Driven')){next={left:90,top:500,width:1580,height:165};style.fontSize=42;}
  else if(str.startsWith('Aldrin')){next={left:90,top:745,width:1500,height:240};}
 }
 if(n===22){
  if(str==='THANK\nYOU'){a.text='Thank you';next={left:90,top:300,width:1740,height:160};style.fontSize=110;}
 }
 a.position=next;a.text.style={...style,wrap:'square',autoFit:'none',insets:0};
}
deck.delete(remove);
for(let i=0;i<22;i++)deck.slides.items[i].background.fill=i===0||i===21?'#151515':'#F7F5EE';
await(await PresentationFile.exportPptx(deck)).save(base+'/.build/simple-ved-intermediate.pptx');
await fs.writeFile(base+'/.build/simple-edit-map.json',JSON.stringify({slides:22,removedDecorativeElements:remove.length,tablePolicy:'Original editable table XML retained in final assembly; no cell data rewritten.'},null,2));
console.log('Created simplified editable slide layouts.');
