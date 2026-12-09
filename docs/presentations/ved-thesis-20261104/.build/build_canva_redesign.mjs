import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Presentation,PresentationFile} from 'file:///C:/Users/kupal/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs';
const here=path.dirname(fileURLToPath(import.meta.url)),base=path.dirname(here);
const outline=JSON.parse(await fs.readFile(path.join(base,'outline/slide-outline.json'),'utf8'));
const matrix=JSON.parse(await fs.readFile(path.join(base,'assets/comparison-matrix.json'),'utf8'));
const deck=Presentation.create({slideSize:{width:1920,height:1080}});
const C={bg:'#F6FAFD',navy:'#102A43',blue:'#2283B5',amber:'#F5BC53',gray:'#50697C',pale:'#E7F2F8',line:'#C8DEE9',white:'#FFFFFF'};
const links={1:'https://docs.google.com/document/d/1mKCWrnWCwYbDmCsJuPzwI8eCORo8ME9Qwu0Ni1IQVLM/edit',2:'https://docs.google.com/document/d/1fTe_bQ_ESjha14hwErA0KxvI_M8HaFL5KwaFM5qgxII/edit',3:'https://docs.google.com/document/d/1DlVrwJXXSj_IdZi-vvR143wwzOAyStYqq9FRAgA2Qt0/edit'};
const assetNames={1:'Low-Angle Photo of Glass Buildings (Canva architecture template)',2:'Geometric 4 Triangles Pattern Shape (Canva template)',6:'Abstract geometric background ornament (Canva template)',21:'Isometric Architectural House Electrical Plan (Canva Elements)',23:'Illustration of tokumei worker creating mechanical blueprint with pencils (Canva Elements)',24:'Blue Calculator Solid Icon Stylised Modern (Canva Elements)',25:'Abstract Blue Gradient Futuristic Human Robot Illustration (Canva Elements)'};
function text(s,t,x,y,w,h,size=32,bold=false,color=C.navy,align='left'){
 const a=s.shapes.add({geometry:'textbox',position:{left:x,top:y,width:w,height:h},fill:'none',line:{fill:'none',width:0}});
 a.text=t;a.text.style={typeface:'Arial',fontSize:size,bold,color,alignment:align,verticalAlignment:'top',autoFit:'none',wrap:'square',insets:0};return a;
}
function rect(s,x,y,w,h,fill){return s.shapes.add({geometry:'rect',position:{left:x,top:y,width:w,height:h},fill,line:{fill:'none',width:0}});}
const blobs={};
async function picture(s,num,x,y,w,h,fit='cover'){
 const ext=[2,6,21,23,24,25].includes(num)?'png':'jpeg';
 const key=`image${num}.${ext}`;
 blobs[key]??=await fs.readFile(path.join(base,'assets/canva-library',key));const b=blobs[key];
 s.images.add({blob:b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),contentType:ext==='png'?'image/png':'image/jpeg',alt:assetNames[num]??`Architectural stock photograph from Canva Blue Modern Architecture Presentation, image ${num}. Illustrative context, not a VED project.`,fit,position:{left:x,top:y,width:w,height:h}});
 s.speakerNotes.text+='\nCanva asset: '+(assetNames[num]??`Architecture stock photograph image ${num}, selected within Blue Modern Architecture Presentation by Maisyah.`);
}
function newSlide(n,dark=false){
 const s=deck.slides.add();s.background.fill=dark?C.navy:C.bg;
 const chapter=n<=8?1:n<=16?2:3;
 s.speakerNotes.text=`Source: ${outline.slides[n-1].source}\n${links[chapter]}\n${outline.slides[n-1].points.join('\n')}\nDesign assets: Canva Blue Modern Architecture Presentation by Maisyah; selected Canva Elements. Stock visuals are illustrative, not application screenshots or measured projects.`;
 return s;
}
async function page(n,title,{dark=false,left=90,width=1700,size=64,height=150,header=true}={}){
 const s=newSlide(n,dark);
 if(header){text(s,`VED ELECTRICAL SERVICES   /   CHAPTER ${n<=8?1:n<=16?2:3}`,left,48,width,36,24,true,dark?'#90D5F1':C.blue);text(s,title,left,103,width,height,size,true,dark?C.white:C.navy);}
 return s;
}
async function motif(s,{x=1740,y=60,w=100}={}){await picture(s,2,x,y,w,w,'contain');}
function table(s,values,widths,{x=90,y=280,h=620,size=28,highlightLast=false}={}){
 const t=s.tables.add({rows:values.length,columns:values[0].length,left:x,top:y,width:widths.reduce((a,b)=>a+b,0),height:h,columnWidths:widths,values});
 t.borders.assign({fill:C.line,width:1,style:'solid'});
 for(let r=0;r<values.length;r++)for(let c=0;c<values[0].length;c++){
  const cell=t.getCell(r,c);cell.fill=r===0?C.blue:highlightLast&&c===values[0].length-1?'#FFF0C7':r%2?C.white:C.pale;
  cell.text.style={typeface:'Arial',fontSize:size,bold:r===0,color:r===0?C.white:C.navy,verticalAlignment:'middle',alignment:values[0].length>8&&c>0?'center':'left',wrap:'square',autoFit:'none',insets:{left:16,right:12,top:12,bottom:12}};
 }
 return t;
}
function rows(s,items,{x=90,y=280,w=1050,gap=146,size=33,bodySize=30,dark=false,numbers=false}={}){
 items.forEach(([head,body],i)=>{const dx=numbers?85:0;if(numbers)text(s,String(i+1).padStart(2,'0'),x,y+i*gap,70,55,40,true,dark?C.amber:C.blue);text(s,head,x+dx,y+i*gap,w-dx,50,size,true,dark?C.white:C.navy);text(s,body,x+dx,y+i*gap+56,w-dx,87,bodySize,false,dark?'#C9DDEA':C.gray);});
}
// Template-based full-photo cover, with the VED title and team kept editable.
{
 const s=newSlide(1,true);await picture(s,1,890,0,1030,1080);rect(s,0,0,960,1080,C.navy);await motif(s,{x:1690,y:70,w:140});
 text(s,'CAVITE STATE UNIVERSITY\nBACOOR CITY CAMPUS',80,75,820,90,26,true,'#A9DDF2');
 text(s,'VED ELECTRICAL\nSERVICES',80,240,850,210,81,true,C.white);
 text(s,'AI-Driven Floor Plan Analysis and 3D Visualization System for Automated Layout and Cost Estimation',80,480,800,190,38,false,'#D9EAF4');
 text(s,'Aldrin E. Generoso\nKurt Isaiah R. Pascua\nLester C. Pajarillo\nAngelo Luigi G. Matavia\nKristian Kyle Elle P. Madridejo',80,730,820,195,30,false,C.white);
 text(s,'Adviser: Ms. Donnalyn B. Montallana\nBS Computer Science  /  Chapters 1–3',80,960,820,90,25,false,'#A9DDF2');
}
{
 const s=await page(2,'Background of the Study');
 rows(s,[['Electrical planning','VED prepares layouts, material quantities, and preliminary cost estimates.'],['Manual interpretation','Incoming drawings require review of symbols, dimensions, annotations, and routes.'],['Shared project information','Reviewed plan data connects visualization, routing, and material estimation.']],{w:875,y:285,gap:200,size:36,bodySize:33,numbers:true});
 await picture(s,21,1050,250,810,560,'contain');
 text(s,'Concealed wiring, vertical routes, and revisions\nmake measurement and costing harder.',1070,840,740,115,34,true,C.blue);
}
{
 const s=await page(3,'Problems in the Existing Workflow');
 rows(s,[['Interpretation','Manual identification of symbols, routes, and material requirements.'],['Accuracy','Route lengths, device changes, and incomplete plans affect quantities and costs.'],['Time and effort','Repeated counting, measuring, and recalculation delay estimates.']],{w:920,y:270,gap:175,size:36,bodySize:32});
 await picture(s,23,1040,245,800,540,'contain');
 text(s,'5–10',90,835,350,90,76,true,C.blue);text(s,'projects/services\nper month',350,852,430,90,30);
 text(s,'3–4 days',920,835,450,100,72,true,C.blue);text(s,'for a larger multi-floor\nMANUAL estimate',1370,850,430,100,29);
 text(s,'Reported interview observations, not measured system improvements. Gabuya, April 1, 2026; Barcelino, September 9, 2026.',90,980,1620,60,23,false,C.gray);
}
{
 const s=await page(4,'Objectives of the Study',{left:740,width:1080,size:61});
 await picture(s,13,0,0,640,1080);await motif(s,{x:55,y:850,w:170});
 const list=[['Identify','Existing floor-plan interpretation and estimation problems.'],['Analyze','Client–Administrator–Designer workflow and requirements.'],['Design','Architecture, interfaces, database, and four modules.'],['Develop','Reviewed layouts, visualization, routing, costing, and outputs.'],['Evaluate','Functional suitability, usability, and performance efficiency.']];
 rows(s,list,{x:740,y:280,w:1090,gap:141,size:34,bodySize:29,numbers:true});
}
{
 const s=await page(5,'Theoretical Framework');
 const modules=[['User and Access\nManagement Module','Managed accounts, linked sign-in methods, and role permissions.'],['Project, Floorplan, and\nVisualization Module','Assigned projects, supported uploads or endorsed manual plans, shared 2D/3D layouts.'],['AI Analysis and\nDetection Module','Advisory visual proposals with Designer review and correction.'],['Electrical Routing, Cost Estimation,\nand Reporting Module','Measured routes, material BOMs, captured prices, and authorized PDF outputs.']];
 modules.forEach((m,i)=>{const x=i%2?990:90,y=i<2?280:535;rect(s,x,y,840,220,i===0||i===3?C.blue:C.pale);const color=i===0||i===3?C.white:C.navy;text(s,m[0],x+28,y+23,785,90,33,true,color);text(s,m[1],x+28,y+122,785,85,29,false,color);});
 text(s,'SHARED DATA AND SAVED VERSIONS IN MYSQL',90,795,1740,50,30,true,C.blue,'center');
 rows(s,[['CLIENT','Requests/files and published outputs.']],{x:90,y:890,w:530,size:30,bodySize:27});
 rows(s,[['ADMINISTRATOR','Accounts, assignments, review, publication.']],{x:685,y:890,w:530,size:30,bodySize:27});
 rows(s,[['DESIGNER','Assigned edits, analysis, routes, estimates.']],{x:1275,y:890,w:530,size:30,bodySize:27});
}
{
 const s=await page(6,'Significance of the Study',{width:1120});await picture(s,14,1240,0,680,1080);await motif(s,{x:1720,y:870,w:130});
 rows(s,[['VED Electrical Services','Organized planning and material-estimation records.'],['Designers','Reviewable plans, synchronized views, routing, and product choices.'],['Administrators','Account, assignment, pricing, review, and publication oversight.'],['Clients','Clearer published layouts, costs, and downloadable outputs.'],['Future researchers','A reference workflow for reviewed floor-plan estimation.']],{w:1050,y:290,gap:139,size:32,bodySize:29});
}
{
 const s=await page(7,'Time and Place of the Study',{width:1300});await picture(s,10,1500,0,420,220);await motif(s,{x:1780,y:70,w:90});
 table(s,[['Period','Activities'],['January–April 2026','Literature, consultation, requirements, and workflow analysis'],['May 2026','Interface prototyping'],['August–November 2026','Development/integration and October–November workflow additions'],['Planned','Formal evaluation and remaining acceptance work']],[420,1320],{y:280,h:495,size:31});
 text(s,'Diagram dates: September Week 1 is the scheduling fallback when original creation dates are uncertain.',90,815,1730,85,30,true,C.blue);
 text(s,'Development: San Nicolas 3, Bacoor\nDocumentation: Villa Esperanza, Molino 2, Bacoor\nConsultation: CvSU–Bacoor and VED Electrical Services',90,920,1670,110,27,false,C.gray);
}
{
 const s=await page(8,'Scope and\nLimitations',{dark:true,left:75,width:590,size:66,height:200});
 rect(s,660,0,1260,1080,C.bg);await picture(s,19,75,390,510,540);await motif(s,{x:500,y:920,w:90});
 rows(s,[['SUPPORTED','Residential and small commercial plans; JPEG/PNG/PDF; reviewed or endorsed manual layouts; shared 2D/3D; routing, BOMs, estimates, PDFs.'],['ACCESS','Designer drafts stay private. Clients see associated Admin-published outputs.'],['LIMITATIONS','No direct DWG or hard-copy upload. Missing dimensions, source quality, and concealed routes require review.'],['MATERIAL PLANNING','No labor costing, full code certification, or permit-ready electrical plans.']],{x:740,y:110,w:1060,gap:200,size:32,bodySize:31});
 text(s,'Production VLM acceptance and formal evaluation remain pending.',740,935,1020,100,30,true,C.blue);
}
// Reference-review pages use photo-led Canva compositions, rather than repeated cards.
const reviewLists={
9:[['Xu et al. (2025)','Detection, segmentation, and recognition need integration.'],['Brozovsky et al. (2024)','Digital technology adoption across architecture, engineering, and construction.'],['Karadimos & Anthopoulos (2024)','Taxonomy of machine-learning methods for construction estimation.'],['Sepasgozar et al. (2022)','BIM and digital practices for cost management.'],['Jafary et al. (2026)','AI/ML integration with BIM quantity and cost estimation.']],
10:[['Santos & Jocson (2024)','Philippine AI adoption, data readiness, and workforce needs.'],['DPWH DO 01 (2023)','Structured construction-material price data.'],['DPWH DO 49 (2024)','Price-data preparation, validation, and publication.'],['DPWH DO 125 (2025)','Consistent material, labor, and equipment-rate references.'],['Mata et al. (2024)','BIM system quality, interfaces, and acceptance in Philippine AEC.']],
11:[['Jakubik et al. (2022)','Human review of uncertain floor-plan detections.'],['Yan et al. (2025)','BIM electrical connectivity and cable routing.'],['Abdelsalam et al. (2026)','Traceable BIM quantities and construction-cost matching.'],['Chang et al. (2025)','Raster floor-plan recognition linked to 3D reconstruction.'],['Ekeke et al. (2025)','Symbol recognition and graph-based wiring design.']],
12:[['Sampang et al. (2024), Web-Concise','Web material listing, quantities, and estimation.'],['Beloso & Silva (2023), BIM Cost Calculator','Explicit parameters for BIM-service costing.'],['Lucagbo et al. (2026)','Java estimates with independent quantity/cost validation.'],['Gorro et al. (2024)','Computer vision with obstacle-aware A* pathfinding.'],['Saladaga et al. (2026)','Browser-based estimates and print-ready outputs.']]
};
for(const n of [9,10,11,12]){
 const title=outline.slides[n-1].title;
 if(n===11){const s=await page(n,title,{dark:true,width:1320});await picture(s,25,1340,315,510,570,'contain');rows(s,reviewLists[n],{x:90,y:285,w:1190,gap:141,size:34,bodySize:30,dark:true});}
 else{const s=await page(n,title,{left:620,width:1180,size:62});await picture(s,n===9?8:n===10?12:9,0,0,520,1080);await motif(s,{x:345,y:870,w:125});rows(s,reviewLists[n],{x:620,y:285,w:1180,gap:141,size:32,bodySize:30});}
}
for(const number of [13,14]){
 const s=await page(number,number===13?'Comparison of Related\nForeign Studies':'Comparison of Related\nLocal Studies',{width:1330,size:60,height:145});
 await picture(s,number===13?15:16,1510,0,410,230);await motif(s,{x:1780,y:70,w:90});
 table(s,[['Study','Author / year','Method','Contribution'],...outline.slides[number-1].points.map(p=>p.split(' | '))],[440,350,390,560],{y:280,h:680,size:28});
 text(s,`Source: revised Chapter 2, Table ${number===13?1:2}. Findings belong to the cited studies, not VED evaluation results.`,90,990,1660,50,24,false,C.gray);
}
{
 const s=await page(15,'VED and the Reviewed Systems');
 const labels=['Floor-plan / symbol detection','Electrical symbol recognition','Automated routing','Wire / conduit length','Quantity takeoff / BOM','Automated cost estimation','2D layout visualization / editing','3D visualization'];
 table(s,[matrix.columns,...matrix.rows.map((r,i)=>[labels[i],...Array.from({length:10},(_,j)=>r.included_in.includes('S'+(j+1))?'✓':''),'✓'])],[530,...Array(11).fill(110)],{y:270,h:590,size:27,highlightLast:true});
 text(s,'✓ = reported feature. Blank = not marked in the review; it does not prove absence. The matrix establishes no measured VED advantage.',90,890,1740,75,26,true,C.blue);
 text(s,'S1 Jakubik (2022)  /  S2 Yan (2025)  /  S3 Abdelsalam (2026)  /  S4 Chang (2025)  /  S5 Ekeke (2025)\nS6 Sampang (2024)  /  S7 Beloso & Silva (2023)  /  S8 Lucagbo (2026)  /  S9 Gorro (2024)  /  S10 Saladaga (2026)',90,985,1650,70,23,false,C.gray);
}
{
 const s=await page(16,'Research Gap and\nVED’s Contribution',{dark:true,width:1130,size:65});await picture(s,4,1270,0,650,1080);await motif(s,{x:1690,y:840,w:150});
 rows(s,[['REVIEWED WORK','Detection, BIM, visualization, routing, and estimation in different contexts.'],['VED WORKFLOW','Designer-reviewed layouts, measured routes, stored prices, and saved material estimates.'],['COMPANY PROCESS','Client requests, Admin assignment/publication, endorsed manual drawing, and private conversations.']],{x:90,y:340,w:1090,gap:178,size:34,bodySize:33,dark:true});
 text(s,'Accuracy and user acceptance still require\nindependent evaluation.',90,920,1080,100,33,true,C.amber);
}
{
 const s=await page(17,'Adapted Scrum-Based Agile',{width:1230,size:63});await picture(s,11,1450,0,470,1080);await motif(s,{x:1740,y:870,w:120});
 const phases=['PLAN','DESIGN','DEVELOP','TEST','DEPLOY','REVIEW'];
 phases.forEach((p,i)=>{const x=90+(i%3)*430,y=285+Math.floor(i/3)*175;rect(s,x,y,380,135,i<4?C.blue:C.navy);text(s,String(i+1).padStart(2,'0'),x+24,y+16,70,45,26,true,'#BFE7F7');text(s,p,x+24,y+65,330,55,36,true,C.white);});
 text(s,'Feedback returns to the backlog. Six sprints cover discovery, architecture, foundations, integration, QA, and reporting/evaluation.',90,630,1240,105,31,false,C.gray);
 text(s,'IMPLEMENTED',90,775,300,45,30,true,C.blue);text(s,'Managed roles, reviewed layouts, routing/costing foundations, workflow additions, PDF downloads.',420,775,920,110,29);
 text(s,'PLANNED',90,895,300,45,30,true,C.blue);text(s,'Production VLM acceptance, formal test documents, full regression, respondent evaluation.',420,895,920,100,29);
 text(s,'Local development is documented. Completed public deployment is not established.',90,1015,1260,45,22,false,C.gray);
}
{
 const s=await page(18,'Materials and\nDevelopment Environment',{width:1280,size:62});await picture(s,20,1470,0,450,1080);await motif(s,{x:1740,y:870,w:120});
 rows(s,[['HARDWARE','Ryzen 7 7435HS, 16 GB RAM, RTX 3050 Laptop GPU, 512 GB NVMe, Windows 11. Support: i3-1115G4/8 GB and Latitude 5300, i3-8145U/8 GB.'],['FRONTEND','React/Vite, React-Konva, Three.js/React Three Fiber, React-PDF.'],['BACKEND AND DATA','Python, FastAPI/Uvicorn, SQLAlchemy/PyMySQL, MySQL.'],['ANALYSIS AND CHECKS','OpenCV, Pillow, pypdfium2, YOLO baseline, local multimodal interfaces, Vitest and Python tests.']],{x:90,y:310,w:1260,gap:176,size:32,bodySize:30});
}
{
 const s=await page(19,'Proposed Participants');
 rect(s,0,260,430,820,C.blue);text(s,'23',70,360,300,185,154,true,C.white);text(s,'PROPOSED\nRESPONDENTS',70,585,310,130,35,true,C.white);await motif(s,{x:75,y:830,w:150});
 table(s,[['Group','Count','Percent','Evaluation role'],['VED personnel','3','13.04%','Operational and workflow assessment'],['IT professionals','10','43.48%','Technical system assessment'],['Clients','10','43.48%','Client interfaces and published outputs'],['TOTAL','23','100%','Proposed sample']],[315,135,190,680],{x:500,y:300,h:540,size:29});
 text(s,'Purposive sampling. Formal respondent evaluation\nhas not yet been conducted.',500,900,1240,120,34,true,C.blue);
}
{
 const s=await page(20,'Planned Evaluation and\nStatistical Treatment',{width:1450,size:60,height:140});await picture(s,24,1620,55,210,240,'contain');
 text(s,'PERCENTAGE',90,290,770,40,29,true,C.blue);text(s,'P = (f / n) × 100',90,350,770,65,48,true);text(s,'n = relevant valid-response total',90,430,770,45,28);
 text(s,'WEIGHTED MEAN',1010,290,770,40,29,true,C.blue);text(s,'x̄ = Σ(fᵢxᵢ) / N',1010,350,770,65,48,true);text(s,'N = valid responses for the item',1010,430,770,45,28);
 table(s,[['Rating','Mean interval','Interpretation'],['5','4.50–5.00','Excellent'],['4','3.50–4.49','Very Good'],['3','2.50–3.49','Good'],['2','1.50–2.49','Fair'],['1','1.00–1.49','Poor']],[260,600,880],{y:520,h:370,size:29});
 text(s,'Applicable ISO/IEC 25010 criteria: functional suitability, usability, performance efficiency.\nPlanned procedures; no final respondent ratings or AI accuracy are reported.',90,940,1630,110,27,false,C.gray);
}
{
 const s=await page(21,'Key Features of VED',{left:620,width:1190});await picture(s,5,0,0,520,1080);await motif(s,{x:335,y:850,w:130});
 rows(s,[['PROJECT ACCESS','Client requests/files, Admin assignment, selected publication.'],['SHARED WORKSPACE','Uploads or endorsed manual plans, reviewed 2D/3D, source artwork, device choices, and batch edits.'],['MATERIAL ESTIMATES','Measured routes, BOMs, captured prices, explicit missing quotes, PDF downloads.'],['COORDINATION','Review comments, shared defaults, project archiving, and participant-restricted conversations.']],{x:620,y:300,w:1180,gap:175,size:34,bodySize:32});
}
{
 const s=newSlide(22,true);await picture(s,1,0,0,1920,1080);rect(s,0,0,1020,1080,C.navy);await motif(s,{x:1670,y:790,w:160});
 text(s,'THANK\nYOU',90,230,870,300,130,true,C.white);text(s,'Questions?',90,610,820,95,66,true,C.amber);text(s,'VED ELECTRICAL SERVICES',90,920,820,55,32,true,C.white);text(s,'AI-Driven Floor Plan Analysis and 3D Visualization',90,985,820,55,27,false,'#A9DDF2');
}
for(let n=2;n<=21;n++)text(deck.slides.items[n-1],String(n).padStart(2,'0'),1790,1008,70,40,25,true,[6,11,16,17,18].includes(n)?C.white:C.blue,'right');
await (await PresentationFile.exportPptx(deck)).save(path.join(here,'canva-asset-redesign-candidate.pptx'));
console.log(JSON.stringify({slides:deck.slides.items.length,template:'Blue Modern Architecture Presentation by Maisyah',libraryAssets:21,nativeTableSlides:[7,13,14,15,19,20]}));
