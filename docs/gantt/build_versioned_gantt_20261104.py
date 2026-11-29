"""Editable Gantt: supplied research history plus dated Git/local update evidence."""
from pathlib import Path
from datetime import datetime,timezone,timedelta,date
from zipfile import ZipFile,ZIP_DEFLATED
from urllib.parse import quote,unquote
from PIL import Image,ImageDraw,ImageFont,PngImagePlugin
import xml.etree.ElementTree as E
import json,copy,subprocess,math,html,hashlib

HERE=Path(__file__).resolve().parent;REPO=HERE.parents[1]
OUT=HERE/'update-20261104';OUT.mkdir(exist_ok=True)
ASOF=date(2026,11,4);ZONE=timezone(timedelta(hours=8))
SOURCE=json.loads((HERE/'source-schedule.json').read_text(encoding='utf-8'))
def git(*args):return subprocess.check_output(['git',*args],cwd=REPO,text=True,encoding='utf-8').strip()
HEAD=git('rev-parse','HEAD');TAGS=git('tag','--list').splitlines()
PACKAGE=json.loads((REPO/'frontend/package.json').read_text(encoding='utf-8'))['version']
ALL=[]
for line in git('log','--first-parent','--reverse','--format=%H%x09%cI%x09%s').splitlines():
    sha,stamp,subject=line.split('\t',2)
    ALL.append({'sha':sha,'date':datetime.fromisoformat(stamp).astimezone(ZONE).date().isoformat(),'committed_at':stamp,'subject':subject})
def checkpoint(short):
    found=[c for c in ALL if c['sha'].startswith(short)]
    assert len(found)==1,(short,found)
    return found[0]
def slot(value):
    d=date.fromisoformat(value)
    assert d.year==2026 and d<=ASOF
    return d.month-1,min((d.day-1)//7,3)
def row(key,name,commits=(),state='RECORDED',detail='',local=None,evidence=()):
    points={slot(checkpoint(c)['date']):'git' for c in commits}
    if local:points[slot(local)]='local'
    return {'key':key,'name':name,'state':state,'detail':detail,'commits':[checkpoint(c) for c in commits],
            'local_observation':local,'evidence':list(evidence),'points':points}

DEV=[
row('15','System Foundation and Database',['63d4dd1','8d565c2','81ecd83'],detail='B1-B5: 20-21 Aug\nPRE12: 06 Sep / 81ecd83'),
row('16','Authentication and Project Management',['2c30cd8','a93e0c5'],detail='21-24 Aug / C2-D4\n2c30cd8 / a93e0c5'),
row('17','Initial Frontend Deployment Setup',['aa85421','aec4f62'],detail='21-23 Aug\nFrontend setup only; aa85421'),
row('18','Floor Plan Upload and Processing Framework',['35669b3','0e1624e','a7ebd60'],detail='24-27 Aug / E1-F4\n0e1624e / a7ebd60'),
row('19','AI / Computer Vision Pipeline',['454c76a','7c5d904','b02234f','85448ef','b8161be','cc78385'],
    state='RECORDED / OPEN GATE',detail='Aug-Oct YOLO/CV checkpoints\nIndependent accuracy unconfirmed'),
row('20','2D Geometry and Layout Editor',['638b0a4','69c2b14','2cbb1fe','a823ce5'],detail='K1-K5: 30 Aug-01 Sep\nEditor updates: 13-21 Oct'),
row('21','Detection Review and Symbol Correction',['544fab2','229be0c','9598675','f8dbc12','2cbb1fe'],detail='J2-J5: 29-30 Aug\nReview updates: 08-13 Oct'),
row('22','3D Visualization and 2D-3D Synchronization',['c934823','0a18993','cfd3f4b','319090b','00a37a7','60fb8a4'],
    detail='L1-L5: 02-19 Sep\n3D/Studio updates: 08-30 Oct'),
row('23','VLM Interpretation, Review and Validation',['8c73183','a578fae','a44a97e','ed67dc2','aed0768'],
    state='TOOLING / OPEN GATE',detail='U1-U14 code: 07-14 Sep\nTooling is not production approval'),
row('24','Electrical Routing',['6700ea2','9351e32','84eda30','05e821d','144e7fa','20a3db9'],
    detail='M1-M7: 19 Sep\nRouting updates: 08-19 Oct'),
row('25','Materials and Estimation Data Foundation',['c2a5407','292e4b0','3ffb7c9','9449a44'],
    detail='Catalog/history: 20 Sep\nClient/item prices: 20-21 Oct'),
row('26','Estimation Snapshots / Planning',['4fc1202','cfac623','2cbb1fe','1924176'],
    detail='O1-O2: 20 Sep\nBOM refinements: 13-21 Oct'),
row('managed','Managed Client-Admin-Designer Workflow',['60fb8a4'],state='GIT + LOCAL UPDATE',
    detail='30 Oct / 60fb8a4\nLocal revisions observed 04 Nov',local='2026-11-04',
    evidence=['docs/PUBLICATION_20261030.md','backend/app/services/client_workflow_service.py','backend/app/services/client_intake_service.py']),
row('manual','Manual Floor Plans / Create from Scratch',state='LOCAL UPDATE',detail='Observed 04 Nov; uncommitted\nAssigned Designer; no detector',local='2026-11-04',
    evidence=['docs/CREATE_FROM_SCRATCH.md','backend/app/services/manual_floor_plan_service.py','backend/app/api/routes/manual_floor_plans.py']),
row('admin','Admin Dashboard, Defaults and Review Comments',state='LOCAL UPDATE',detail='Observed 04 Nov; uncommitted\nOverview, settings and feedback',local='2026-11-04',
    evidence=['docs/ADMIN_DASHBOARD.md','docs/ADMIN_UX_REFINEMENTS.md','frontend/src/features/admin/AdminDashboard.jsx','backend/app/services/project_comments.py']),
row('artwork','Source Legend Artwork and Device Library',state='LOCAL UPDATE',detail='02 Nov note; uncommitted\nArtwork and compact floor controls',local='2026-11-02',
    evidence=['docs/LEGEND_ARTWORK_AND_FLOOR_UI.md','backend/app/services/legend_glyph_service.py','frontend/src/features/detection-review/legendArtwork.js']),
row('devices','Batch Editing, Device Brands and SKU Pricing',state='LOCAL UPDATE',detail='03 Nov note; uncommitted\nAuthored previews; quote gaps remain',local='2026-11-03',
    evidence=['docs/DEVICE_BRAND_REFINEMENTS.md','docs/WORKSPACE_SELECTION_AND_BRAND_VISUALS.md','frontend/src/features/detection-review/BatchSelectionEditor.jsx','frontend/src/features/detection-review/DeviceBrandEditor.jsx']),
row('inbox','Inbox / Sent and Private Message Threads',state='LOCAL UPDATE',detail='03 Nov note; uncommitted\nParticipant-scoped conversations',local='2026-11-03',
    evidence=['docs/INBOX_UX_UPDATE.md','backend/app/services/contact_service.py','backend/app/repositories/contact_repository.py']),
]
DELIVERY=[
row('28','Testing and Verification',['81ecd83','056c2bb','60fb8a4'],state='PARTIAL VERIFICATION',
    detail='Recorded gates and focused checks\nFull regression / acceptance pending',local='2026-11-04',
    evidence=['docs/PRE_VLM_READINESS_REPORT.md','docs/PUBLICATION_20261030.md','docs/INBOX_UX_UPDATE.md','docs/DEVICE_BRAND_REFINEMENTS.md']),
row('29','Deployment / Final System Preparation (final)',state='PENDING / UNDATED',detail='No confirmed full-stack release\nGo-live date not recorded',
    evidence=['README.md','docs/PUBLICATION_20261030.md']),
row('30','Report Generation / BOM and Estimate PDFs',state='LOCAL IMPLEMENTATION',detail='Observed 04 Nov; uncommitted\nBrowser PDFs; no release claim',local='2026-11-04',
    evidence=['docs/CONTACT_AND_PDF_EXPORTS.md','frontend/src/features/estimation/PDFExportButton.jsx','frontend/src/features/estimation/EstimateDocument.js','frontend/src/features/projects/ApprovedClientBOM.jsx']),
]
DOCS=[
row('33','Test Cases',['81ecd83','056c2bb','2cbb1fe'],state='VERSIONED CHECKS',detail='Dated checkpoint test evidence\nNo new suite run for this chart',
    evidence=['docs/PRE_VLM_READINESS_REPORT.md','docs/U_VLM_PROGRESS.md']),
row('34','Functional Testing',state='PARTIAL / REVIEW OPEN',detail='Nov notes: focused checks only\nEnd-to-end acceptance still pending',local='2026-11-03',
    evidence=['docs/INBOX_UX_UPDATE.md','docs/DEVICE_BRAND_REFINEMENTS.md','docs/ADMIN_DASHBOARD.md']),
row('35','System Checklists',state='PENDING / UNDATED',detail='No final acceptance recorded\nCompletion date not assigned',
    evidence=['docs/FUNCTIONAL_SPEC.md','docs/LOCAL_VLM_MIGRATION_PLAN.md']),
]

# The attachment's research chronology remains supplied history, not invented Git history.
history=[]
for group in SOURCE['groups']:
    tasks=[]
    for task in group['tasks']:
        months={int(m):kind for m,kind in task['schedule'].items() if int(m)<6}
        if not months:continue
        t=row(str(task['row']),task['name'],state=task['status'].upper(),detail=task['place'])
        t['points']={(m,w):'legacy' for m in months for w in range(4)}
        t['source_row']=task['row'];tasks.append(t)
    if tasks:
        label='PHASE 1 - Research and Design' if group['row']==4 else 'DOCUMENTATION - Diagrams, Test Cases and Checklists'
        history.append({'key':str(group['row']),'label':label,'tasks':tasks,
            'phase_points':{(int(m),w) for m in group['schedule'] if int(m)<6 for w in range(4)}})
assert sum(len(g['tasks']) for g in history)==17
def phase(key,label,tasks):
    values=sorted({(m,w) for t in tasks for m,w in t['points']})
    a,b=values[0],values[-1];points={(m,w) for m in range(a[0],b[0]+1) for w in range(4) if a<=(m,w)<=b}
    return {'key':key,'label':label,'tasks':tasks,'phase_points':points}
PANELS=[
 {'number':1,'months':list(range(6)),'title':'Gantt Chart - 2026 (January - June)','groups':history,'legacy':True},
 {'number':2,'months':list(range(6,11)),'title':'Gantt Chart - 2026 (July - November)',
  'groups':[phase('14','PHASE 2 - System Development',DEV),phase('27','PHASE 3 - Testing and Delivery',DELIVERY),
            phase('31','DOCUMENTATION - Diagrams, Test Cases and Checklists',DOCS)],'legacy':False},
]

W,MARGIN,LEFT,RIGHT=1470,40,315,259
TIMELINE=W-MARGIN*2-LEFT-RIGHT
MONTHS=['JANUARY','FEBRUARY','MARCH','APRIL','MAY','JUNE','JULY','AUGUST','SEPTEMBER','OCTOBER','NOVEMBER']
COLORS={'git':'#93DA9A','legacy':'#93DA9A','local':'#FFAD80','phase':'#1F3864','blank':'#FFFFFF'}
FONTS={};SEQ=0;PAGES=[];CHECKED=[]
mx=E.Element('mxfile',{'host':'app.diagrams.net','type':'device'})
def font(size,bold=False):
    key=(size,bold)
    if key not in FONTS:FONTS[key]=ImageFont.truetype('C:/Windows/Fonts/'+('arialbd.ttf' if bold else 'arial.ttf'),size)
    return FONTS[key]
def wrap(value,width,size,bold=False):
    lines=[]
    for paragraph in value.split('\n'):
        line=''
        for word in paragraph.split():
            candidate=(line+' '+word).strip()
            if line and font(size,bold).getlength(candidate)>width:lines.append(line);line=word
            else:line=candidate
        lines.append(line)
    assert all(font(size,bold).getlength(s)<=width for s in lines),(value,width)
    return lines
def height(t):
    return math.ceil(max(64,len(wrap(t['name'],LEFT-20,17,True))*21+16,
        len(wrap(t['detail'],RIGHT-20,13))*17+36)/8)*8
def shape(x,y,w,h,fill='white',stroke='#555555',cid=None,**attrs):
    global SEQ
    SEQ+=1;cid=cid or f'box-{SEQ}'
    c=E.SubElement(root,'mxCell',{'id':cid,'value':'','vertex':'1','parent':'1',
        'style':f'rounded=0;html=0;fillColor={fill};strokeColor={stroke};strokeWidth=0.8;',**attrs})
    E.SubElement(c,'mxGeometry',{'x':str(x),'y':str(y),'width':str(w),'height':str(h),'as':'geometry'})
    svg.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}" stroke="{stroke}" stroke-width="0.8"/>')
    pen.rectangle((x,y,x+w,y+h),fill=fill,outline=stroke)
    return c
def text(value,x,y,w,h,size=17,bold=False,align='center',**attrs):
    global SEQ
    SEQ+=1;lines=wrap(value,w-10,size,bold);leading=size+4
    assert len(lines)*leading<=h+1,('Text overflow',value,h,lines)
    assert x>=0 and y>=0 and x+w<=W and y+h<=H
    c=E.SubElement(root,'mxCell',{'id':f'text-{SEQ}','value':'\n'.join(lines),'vertex':'1','parent':'1',
        'style':f'text;html=0;whiteSpace=wrap;fillColor=none;strokeColor=none;fontFamily=Arial;fontSize={size};fontStyle={int(bold)};fontColor=#000000;align={align};verticalAlign=middle;spacing=0;spacingLeft=5;spacingRight=5;',**attrs})
    E.SubElement(c,'mxGeometry',{'x':str(x),'y':str(y),'width':str(w),'height':str(h),'as':'geometry'})
    ty=y+(h-len(lines)*leading)/2
    for line in lines:
        fw=font(size,bold).getlength(line);tx=x+5 if align=='left' else x+(w-fw)/2
        svg.append(f'<text x="{tx}" y="{ty+size}" font-family="Arial,sans-serif" font-size="{size}" font-weight="{700 if bold else 400}">{html.escape(line)}</text>')
        pen.text((tx,ty),line,font=font(size,bold),fill='black');ty+=leading
    CHECKED.append(c.get('id'));return c

for panel in PANELS:
    table_y=146
    table_h=72+sum(48+sum(height(t) for t in g['tasks']) for g in panel['groups'])
    H=table_y+table_h+(150 if panel['legacy'] else 220)
    d=E.SubElement(mx,'diagram',{'id':f'gantt-{panel["number"]}','name':panel['title']})
    m=E.SubElement(d,'mxGraphModel',{'dx':str(W),'dy':str(H),'grid':'1','gridSize':'10','guides':'1','connect':'1','arrows':'1',
        'page':'1','pageScale':'1','pageWidth':str(W),'pageHeight':str(H),'background':'#FFFFFF'})
    root=E.SubElement(m,'root');E.SubElement(root,'mxCell',{'id':'0'});E.SubElement(root,'mxCell',{'id':'1','parent':'0'})
    image=Image.new('RGB',(W,H),'white');pen=ImageDraw.Draw(image)
    svg=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}"><rect width="{W}" height="{H}" fill="white"/>']
    text('Appendix Table. Gantt Chart',MARGIN,14,W-80,36,24,True,'left')
    shape((W-700)/2,70,700,42,stroke='#888888');text(panel['title'],(W-700)/2,70,700,42,22,True)
    text('Supplied research history' if panel['legacy'] else 'Dated Git checkpoints and local updates | Snapshot: 04 November 2026',MARGIN,114,W-80,26,14)
    y=table_y;x0=MARGIN+LEFT;last=x0+TIMELINE;cw=TIMELINE/(len(panel['months'])*4)
    shape(MARGIN,y,LEFT,72);text('RESEARCH ACTIVITIES',MARGIN,y,LEFT,72,15,True)
    shape(last,y,RIGHT,72);text('STATUS / DESCRIPTION',last,y,RIGHT,72,15,True)
    for j,month in enumerate(panel['months']):
        x=x0+j*4*cw;shape(x,y,4*cw,40);text(MONTHS[month],x,y,cw*4,40,16,True)
        for week in range(4):shape(x+week*cw,y+40,cw,32);text(f'W{week+1}',x+week*cw,y+40,cw,32,14)
    y+=72
    for g in panel['groups']:
        shape(MARGIN,y,LEFT,48,'#F2F2F2');text(g['label'],MARGIN+5,y,LEFT-10,48,15,True,'left')
        shape(last,y,RIGHT,48,'#F2F2F2');text('PHASE SCHEDULE' if panel['legacy'] else 'PHASE WINDOW',last,y,RIGHT,48,14,True)
        for j,month in enumerate(panel['months']):
            for week in range(4):shape(x0+(j*4+week)*cw,y,cw,48,COLORS['phase'] if (month,week) in g['phase_points'] else '#F2F2F2')
        y+=48
        for t in g['tasks']:
            rh=height(t);shape(MARGIN,y,LEFT,rh);text(t['name'],MARGIN+5,y,LEFT-10,rh,17,True,'left',ganttTask=t['key'])
            shape(last,y,RIGHT,rh);text(t['state'],last,y+4,RIGHT,20,14,True,ganttTaskStatus=t['key'])
            text(t['detail'],last+3,y+27,RIGHT-6,rh-32,13,ganttTaskDetail=t['key'])
            for j,month in enumerate(panel['months']):
                for week in range(4):
                    kind=t['points'].get((month,week))
                    shape(x0+(j*4+week)*cw,y,cw,rh,COLORS.get(kind,COLORS['blank']),
                        cid=f'p{panel["number"]}-task-{t["key"]}-m{month+1}-w{week+1}',ganttTask=t['key'],ganttMonth=str(month+1),ganttWeek=str(week+1),ganttEvidence=kind or '')
            y+=rh
    assert y==table_y+table_h
    legend=[('No activity','#FFFFFF'),('Completed',COLORS['git']),('Planning',COLORS['local']),('Phase schedule',COLORS['phase'])] if panel['legacy'] else [
        ('Unmapped / undated','#FFFFFF'),('Git checkpoint',COLORS['git']),('Local / pending',COLORS['local']),('Phase window',COLORS['phase'])]
    for j,(label,color) in enumerate(legend):
        x=MARGIN+LEFT+20+j*250;shape(x,y+14,23,14,color,stroke='#777777');text(label,x+30,y+7,190,28,14,False,'left')
    if panel['legacy']:
        text('Research dates, locations and completion states are copied from the supplied chart; they are not verified by Git.',MARGIN,y+45,W-80,26,14)
        text('Month-level research shading repeats across W1-W4, as in the source. Development checkpoint evidence follows on the next page.',MARGIN,y+75,W-80,26,14)
        text('Gantt Chart of VED Electrical Services',MARGIN,y+107,W-80,30,20)
    else:
        text('W1: 1-7 | W2: 8-14 | W3: 15-21 | W4: 22-month-end. Cells locate selected evidence, not continuous task durations.',MARGIN,y+45,W-80,26,14)
        text('Green records committed checkpoints; orange records local implementation or open review. Undated pending work has no fabricated bar.',MARGIN,y+73,W-80,26,14)
        text(f'HEAD: {HEAD[:7]} (30 Oct 2026) | No release tags | Package: {PACKAGE} | November observations are not committed releases.',MARGIN,y+101,W-80,26,14)
        text('Gantt Chart of VED Electrical Services',MARGIN,y+139,W-80,30,20)
        text('AI-Driven Floor Plan Analysis and 3D Visualization System for Automated Layout and Cost Estimation',MARGIN,y+173,W-80,28,16)
    svg.append('</svg>');svg_text=''.join(svg)
    (OUT/f'gantt-{panel["number"]}.svg').write_text(svg_text,encoding='utf-8')
    image.save(OUT/f'gantt-{panel["number"]}.png');PAGES.append({'diagram':d,'image':image,'svg':svg_text,'height':H})

name='VED-Gantt-Actual-Version-History-2026-11-04'
native=OUT/(name+'.drawio');E.indent(mx);E.ElementTree(mx).write(native,encoding='utf-8',xml_declaration=True)
pngs=[]
for number,p in enumerate(PAGES,1):
    cells=p['diagram'].findall('.//mxCell');ids=[c.get('id') for c in cells];assert len(ids)==len(set(ids))
    assert all(c.get('parent','0') in ids for c in cells)
    single=E.Element('mxfile',{'host':'app.diagrams.net','type':'device'});single.append(copy.deepcopy(p['diagram']))
    meta=PngImagePlugin.PngInfo();meta.add_text('mxfile',quote(E.tostring(single,encoding='unicode'),safe="~()*!.'"))
    png=OUT/f'gantt-{number}.drawio.png';p['image'].save(png,pnginfo=meta);pngs.append(png)
    assert len(E.fromstring(unquote(Image.open(png).info['mxfile'])).findall('.//mxCell'))==len(cells)
E.parse(native)
for t in DEV+DELIVERY+DOCS:
    assert all(kind=='git' for key,kind in t['points'].items() if key[0]<10)
    assert all(kind=='local' and key==(10,0) for key,kind in t['points'].items() if key[0]==10)
    assert t['commits'] or t['local_observation'] or not t['points']
assert all(not t['points'] for t in [DELIVERY[1],DOCS[2]])
history_keys={t['key'] for g in history for t in g['tasks']}
original_keys={str(t['row']) for g in SOURCE['groups'] for t in g['tasks']}
assert history_keys|{t['key'] for t in DEV+DELIVERY+DOCS}>=original_keys
evidence=[]
for t in DEV+DELIVERY+DOCS:
    value={k:v for k,v in t.items() if k!='points'};value['week_cells']=[{'month':m+1,'week':w+1,'type':kind} for (m,w),kind in sorted(t['points'].items())]
    evidence.append(value)
(OUT/'version-evidence.json').write_text(json.dumps({'snapshot':ASOF.isoformat(),'head':HEAD,'package_version':PACKAGE,'release_tags':TAGS,
    'first_parent_history':ALL,'tasks':evidence,'working_tree_status':git('status','--short')},indent=2),encoding='utf-8')
paths=sorted({p for t in DEV+DELIVERY+DOCS for p in t['evidence']}|{'frontend/package.json'})
manifest=[{'path':p,'sha256':hashlib.sha256((REPO/p).read_bytes()).hexdigest()} for p in paths]
archive=Path('C:/Users/kupal/Downloads/drive-download-20261103T172750Z-1-001.zip')
manifest.append({'path':str(archive),'sha256':hashlib.sha256(archive.read_bytes()).hexdigest()})
(OUT/'source-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
report={'pages':2,'retained_source_tasks':35,'added_update_rows':6,'historical_rows':17,'development_review_rows':24,
    'git_commits_in_mainline':len(ALL),'head':HEAD,'release_tags':TAGS,'package_version':PACKAGE,
    'date_basis':'Git committer dates converted to Asia/Manila; dated notes or explicit as-of local observations',
    'research_provenance_label':'PASS','dated_cells_match_evidence':'PASS','no_future_or_undated_task_bars':'PASS',
    'native_xml':'PASS','editable_PNG_metadata':'PASS','text_fit':'PASS','text_cells':len(CHECKED),
    'application_tests':'NOT RUN - chart only','diagrams_net_editor_import':'NOT TESTED'}
(OUT/'verification.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
(OUT/'preview.html').write_text('<!doctype html><meta charset="utf-8"><title>VED Gantt history</title><style>body{margin:16px;background:#ddd}section{max-width:1470px;background:white;margin:0 auto 24px}svg{display:block;width:100%;height:auto}@media print{body{margin:0;background:white}section{break-after:page;margin:0}}</style>'+''.join('<section>'+p['svg']+'</section>' for p in PAGES),encoding='utf-8')
thumbs=[]
for p in PAGES:
    im=p['image'].copy();im.thumbnail((735,1400));thumbs.append(im)
overview=Image.new('RGB',(1500,max(i.height for i in thumbs)+20),'#DDDDDD')
for i,im in enumerate(thumbs):overview.paste(im,(10+i*750,10))
overview.save(OUT/'overview.png')
(OUT/'README.md').write_text('''# VED Gantt update - 4 November 2026

The sprint-board revision is superseded for the current request; this deliverable updates the Gantt first. Open VED-Gantt-Actual-Version-History-2026-11-04.drawio. Both chart pages, all labels and every week cell are editable. Single-page PNGs also contain native editable XML.

The supplied PNGs contain no embedded draw.io XML. The chart was reconstructed as native cells in their existing tabular design: research activities at left, four week buckets per month, status/description at right, green/orange/navy cells, phase rows and horizontal legend. The repository's matching saved schedule supplies the historical research rows. The system-development panel extends July-October to July-November. Larger text and measured row heights keep descriptions legible. All 35 original activity categories remain; six recent update rows were added.

January-June research, places and completion states are supplied history and explicitly labelled as not Git-verified. No claim is made that Git establishes the dates of interviews or thesis diagrams. The second page uses selected commits reachable through the current branch's first-parent history. Commit dates are converted to Asia/Manila. B/C/D/E/F/G-I/J/K/L/M/N/O/PRE/U identifiers are real repository ticket/checkpoint names, not invented semantic versions.

The first mainline commit is 4289fee on 19 August 2026. The integration checkpoint is 60fb8a4 on 30 October, reconciled by HEAD 8a2fe2c. There are no Git release tags; frontend/package.json still declares 0.0.0. No v1/v2 release dates were invented. version-evidence.json lists full hashes, dates, subjects and each task's coloured week cells.

Green means a recorded implementation/tooling checkpoint, not formal task completion, production AI accuracy or deployment approval. VLM U14 is shadow/promotion/rollback tooling; it is not evidence that a production model was accepted. Initial frontend deployment is distinguished from final full-stack go-live. Final deployment and system acceptance have no confirmed dates and retain blank schedules.

November orange cells represent uncommitted manual-plan creation, Admin dashboard/defaults/comments, source legend artwork, batch editing/brand previews/SKU pricing, participant-scoped Inbox/Sent and browser BOM/estimate PDFs. November 2/3 comes from explicitly dated repository notes; other undated local features are labelled observed 4 November, not claimed to have started or finished that day. These are not Git releases. Some focused verification is documented, but final regression and acceptance remain open. No new full application test run is claimed.

W1 is days 1-7, W2 8-14, W3 15-21 and W4 22 through month end. A filled cell locates selected evidence, not continuous work for the whole bucket. White means unmapped or undated, not proof that no work occurred. No future November weeks are filled. The legacy research panel retains its month-level source shading across four week columns and says so.

Checks: source-category coverage, real reachable commits, evidence-derived weekly colours, empty schedules for undated final gates, text fit, valid native XML, and reopened editable PNG metadata. See verification.json and source-manifest.json. No application code, version number, Git tag, repository commit, database or input archive was changed. Import in the diagrams.net application was not tested.
''',encoding='utf-8')
with ZipFile(OUT/(name+'.zip'),'w',ZIP_DEFLATED) as z:
    for p in [native,*pngs,*[OUT/f'gantt-{i}.svg' for i in (1,2)],OUT/'overview.png',OUT/'preview.html',OUT/'README.md',OUT/'version-evidence.json',OUT/'source-manifest.json',OUT/'verification.json']:
        z.write(p,p.name)
print(json.dumps({'native':str(native),**report,'page_sizes':[[W,p['height']] for p in PAGES]}),flush=True)
