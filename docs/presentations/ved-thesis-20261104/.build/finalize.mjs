import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const workspaceDir = 'C:/Users/kupal/Documents/ai-floorplan-analysis/docs/presentations/ved-thesis-20261104';
const skill = 'C:/Users/kupal/.codex/plugins/cache/openai-primary-runtime/presentations/26.1030.10813/skills/presentations';
const {finalizePresentation} = await import(pathToFileURL(path.join(skill,'container_tools/artifact_tool_utils.mjs')).href);
await fs.mkdir(path.join(workspaceDir,'output'),{recursive:true});
await fs.mkdir(path.join(workspaceDir,'.codex-finalizer'),{recursive:true});
const tables=[7,13,14,15,19,20];
const result=await finalizePresentation({
  workspaceDir,
  candidatePath:path.join(workspaceDir,'.build/ved-corrected-candidate.pptx'),
  finalPath:path.join(workspaceDir,'output/VED-Chapters-1-3-Presentation-2026-11-04.pptx'),
  pythonExecutable:'C:/Users/kupal/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe',
  integrityValidatorPath:path.join(skill,'container_tools/inspect_presentation_package_integrity.py'),
  layoutValidatorPath:path.join(skill,'container_tools/inspect_presentation_layout_geometry.py'),
  layoutArgs:['--expected-slide-size-emu','18288000,10287000','--validate-bullet-geometry','--validate-heading-fit',...tables.flatMap(n=>['--require-native-table-slide',String(n)])],
  explicitTotalSlideCount:22,
  requiredNativeTableOwnerSlides:tables,
  fontPolicy:{basis:'design',families:['Arial']},
  verifyArtifactToolImport:true,
  receiptPath:path.join(workspaceDir,'.codex-finalizer/validation.json')
});
console.log(JSON.stringify(result));
