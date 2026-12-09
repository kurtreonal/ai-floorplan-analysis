import fs from 'node:fs/promises';
import {PresentationFile,FileBlob} from 'file:///C:/Users/kupal/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs';
const deck=await PresentationFile.importPptx(await FileBlob.load('C:/Users/kupal/Downloads/VED Chapters 1–3 — Canva Asset Redesign.pptx'));
const detail=await deck.inspect({kind:'slide,shape,textbox,image,table',maxChars:350000});
await fs.writeFile('C:/Users/kupal/Documents/ai-floorplan-analysis/docs/presentations/ved-thesis-20261104/.build/current-canva-inspect.ndjson',detail.ndjson);
const s=deck.slides.items[0];
console.log(JSON.stringify({slides:deck.slides.items.length,slideId:s.id,shapes:s.shapes.items.map(a=>({id:a.id,position:a.position,text:String(a.text),fill:a.fill})),images:s.images.items.map(a=>({id:a.id,position:a.position,frame:a.frame,alt:a.alt}))}));
