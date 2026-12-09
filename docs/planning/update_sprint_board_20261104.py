"""Content-only revision of the attached six-page native sprint board."""
from pathlib import Path
from urllib.parse import quote,unquote
from zipfile import ZipFile,ZIP_DEFLATED
import xml.etree.ElementTree as E
from PIL import Image,ImageDraw,ImageFont,PngImagePlugin
import copy,json,math,html,hashlib,subprocess

HERE=Path(__file__).resolve().parent
OUT=HERE/'update-20261104'
SOURCE=OUT/'source/original.drawio'
REPO=HERE.parents[1]
mx=E.parse(SOURCE).getroot();original=copy.deepcopy(mx)
DATE='2026-11-04'
UPDATES=[
dict(focus='Workflow Requirements',
 goal='Update the VED backlog for managed accounts, project intake, manual planning and approved Client access.',
 activities=[
  'Define Admin, Designer and Client access, pending intake and approved-only project sharing.',
  'Include uploads, manual drawings, design review, routes, BOMs, PDFs and messaging in the backlog.',
  'Set acceptance criteria for saved versions, preserved originals, captured costs and private drafts.',
 ],milestone='Updated role and workflow backlog with acceptance criteria for intake, planning, publication and exports.',
 state='Documented; review pending',
 evidence=['AGENTS.md','docs/CREATE_FROM_SCRATCH.md','docs/INBOX_UX_UPDATE.md','docs/CONTACT_AND_PDF_EXPORTS.md']),
dict(focus='Workflow and Data Contracts',
 goal='Align the architecture for Client sharing, manual drawings and versioned planning data.',
 activities=[
  'Map managed sign-in, Client intake, Admin assignment and approved-only project viewing.',
  'Keep one geometry model for manual/uploaded plans, 2D/3D, routing and captured estimates.',
  'Align records and interfaces for source artwork, product choices, inbox threads and PDF exports.',
 ],milestone='Updated workflow and data contracts for account roles, shared geometry, publication, messaging and exports.',
 state='Contracts in place; review pending',
 evidence=['backend/app/models/client_workflow.py','backend/app/models/contact_message.py',
  'backend/app/services/manual_floor_plan_service.py','backend/app/services/client_workflow_service.py',
  'backend/app/repositories/contact_repository.py','frontend/src/features/estimation/pdfReportData.js']),
dict(focus='Platform and Workflow Foundations',
 goal='Support managed access, assigned projects, safe source handling and durable workspace records.',
 activities=[
  'Use Admin-managed passwords and linked Google sign-in; preserve role and session checks.',
  'Capture Client requests, budgets, plan availability, Admin instructions and Designer assignment.',
  'Keep validated originals, job recovery, version checks and retry-safe manual-plan creation.',
  'Reuse records for the Admin overview, comments and inbox.',
 ],milestone='Managed access and project intake with preserved sources, durable saves, scoped messages and Admin oversight.',
 state='Implemented; regression pending',
 evidence=['backend/app/services/local_accounts.py','backend/app/services/client_intake_service.py',
  'backend/app/services/client_workflow_service.py','backend/app/services/manual_floor_plan_service.py',
  'backend/app/services/contact_service.py','backend/app/services/project_comments.py',
  'frontend/src/features/admin/AdminDashboard.jsx','frontend/src/features/admin/useAdminOverview.js']),
dict(focus='Planning Integration',
 goal='Connect manual/uploaded plans, shared 2D/3D editing, selected products, routing and backend BOMs.',
 activities=[
  'Create endorsed blank drawings or review uploaded plans; keep AI proposals subject to Designer correction.',
  'Use shared 2D/3D geometry, source legend artwork, multi-selection, batch edits and measured wire paths.',
  'Save compatible brand/model choices with authored 3D previews; keep routes and measurements explicit.',
  'Generate backend BOMs from selected products and captured prices; label partial or unquoted costs.',
 ],milestone='Integrated manual/uploaded planning, shared 2D/3D editing, device selection, routing and priced BOMs.',
 state='In progress; validation pending',timeline='October 2026\nUpdates recorded: Nov 2026',
 evidence=['frontend/src/features/projects/ProjectFloorUploadPanel.jsx','frontend/src/features/detection-review/DemoInterpretationPage.jsx',
  'frontend/src/features/detection-review/BatchSelectionEditor.jsx','frontend/src/features/detection-review/DeviceBrandEditor.jsx',
  'frontend/src/features/detection-review/legendArtwork.js','frontend/src/features/detection-review/wireLength.js',
  'backend/app/services/draft_device_pricing.py','docs/DEVICE_BRAND_REFINEMENTS.md',
  'docs/LEGEND_ARTWORK_AND_FLOOR_UI.md','docs/WORKSPACE_SELECTION_AND_BRAND_VISUALS.md']),
dict(focus='Regression Review and Stabilization',
 goal='Validate access, editing, product pricing, messaging and exports against the current workflow.',
 activities=[
  'Regress blank-plan permissions, Client publication access, project instructions and private conversations.',
  'Test multi-selection, batch edits, brand auto-save, undo/redo, save/reload and artwork visibility.',
  'Check exact-product quote basis, partial BOM totals and CSV/XLSX/PDF output against backend data.',
  'Review Admin dashboard, password feedback and mobile dialogs; close full-regression gaps.',
 ],milestone='Recorded authorization, editor, pricing, PDF and responsive checks, with failed or untested paths listed.',
 state='In progress; full regression pending',timeline='October 2026\nUpdates recorded: Nov 2026',
 evidence=['docs/INBOX_UX_UPDATE.md','docs/ADMIN_UX_REFINEMENTS.md','docs/ADMIN_DASHBOARD.md',
  'docs/DEVICE_BRAND_REFINEMENTS.md','docs/CONTACT_AND_PDF_EXPORTS.md',
  'docs/WORKSPACE_SELECTION_AND_BRAND_VISUALS.md','docs/U_VLM_PROGRESS.md']),
dict(focus='Delivery and User Acceptance',
 goal='Complete delivery checks for published outputs, PDF exports, audit history and user acceptance.',
 activities=[
  'Provide browser PDF exports for BOMs and cost estimates from backend or captured version data.',
  'Include Admin overview, audit activity, review comments and private Inbox/Sent in handover.',
  'Run user acceptance across managed sign-in, project intake, blank planning and approved Client views.',
  'Confirm deployment and independent AI/release approval before marking the system ready for go-live.',
 ],milestone='PDF exports and review communication in place; final user acceptance, deployment and AI release evidence pending.',
 state='PDFs implemented; release pending',
 evidence=['frontend/src/features/estimation/PDFExportButton.jsx','frontend/src/features/estimation/EstimateDocument.js',
  'frontend/src/features/estimation/pdfReportData.js','frontend/src/features/projects/ApprovedClientBOM.jsx',
  'frontend/src/features/admin/AdminDashboard.jsx','backend/app/api/routes/client_workflow.py',
  'docs/CONTACT_AND_PDF_EXPORTS.md','docs/LOCAL_VLM_MIGRATION_PLAN.md']),
]

FONT={};CHANGES=[];FIT=[]
def style(c):
    return dict(s.split('=',1) if '=' in s else (s,'1') for s in c.get('style','').split(';') if s)
def font(size,bold):
    key=(size,bold)
    if key not in FONT:FONT[key]=ImageFont.truetype('C:/Windows/Fonts/'+('arialbd.ttf' if bold else 'arial.ttf'),round(size))
    return FONT[key]
def wrap(value,width,size,bold):
    result=[]
    for para in value.split('\n'):
        line=''
        for word in para.split():
            proposed=(line+' '+word).strip()
            if line and font(size,bold).getlength(proposed)>width:result.append(line);line=word
            else:line=proposed
        result.append(line)
    assert all(font(size,bold).getlength(line)<=width for line in result),(value,width)
    return result
def replace(c,value,page,kind):
    s=style(c);g=c.find('mxGeometry');size=float(s.get('fontSize',12));bold=int(s.get('fontStyle','0'))&1
    padding=float(s.get('spacing','0'));width=float(g.get('width'))-2*padding-4
    lines=wrap(value,width,size,bold);leading=size+6
    assert len(lines)*leading<=float(g.get('height'))-2*padding+2,('Overflow',page,kind,value,lines,g.attrib)
    before=c.get('value');after='\n'.join(lines);c.set('value',after)
    CHANGES.append({'page':page,'cell':c.get('id'),'kind':kind,'before':before,'after':after})
    FIT.append({'page':page,'cell':c.get('id'),'lines':len(lines),'font_size':size,'height':float(g.get('height'))})

for number,(diagram,update) in enumerate(zip(mx,UPDATES),1):
    cells=diagram.findall('./mxGraphModel/root/mxCell')
    left=[c for c in cells if c.get('parent')==f'panel-{number}-0' and c.get('value')]
    focus=next(c for c in left if c.get('value').startswith('Focus:'))
    goal=next(c for c in left if c.get('value').startswith('Goal:'))
    replace(focus,'Focus: '+update['focus'],number,'focus');replace(goal,'Goal: '+update['goal'],number,'goal')
    fs=float(style(focus)['fontSize'])
    assert float(focus.find('mxGeometry').get('y'))+len(focus.get('value').split('\n'))*(fs+6)<=float(goal.find('mxGeometry').get('y'))-8,('Focus touches goal',number)
    activities=[c for c in cells if c.get('parent')==f'panel-{number}-1' and c.get('value') not in (None,'','ACTIVITIES')]
    activities.sort(key=lambda c:float(c.find('mxGeometry').get('y','0')))
    assert len(activities)==len(update['activities'])
    for c,value in zip(activities,update['activities']):replace(c,value,number,'activity')
    milestone=next(c for c in cells if c.get('parent')==f'panel-{number}-2' and c.get('value') not in (None,'','MILESTONE DELIVERABLE'))
    replace(milestone,update['milestone'],number,'milestone')
    state=next(c for c in cells if c.get('value','').startswith('Current:'))
    replace(state,'Current: '+update['state'],number,'status')
    if update.get('timeline'):
        timeline=next(c for c in cells if c.get('value') and c.get('parent')=='1' and c.find('mxGeometry').get('x')=='434' and c.find('mxGeometry').get('y')=='715')
        replace(timeline,update['timeline'],number,'timeline')
    footer=next(c for c in cells if c.get('value','').startswith('VED Electrical Services | Snapshot:'))
    replace(footer,'VED Electrical Services | Snapshot: 04 Nov 2026 | Local changes included | Sprint windows retained; final dates TBD',number,'snapshot')

def fingerprint(element):
    return (element.tag,tuple(sorted((k,v) for k,v in element.attrib.items() if k!='value')),tuple(fingerprint(c) for c in element))
assert fingerprint(mx)==fingerprint(original),'Template design or geometry changed'
changed_ids={(c['page'],c['cell']) for c in CHANGES}
for n,(before,after) in enumerate(zip(original,mx),1):
    prior={c.get('id'):c for c in before.findall('.//mxCell')}
    ids=[c.get('id') for c in after.findall('.//mxCell')];assert len(ids)==len(set(ids))
    for c in after.findall('.//mxCell'):
        for a in ('parent','source','target'):
            if c.get(a):assert c.get(a) in ids
        if (n,c.get('id')) not in changed_ids:assert c.get('value')==prior[c.get('id')].get('value')

# Render the unchanged native shapes and their updated text, using source styles.
E.register_namespace('', 'http://www.w3.org/2000/svg')
svg_pages=[];images=[];pngs=[]
name='VED-Sprint-Planning-Updated-2026-11-04'
native=OUT/(name+'.drawio');E.ElementTree(mx).write(native,encoding='utf-8',xml_declaration=True)
for number,diagram in enumerate(mx,1):
    root=diagram.find('./mxGraphModel/root');cells={c.get('id'):c for c in root.findall('mxCell')}
    children={}
    for c in cells.values():children.setdefault(c.get('parent'),[]).append(c)
    image=Image.new('RGB',(1400,980),'white');pen=ImageDraw.Draw(image)
    svg=['<svg xmlns="http://www.w3.org/2000/svg" width="1230" height="925" viewBox="85 46 1230 925"><rect width="1400" height="980" fill="white"/>']
    def render(c,px=0,py=0):
        if c.get('vertex')!='1':return
        g=c.find('mxGeometry');s=style(c)
        x=px+float(g.get('x','0'));y=py+float(g.get('y','0'));w=float(g.get('width'));h=float(g.get('height'))
        if 'group' in s:
            for child in children.get(c.get('id'),[]):render(child,x,y)
            return
        fill=s.get('fillColor','white');stroke=s.get('strokeColor','#000000')
        if 'text' not in s:
            if 'ellipse' in s:
                svg.append(f'<ellipse cx="{x+w/2}" cy="{y+h/2}" rx="{w/2}" ry="{h/2}" fill="{fill}" stroke="{stroke}"/>')
                pen.ellipse((x,y,x+w,y+h),fill=None if fill=='none' else fill,outline=None if stroke=='none' else stroke)
            else:
                r=min(w,h)*float(s.get('arcSize',20))/200 if s.get('rounded')=='1' else 0
                svg.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}"/>')
                pen.rounded_rectangle((x,y,x+w,y+h),radius=r,fill=None if fill=='none' else fill,outline=None if stroke=='none' else stroke)
        value=c.get('value','')
        if value:
            size=float(s.get('fontSize',12));bold=int(s.get('fontStyle','0'))&1;pad=float(s.get('spacing',0))
            lines=wrap(value,w-2*pad,size,bold);leading=size+6
            assert len(lines)*leading<=h-2*pad+2,('Rendered overflow',number,c.get('id'),value)
            ty=y+pad if s.get('verticalAlign','middle')=='top' else y+(h-len(lines)*leading)/2
            color=s.get('fontColor','#000000')
            for line in lines:
                fw=font(size,bold).getlength(line)
                tx=x+pad if s.get('align','center')=='left' else x+w-pad-fw if s.get('align')=='right' else x+(w-fw)/2
                svg.append(f'<text data-cell="{c.get("id")}" x="{tx}" y="{ty+size}" font-family="Arial,sans-serif" font-size="{size}" font-weight="{700 if bold else 400}" fill="{color}">{html.escape(line)}</text>')
                pen.text((tx,ty),line,font=font(size,bold),fill=color);ty+=leading
    for c in children.get('1',[]):render(c)
    svg.append('</svg>');svg_text=''.join(svg);svg_pages.append(svg_text)
    (OUT/f'sprint-{number}.svg').write_text(svg_text,encoding='utf-8')
    image=image.crop((85,46,1315,971));images.append(image)
    single=E.Element('mxfile',{'host':'app.diagrams.net','type':'device'});single.append(copy.deepcopy(diagram))
    meta=PngImagePlugin.PngInfo();meta.add_text('mxfile',quote(E.tostring(single,encoding='unicode'),safe="~()*!.'"))
    png=OUT/f'sprint-{number}.drawio.png';image.save(png,pnginfo=meta);pngs.append(png)
    assert len(E.fromstring(unquote(Image.open(png).info['mxfile'])).findall('.//mxCell'))==len(cells)

thumbs=[]
for image in images:
    thumb=image.copy();thumb.thumbnail((615,463));thumbs.append(thumb)
overview=Image.new('RGB',(1250,3*483+20),'#DDDDDD')
for i,t in enumerate(thumbs):overview.paste(t,(10+(i%2)*625,10+(i//2)*483))
overview.save(OUT/'overview.png')
(OUT/'preview.html').write_text('<!doctype html><meta charset="utf-8"><title>VED Sprint Planning</title><style>body{margin:20px;background:#ddd;font-family:Arial}section{max-width:1230px;margin:0 auto 24px;background:white}svg{display:block;width:100%;height:auto}@media print{body{margin:0;background:white}section{break-after:page;margin:0}}</style>'+''.join('<section>'+s+'</section>' for s in svg_pages),encoding='utf-8')

evidence_paths=sorted({p for update in UPDATES for p in update['evidence']})
manifest=[{'path':p,'sha256':hashlib.sha256((REPO/p).read_bytes()).hexdigest()} for p in evidence_paths]
zip_source=Path('C:/Users/kupal/Downloads/SPRINT-20261103T165056Z-1-001.zip')
manifest.append({'path':str(zip_source),'sha256':hashlib.sha256(zip_source.read_bytes()).hexdigest()})
(OUT/'source-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
report={'pages':6,'snapshot_date':DATE,'template_geometry_styles_shapes_ids':'PASS - identical to attachment',
    'unmodified_team_titles_and_legends':'PASS','updated_text_fit':'PASS','all_text_fit':'PASS',
    'native_XML_and_references':'PASS','editable_PNG_metadata':'PASS','changed_text_cells':len(CHANGES),
    'current_features':'static source inspection; includes uncommitted working-tree changes',
    'sprint_dates':'Attachment dates retained; Nov update labels added to Sprints 4 and 5; no new completion/go-live dates',
    'application_tests':'NOT RUN - artifact-only update','diagrams_net_editor_import':'NOT TESTED'}
(OUT/'verification.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
(OUT/'content-changes.json').write_text(json.dumps(CHANGES,indent=2),encoding='utf-8')
(OUT/'updated-sprint-data.json').write_text(json.dumps({'date':DATE,'sprints':UPDATES,'fit':FIT},indent=2),encoding='utf-8')
readme='''# VED sprint planning board - 4 November 2026

Open VED-Sprint-Planning-Updated-2026-11-04.drawio in diagrams.net. It has the same six pages, object IDs, geometry, card layout, fonts, colours, team names and status legend as the attached SPRINT archive. Only focus, goal, activity, milestone, current-status, snapshot and two timeline-label values changed. Every native object remains editable. Each sprint-*.drawio.png also contains its own editable page.

## Evidence and status
Current source files and recent repository notes were inspected, including local uncommitted changes. Existing code now contains Admin-managed access; pending Client intake and Admin assignment; endorsed blank-plan creation without detector invocation; source artwork; shared 2D/3D editing; batch selection; automatic compatible device brand/model saving; backend BOMs/captured costs; browser React-PDF exports; participant-scoped message threads; Admin dashboard/activity and preserved review comments.

The board does not claim production AI accuracy, manufacturer-CAD fidelity, complete installed pricing, a fresh full-regression pass, formal user acceptance or completed deployment. QA and delivery activities describe remaining checks. Frontend PDF export is implemented and is distinguished from the earlier proposed stored-PDF/report-history backend work. No server report-history endpoint is invented. Local authored brand previews and dated component quotes do not establish exact physical replicas or complete installed prices.

Original sprint windows were supplied by the attachment, not reconstructed from Git. Jan-Feb, Mar-May and September remain unchanged. October remains on Sprints 4/5 with an explicit November update label. Sprint 6 retains its unconfirmed post-stabilization schedule. Snapshot date is 4 November 2026 (Asia/Manila); no new sprint completion dates or go-live dates are assigned. Team names are unchanged and no roles or responsibilities were invented.

Source evidence is listed per sprint in updated-sprint-data.json. source-manifest.json records file hashes; content-changes.json records every edited value. The release boundary is supported by LOCAL_VLM_MIGRATION_PLAN.md; recent implementation/limited verification is recorded in CREATE_FROM_SCRATCH.md, CONTACT_AND_PDF_EXPORTS.md, INBOX_UX_UPDATE.md, ADMIN_DASHBOARD.md, ADMIN_UX_REFINEMENTS.md, LEGEND_ARTWORK_AND_FLOOR_UI.md, DEVICE_BRAND_REFINEMENTS.md and WORKSPACE_SELECTION_AND_BRAND_VISUALS.md, alongside the corresponding implementation files.

PASS: exact template structure/geometry/styles preserved, six editable pages, all text fits existing boxes, unchanged team/title/legend values, native XML references and reopened editable PNG metadata. Previews were rendered for visual review. NOT RUN: application builds/tests/API mutations; this is a planning-artifact update. NOT TESTED: import in the diagrams.net application. No application code, database records, accounts, original drawings or source archive were changed.
'''
(OUT/'README.md').write_text(readme,encoding='utf-8')
with ZipFile(OUT/(name+'.zip'),'w',ZIP_DEFLATED) as z:
    for p in [native,*pngs,*[OUT/f'sprint-{i}.svg' for i in range(1,7)],OUT/'overview.png',OUT/'preview.html',OUT/'README.md',OUT/'verification.json',OUT/'source-manifest.json',OUT/'content-changes.json',OUT/'updated-sprint-data.json']:
        z.write(p,p.name)
print(json.dumps({'native':str(native),**report}),flush=True)
