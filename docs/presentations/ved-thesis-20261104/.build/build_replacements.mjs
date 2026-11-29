import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Presentation,PresentationFile} from 'file:///C:/Users/kupal/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs';

const here=path.dirname(fileURLToPath(import.meta.url)),base=path.dirname(here);
const outline=JSON.parse(await fs.readFile(path.join(base,'outline/slide-outline.json'),'utf8'));
const matrix=JSON.parse(await fs.readFile(path.join(base,'assets/comparison-matrix.json'),'utf8'));
const deck=Presentation.create({slideSize:{width:1920,height:1080}});
const C={bg:'#FAF9F5',navy:'#142B3B',amber:'#F3B229',teal:'#127A7A',gray:'#4C5F68',pale:'#EEF2F2',line:'#D3DDE0'};
const slideMap=[];
function text(s,t,x,y,w,h,size=32,bold=false,color=C.navy,align='left'){
 const a=s.shapes.add({geometry:'textbox',position:{left:x,top:y,width:w,height:h},fill:'none',line:{fill:'none',width:0}});
 a.text=t;a.text.style={typeface:'Arial',fontSize:size,bold,color,alignment:align,verticalAlignment:'top',autoFit:'none',wrap:'square',insets:0};return a;
}
function rect(s,x,y,w,h,fill){return s.shapes.add({geometry:'rect',position:{left:x,top:y,width:w,height:h},fill,line:{fill:'none',width:0}});}
function page(n,title){const s=deck.slides.add();s.background.fill=C.bg;text(s,title,100,68,1720,110,62,true);rect(s,100,185,120,7,C.amber);slideMap.push(n);s.speakerNotes.text='Source: '+outline.slides[n-1].source+'\n'+outline.slides[n-1].points.join('\n');return s;}
function table(s,values,widths,{x=100,y=250,h=640,size=28,header=true,highlightLast=false}={}){
 const t=s.tables.add({rows:values.length,columns:values[0].length,left:x,top:y,width:widths.reduce((a,b)=>a+b,0),height:h,columnWidths:widths,values});
 t.borders.assign({fill:C.line,width:1,style:'solid'});
 for(let r=0;r<values.length;r++)for(let c=0;c<values[0].length;c++){
  const v=t.getCell(r,c);v.fill=header&&r===0?C.navy:(highlightLast&&c===values[0].length-1?'#F9E9BC':r%2?C.pale:C.bg);
  v.text.style={typeface:'Arial',fontSize:header&&r===0?size-1:size,bold:header&&r===0,color:header&&r===0?'#FFFFFF':C.navy,verticalAlignment:'middle',alignment:c===0?'left':(values[0].length>8?'center':'left'),wrap:'square',autoFit:'none',insets:{left:16,right:12,top:10,bottom:10}};
 }
 return t;
}
// Cover retains a relevant conceptual image, with all text editable.
{
 const s=deck.slides.add();s.background.fill=C.navy;slideMap.push(1);
 const image=await fs.readFile(path.join(base,'assets/cover-visual.png'));
 s.images.add({blob:image.buffer.slice(image.byteOffset,image.byteOffset+image.byteLength),contentType:'image/png',alt:'Conceptual electrical floor-plan visualization; illustrative, not an actual VED project screenshot.',fit:'cover',position:{left:1160,top:0,width:760,height:1080}});
 text(s,'CAVITE STATE UNIVERSITY — BACOOR CITY CAMPUS',100,100,970,65,27,true,'#D8E4E5');
 text(s,'VED Electrical\nServices',100,235,980,185,78,true,'#FFFFFF');
 text(s,'AI-Driven Floor Plan Analysis and 3D Visualization System for Automated Layout and Cost Estimation',100,455,940,185,38,false,'#DFE8EB');
 text(s,'Aldrin E. Generoso\nKurt Isaiah R. Pascua\nLester C. Pajarillo\nAngelo Luigi G. Matavia\nKristian Kyle Elle P. Madridejo',100,710,940,190,30,false,'#FFFFFF');
 text(s,'Adviser: Ms. Donnalyn B. Montallana\nBS Computer Science · Chapters 1–3',100,935,1000,80,27,false,'#DFE8EB');
 s.speakerNotes.text='Source: revised Chapter 1 title page. Conceptual cover artwork is not an application screenshot. No defense date or technical critic was supplied.';
}
{
 const s=page(3,'Problems in the existing workflow');
 const rows=[['Interpretation','Manually identify electrical symbols, routes, and material requirements.'],['Accuracy','Actual route lengths, device changes, and incomplete plans affect quantities and costs.'],['Time and effort','Repeated counting, measurement, and recalculation delay estimates.']];
 rows.forEach((r,i)=>{const y=260+i*175;text(s,r[0],110,y,420,60,42,true);text(s,r[1],570,y,1200,115,36);});
 text(s,'≈ 5–10 projects/services per month   ·   3–4 days for a larger multi-floor MANUAL estimate',110,835,1680,85,34,true,C.teal);
 text(s,'Reported interview observations, not measured system improvements.\nGabuya, April 1, 2026; Barcelino, September 9, 2026.',110,955,1680,70,25,false,C.gray);
}
{
 const s=page(5,'Theoretical framework');
 const mods=[['User and Access\nManagement Module','Managed accounts, linked sign-in methods,\nand role-based permissions.'],['Project, Floorplan, and\nVisualization Module','Assigned projects, supported uploads or endorsed\nmanual plans, and shared 2D/3D layouts.'],['AI Analysis and\nDetection Module','Advisory visual proposals followed by\nDesigner review and correction.'],['Electrical Routing, Cost Estimation,\nand Reporting Module','Measured routes, material BOMs, captured prices,\nand authorized PDF outputs.']];
 mods.forEach((m,i)=>{const x=i%2?1010:100,y=i<2?245:510;rect(s,x,y,810,225,C.pale);rect(s,x,y,8,225,C.amber);text(s,m[0],x+30,y+22,750,95,34,true);text(s,m[1],x+30,y+132,750,80,28);});
 text(s,'Shared project data and saved versions are retained in MySQL',100,780,1720,55,31,true,C.teal,'center');
 const roles=[['CLIENT','Submits requests/files; views associated published outputs.'],['ADMINISTRATOR','Manages accounts, assigns Designers, reviews and publishes.'],['DESIGNER','Edits assigned work, reviews analysis, routes and estimates.']];
 roles.forEach((r,i)=>{const x=100+i*585;text(s,r[0],x,875,550,45,29,true);text(s,r[1],x,930,550,100,27);});
}
{
 const s=page(7,'Time and place of the study');
 table(s,[['Period','Activities'],['January–April 2026','Literature, consultation, requirements, and workflow analysis'],['May 2026','Interface prototyping'],['August–November 2026','Development and integration; October–November workflow additions'],['Planned','Formal evaluation and remaining acceptance work']],[420,1300],{y:240,h:510,size:31});
 text(s,'Diagram dates: September Week 1 is the scheduling fallback where original creation dates are uncertain; it is not verified historical evidence.',100,790,1720,95,29,true,C.teal);
 text(s,'Development: San Nicolas 3, Bacoor\nDocumentation: Villa Esperanza, Molino 2, Bacoor · Consultation: CvSU–Bacoor and VED',100,930,1720,90,28,false,C.gray);
}
for(const number of [13,14]){
 const s=page(number,number===13?'Comparison of related foreign studies':'Comparison of related local studies');
 const values=[['Study','Author / year','Method','Contribution'],...outline.slides[number-1].points.map(p=>p.split(' | '))];
 table(s,values,[440,350,390,540],{y:245,h:700,size:28});
 text(s,`Source: revised Chapter 2, Table ${number===13?1:2}. Study findings are not VED evaluation results.`,100,980,1720,48,24,false,C.gray);
}
{
 const s=page(15,'VED and the reviewed systems');
 const labels=['Floor-plan / symbol detection','Electrical symbol recognition','Automated routing','Wire / conduit length','Quantity takeoff / BOM','Automated cost estimation','2D layout visualization / editing','3D visualization'];
 const values=[matrix.columns,...matrix.rows.map((r,i)=>[labels[i],...Array.from({length:10},(_,j)=>r.included_in.includes('S'+(j+1))?'✓':''),'✓'])];
 table(s,values,[510,...Array(11).fill(110)],{y:240,h:600,size:27,highlightLast:true});
 text(s,'✓ = reported feature. Blank = not marked in the review; it does not prove absence. No measured VED advantage is established.',100,870,1720,70,27,false,C.teal);
 text(s,'S1 Jakubik (2022) · S2 Yan (2025) · S3 Abdelsalam (2026) · S4 Chang (2025) · S5 Ekeke (2025)\nS6 Sampang (2024) · S7 Beloso & Silva (2023) · S8 Lucagbo (2026) · S9 Gorro (2024) · S10 Saladaga (2026)',100,970,1720,72,24,false,C.gray);
}
{
 const s=page(19,'Proposed participants');
 table(s,[['Group','Count','Percent','Evaluation role'],['VED personnel','3','13.04%','Operational and workflow assessment'],['IT professionals','10','43.48%','Technical system assessment'],['Clients','10','43.48%','Client interfaces and published outputs'],['TOTAL','23','100%','Proposed sample']],[420,200,260,840],{y:260,h:530,size:32});
 text(s,'Purposive sampling · Formal respondent evaluation has not yet been conducted.',100,860,1720,90,33,true,C.teal);
}
{
 const s=page(20,'Planned evaluation and statistical treatment');
 text(s,'PERCENTAGE',110,240,770,45,29,true,C.teal);text(s,'P = (f / n) × 100',110,305,770,60,46,true);text(s,'n = relevant valid-response total',110,390,770,45,28);
 text(s,'WEIGHTED MEAN',1040,240,770,45,29,true,C.teal);text(s,'x̄ = Σ(fᵢxᵢ) / N',1040,305,770,60,46,true);text(s,'N = valid responses for the item',1040,390,770,45,28);
 table(s,[['Rating','Mean interval','Interpretation'],['5','4.50–5.00','Excellent'],['4','3.50–4.49','Very Good'],['3','2.50–3.49','Good'],['2','1.50–2.49','Fair'],['1','1.00–1.49','Poor']],[260,600,860],{y:480,h:390,size:29});
 text(s,'Applicable ISO/IEC 25010 criteria: functional suitability, usability, and performance efficiency.\nThese are planned procedures; no final respondent ratings or AI accuracy are reported.',100,925,1720,100,28,false,C.gray);
}
{
 const s=page(21,'Key features of VED');
 const rows=[['Project access','Client requests and files · Admin assignment · Selected publication'],['Shared workspace','Uploads or endorsed manual plans · Reviewed 2D/3D · Source artwork · Device choices and batch edits'],['Material estimates','Measured routes · BOMs · Captured prices · Explicit missing quotes · PDF downloads'],['Coordination','Review comments · Shared defaults · Archiving · Participant-restricted conversations']];
 rows.forEach((r,i)=>{const y=245+i*180;text(s,r[0],100,y,420,80,40,true);text(s,r[1],570,y,1230,130,35);});
}
await (await PresentationFile.exportPptx(deck)).save(path.join(here,'native-replacements.pptx'));
await fs.writeFile(path.join(here,'replacement-map.json'),JSON.stringify(slideMap));
console.log(JSON.stringify({replacementSlides:slideMap,slideCount:deck.slides.items.length}));
