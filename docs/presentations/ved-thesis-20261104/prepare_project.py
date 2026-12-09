from pathlib import Path
from docx import Document
import json

base=Path(__file__).resolve().parent
outline=json.loads((base/'outline/slide-outline.json').read_text())
lines=['# VED Electrical Services — Draft Presentation Outline','',
       'Content: revised linked VED Chapters 1–3. ANATOLENS is a guide to topics and sequence only; the VED design will be original.','',
       'Format: 22 slides, 16:9 landscape. Keep text, tables, charts, and the high-level system diagram editable.','',
       'Design: warm white and deep navy with electrical amber and restrained teal. Use large typography, clean editorial spacing, and clearly labeled evidence.','']
for slide in outline['slides']:
    lines += [f"## {slide['number']:02}. {slide['title']}",'',slide['description'],'']
    lines += ['- '+p for p in slide['points']]
    lines += ['', '**Source:** '+slide['source'], '']
(base/'outline/SLIDE-OUTLINE.md').write_text('\n'.join(lines),encoding='utf-8')
document=Document('C:/Users/kupal/Downloads/VED-Chapter-2-Revised-Highlighted-2026-11-04.docx')
table=document.tables[4]
matrix=[]
for row in table.rows[2:]:
    cells=[' '.join(cell._tc.xpath('.//w:t/text()')).strip() for cell in row.cells]
    matrix.append({'feature':cells[0],'included_in':[f'S{i}' for i,value in enumerate(cells[1:11],1) if '✓' in value], 'VED_included':'✓' in cells[11]})
data={'columns':['Feature']+[f'S{i}' for i in range(1,11)]+['VED'], 'rows':matrix,
      'legend':{'S1':'Jakubik et al. (2022)','S2':'Yan et al. (2025)','S3':'Abdelsalam et al. (2026)','S4':'Chang et al. (2025)','S5':'Ekeke et al. (2025)','S6':'Sampang et al. (2024), Web-Concise','S7':'Beloso and Silva (2023)','S8':'Lucagbo et al. (2026)','S9':'Gorro et al. (2024)','S10':'Saladaga et al. (2026)'},
      'note':'Reported features only. Unmarked does not prove absence. No measured VED performance advantage is established.'}
(base/'assets').mkdir(exist_ok=True)
(base/'assets/comparison-matrix.json').write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
sources='''# Context and source map

Primary content sources (read-only):

- Chapter 1: https://docs.google.com/document/d/1mKCWrnWCwYbDmCsJuPzwI8eCORo8ME9Qwu0Ni1IQVLM/edit
- Chapter 2: https://docs.google.com/document/d/1fTe_bQ_ESjha14hwErA0KxvI_M8HaFL5KwaFM5qgxII/edit
- Chapter 3: https://docs.google.com/document/d/1DlVrwJXXSj_IdZi-vvR143wwzOAyStYqq9FRAgA2Qt0/edit

The context folder stores text snapshots of these linked documents and copies of the revised Word chapters. The linked text is authoritative if it differs from a local copy.

ANATOLENS SLIDES.pdf is a 22-page structural reference only. Its subject, people, research findings, percentages, participant counts, methodology, and visual identity are not VED content.

Evidence rules:

- The 5–10 monthly projects/services and 3–4 day manual estimate for a larger multi-floor project are interview observations from Chapter 1, not measured system improvements.
- The evaluation sample is proposed: 3 VED personnel, 10 IT professionals, and 10 Clients (23 total).
- Formal respondent evaluation, final AI accuracy, production VLM acceptance, and a complete public deployment are not reported as finished.
- Literature comparisons preserve the manuscript's listed sources and reported feature marks. The comparison is not evidence of proven VED superiority.
- No Google Drive original or revised source document is edited by this presentation task.
'''
(base/'context/SOURCE-MAP.md').write_text(sources,encoding='utf-8')
brief='''# Original VED presentation design

- 16:9 landscape, 22 slides following the supplied ANATOLENS topic sequence.
- Original engineering identity: deep navy #142B3B, warm white #FAF9F5, amber #F3B229, restrained teal #127A7A.
- Prefer Montserrat or a similarly clear geometric sans for titles and DM Sans for body text. Do not imitate ANATOLENS' fonts or ornaments.
- Large slide titles and readable body text; shorten wording before reducing type size. Keep tables at a readable presentation size.
- Use flat editorial layouts, restrained color fields, and technical hierarchy. Avoid dashboard cards and decorative clutter.
- Keep all text, comparative tables, participant data, statistical formulas, and the high-level module diagram independently editable.
- Use a few relevant electrical-plan visuals only if they add context. Do not present generated art as a real VED screenshot or project.
- Include citations in speaker notes where supported. Keep material caveats visible beside the affected claim.
- Do not invent a defense date, logo, technical critic, survey result, model metric, or unsupported function.
'''
(base/'outline/DESIGN-BRIEF.md').write_text(brief,encoding='utf-8')
print('Prepared 22-slide outline, design brief, exact comparison matrix, and source map.')
