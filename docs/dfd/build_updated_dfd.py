"""Updated current-system DFD, using the supplied ZIP's Gane-Sarson design."""
import html
import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, PngImagePlugin
from urllib.parse import quote
import copy
import hashlib
from zipfile import ZipFile

OUT=Path(__file__).resolve().parent / "update-20261031"
OUT.mkdir(exist_ok=True)
ROOT_PATH=OUT.parents[1]
W=1600
FONT={};SEQ=0;PAGES=[];MX=ET.Element('mxfile',{'host':'app.diagrams.net','type':'device','version':'24.7.17'})
def font(size,bold=False):
    k=(size,bold)
    if k not in FONT:FONT[k]=ImageFont.truetype('C:/Windows/Fonts/'+('arialbd.ttf' if bold else 'arial.ttf'),size)
    return FONT[k]
def wrapped(value,width,size,bold=False):
    result=[]
    for para in value.split('\n'):
        line=''
        for word in para.split():
            candidate=(line+' '+word).strip()
            if line and font(size,bold).getlength(candidate)>width:
                result.append(line);line=word
            else:line=candidate
        result.append(line)
    assert all(font(size,bold).getlength(x)<=width for x in result),(value,width)
    return result
def cell(value,x,y,w,h,style,parent='1',px=0,py=0,cid=None):
    global SEQ
    SEQ+=1;cid=cid or f'c{SEQ}'
    c=ET.SubElement(ROOT,'mxCell',{'id':cid,'value':value,'vertex':'1','parent':parent,'style':style})
    ET.SubElement(c,'mxGeometry',{'x':str(x-px),'y':str(y-py),'width':str(w),'height':str(h),'as':'geometry'})
    return cid
def text(value,x,y,w,h,size=15,bold=False,align='left',parent='1',px=0,py=0,fill=False):
    lines=wrapped(value,w-8,size,bold);lh=size+4
    assert len(lines)*lh<=h+2,('Text overflow',value,h,len(lines)*lh)
    assert 0<=x and 0<=y and x+w<=W and y+h<=HEIGHT,('Outside canvas',value)
    cid=cell('\n'.join(lines),x,y,w,h,f'text;html=0;whiteSpace=wrap;fillColor={"#FFFFFF" if fill else "none"};strokeColor=none;fontColor=#000000;fontFamily=Arial;fontSize={size};fontStyle={1 if bold else 0};align={align};verticalAlign=middle;spacing=0;',parent,px,py)
    if fill:
        SVG.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="white"/>');PEN.rectangle((x,y,x+w,y+h),fill='white')
    ty=y+(h-len(lines)*lh)/2
    for s in lines:
        fw=font(size,bold).getlength(s);tx=x+4 if align=='left' else x+(w-fw)/2
        SVG.append(f'<text x="{tx}" y="{ty+size}" font-family="Arial,sans-serif" font-size="{size}" font-weight="{700 if bold else 400}">{html.escape(s)}</text>')
        PEN.text((tx,ty),s,font=font(size,bold),fill='black');ty+=lh
    return cid
def line(points,dash=False,width=1.2):
    SVG.append('<path d="'+' '.join(('M' if i==0 else 'L')+f' {x} {y}' for i,(x,y) in enumerate(points))+f'" fill="none" stroke="black" stroke-width="{width}"'+(' stroke-dasharray="7 5"' if dash else '')+'/>')
    if not dash:PEN.line([tuple(p) for p in points],fill='black',width=2)
    else:
        for a,b in zip(points,points[1:]):
            length=math.dist(a,b)
            for t in range(0,math.ceil(length),12):
                end=min(t+7,length)
                PEN.line((a[0]+(b[0]-a[0])*t/length,a[1]+(b[1]-a[1])*t/length,a[0]+(b[0]-a[0])*end/length,a[1]+(b[1]-a[1])*end/length),fill='black',width=2)
def begin(name,height,subtitle):
    global ROOT,SVG,PEN,IMAGE,HEIGHT,NODES,FLOWS,LABELS
    HEIGHT=height;NODES={};FLOWS=[];LABELS=[]
    d=ET.SubElement(MX,'diagram',{'id':f'page-{len(PAGES)+1}','name':name})
    m=ET.SubElement(d,'mxGraphModel',{'dx':str(W),'dy':str(height),'grid':'1','gridSize':'10','guides':'1','tooltips':'1','connect':'1','arrows':'1','fold':'1','page':'1','pageScale':'1','pageWidth':str(W),'pageHeight':str(height),'background':'#FFFFFF'})
    ROOT=ET.SubElement(m,'root');ET.SubElement(ROOT,'mxCell',{'id':'0'});ET.SubElement(ROOT,'mxCell',{'id':'1','parent':'0'})
    IMAGE=Image.new('RGB',(W,height),'white');PEN=ImageDraw.Draw(IMAGE)
    SVG=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {height}" role="img" aria-label="{html.escape(name)}"><rect width="{W}" height="{height}" fill="white"/>']
    text('Appendix Figure. '+('Data Flow Diagram' if not PAGES else 'Continuation'),40,20,W-80,38,24,True)
    text(subtitle,40,61,W-80,30,18)
    PAGES.append({'name':name,'height':height})
def node(cid,kind,label,x,y,w,h,number='',planned=False):
    NODES[cid]={'kind':kind,'label':label,'x':x,'y':y,'w':w,'h':h,'planned':planned,'number':number}
    c=ET.SubElement(ROOT,'mxCell',{'id':cid,'value':'','vertex':'1','parent':'1','style':'group;'})
    ET.SubElement(c,'mxGeometry',{'x':str(x),'y':str(y),'width':str(w),'height':str(h),'as':'geometry'})
    dash='dashed=1;' if planned else ''
    if kind=='store':
        # Open-ended Gane-Sarson data store; code compartment on the left.
        for pts in [[(x,y),(x+w,y)],[(x,y+h),(x+w,y+h)],[(x,y),(x,y+h)],[(x+90,y),(x+90,y+h)]]:
            cell('',min(p[0] for p in pts),min(p[1] for p in pts),max(abs(pts[1][0]-pts[0][0]),1),max(abs(pts[1][1]-pts[0][1]),1),'fillColor=#000000;strokeColor=none;',cid,x,y);line(pts)
        text(number,x+3,y+10,84,h-20,16,True,'center',cid,x,y)
        text(label,x+98,y+10,w-106,h-20,18,False,'center',cid,x,y)
    elif kind=='connector':
        cell(label,x,y,w,h,'ellipse;html=0;fillColor=#FFFFFF;strokeColor=#000000;fontFamily=Arial;fontSize=18;align=center;verticalAlign=middle;',cid,x,y)
        SVG.append(f'<ellipse cx="{x+w/2}" cy="{y+h/2}" rx="{w/2}" ry="{h/2}" fill="white" stroke="black"/>');PEN.ellipse((x,y,x+w,y+h),fill='white',outline='black')
        # native ellipse already owns its label; preview text only
        fw=font(18,True).getlength(label);PEN.text((x+(w-fw)/2,y+(h-22)/2),label,font=font(18,True),fill='black')
        SVG.append(f'<text x="{x+(w-fw)/2}" y="{y+(h-22)/2+18}" font-family="Arial" font-size="18" font-weight="700">{label}</text>')
    else:
        rounding=12 if kind=='process' else 0
        cell('',x,y,w,h,f'rounded={1 if rounding else 0};arcSize=8;fillColor=#FFFFFF;strokeColor=#000000;strokeWidth=1;{dash}',cid,x,y)
        SVG.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rounding}" fill="white" stroke="black"'+(' stroke-dasharray="7 5"' if planned else '')+'/>')
        PEN.rounded_rectangle((x,y,x+w,y+h),radius=rounding,fill='white',outline='black',width=1)
        if kind=='process':
            line([(x,y+25),(x+w,y+25)])
            cell('',x,y+25,w,1,'fillColor=#000000;strokeColor=none;',cid,x,y)
            text(number,x,y+1,w,23,18,False,'center',cid,x,y)
            text(label,x+12,y+31,w-24,h-39,18,False,'center',cid,x,y)
        else:text(label,x+10,y+8,w-20,h-16,18,False,'center',cid,x,y)
    return cid
def flow(s,t,points,label,lx,ly,lw,dash=False,key=None,center_label=False):
    global SEQ
    assert s in NODES and t in NODES
    a,b=NODES[s],NODES[t];start,end=points[0],points[-1]
    SEQ+=1;fid=f'f{SEQ}'
    style='edgeStyle=none;rounded=0;html=0;endArrow=block;endFill=1;endSize=8;startArrow=none;strokeColor=#000000;strokeWidth=1.1;'
    style+=f'exitX={(start[0]-a["x"])/a["w"]};exitY={(start[1]-a["y"])/a["h"]};entryX={(end[0]-b["x"])/b["w"]};entryY={(end[1]-b["y"])/b["h"]};exitPerimeter=0;entryPerimeter=0;'+('dashed=1;' if dash else '')
    c=ET.SubElement(ROOT,'mxCell',{'id':fid,'value':'','edge':'1','parent':'1','source':s,'target':t,'style':style,'dataLabel':label})
    g=ET.SubElement(c,'mxGeometry',{'relative':'1','as':'geometry'});arr=ET.SubElement(g,'Array',{'as':'points'})
    for x,y in points[1:-1]:ET.SubElement(arr,'mxPoint',{'x':str(x),'y':str(y)})
    line(points,dash)
    ex,ey=end;ax,ay=points[-2];dist=math.dist(end,points[-2]);ux,uy=(ex-ax)/dist,(ey-ay)/dist
    triangle=[(ex,ey),(ex-8*ux+4*uy,ey-8*uy-4*ux),(ex-8*ux-4*uy,ey-8*uy+4*ux)]
    SVG.append('<polygon points="'+' '.join(f'{x},{y}' for x,y in triangle)+'" fill="black"/>');PEN.polygon(triangle,fill='black')
    label_lines=wrapped(label,lw-8,16)
    label_width=math.ceil(max(font(16).getlength(s) for s in label_lines))+8
    if center_label:lx+=(lw-label_width)/2
    lh=len(label_lines)*20+4
    text(label,lx,ly,label_width,lh,16,fill=True)
    FLOWS.append({'id':fid,'source':s,'target':t,'label':label,'points':points,'planned':dash,'key':key})
    LABELS.append((fid,(lx,ly,label_width,lh)))
def horizontal(s,t,y,label,dash=False,reverse=False,key=None):
    a,b=NODES[s],NODES[t]
    if a['x']<b['x']:x1=a['x']+a['w'];x2=b['x']
    else:x1=a['x'];x2=b['x']+b['w']
    left=min(x1,x2);width=abs(x2-x1)-28
    lines=len(wrapped(label,width-8,16));lh=lines*20+4
    flow(s,t,[(x1,y),(x2,y)],label,left+14,y-lh/2,width,dash,key,True)
def hit(rect,a,b):
    x,y,w,h=rect
    if a[0]==b[0]:return x<a[0]<x+w and max(min(a[1],b[1]),y)<min(max(a[1],b[1]),y+h)
    return y<a[1]<y+h and max(min(a[0],b[0]),x)<min(max(a[0],b[0]),x+w)
def intersection(a,b,c,d):
    ax,ay=a;bx,by=b;cx,cy=c;dx,dy=d
    if ay==by and cy==dy:return ay==cy and max(min(ax,bx),min(cx,dx))<=min(max(ax,bx),max(cx,dx))
    if ax==bx and cx==dx:return ax==cx and max(min(ay,by),min(cy,dy))<=min(max(ay,by),max(cy,dy))
    if ax==bx:return intersection(c,d,a,b)
    return min(ax,bx)<=cx<=max(ax,bx) and min(cy,dy)<=ay<=max(cy,dy)
def end(filename,caption):
    text(caption,40,HEIGHT-82,W-80,44,18,False,'center')
    text('VED Electrical Services - current code audit, 31 October 2026. Planning and estimation outputs.',40,HEIGHT-35,W-100,24,14)
    text(str(len(PAGES)),W-50,HEIGHT-35,30,24,14,False,'center')
    segments=[(f['id'],a,b) for f in FLOWS for a,b in zip(f['points'],f['points'][1:])]
    for i,(fid,a,b) in enumerate(segments):
        assert a[0]==b[0] or a[1]==b[1]
        for other,c,d in segments[i+1:]:
            if fid!=other:assert not intersection(a,b,c,d),('Crossed flows',filename,fid,other)
        for nid,n in NODES.items():
            assert not hit((n['x'],n['y'],n['w'],n['h']),a,b),('Flow through node',fid,nid)
        for lid,rect in LABELS:
            if lid!=fid:assert not hit(rect,a,b),('Flow through label',fid,lid)
    for fid,rect in LABELS:
        for nid,n in NODES.items():assert not (rect[0]<n['x']+n['w'] and rect[0]+rect[2]>n['x'] and rect[1]<n['y']+n['h'] and rect[1]+rect[3]>n['y']),('Label through node',fid,nid)
    for i,(fid,rect) in enumerate(LABELS):
        for other,b in LABELS[i+1:]:
            assert not (rect[0]<b[0]+b[2] and rect[0]+rect[2]>b[0] and rect[1]<b[1]+b[3] and rect[1]+rect[3]>b[1]),('Overlapping labels',fid,other)
    node_items=list(NODES.items())
    for i,(nid,a) in enumerate(node_items):
        for other,b in node_items[i+1:]:
            assert not (a['x']<b['x']+b['w'] and a['x']+a['w']>b['x'] and a['y']<b['y']+b['h'] and a['y']+a['h']>b['y']),('Overlapping nodes',nid,other)
    for f in FLOWS:
        a,b=NODES[f['source']],NODES[f['target']]
        assert not (a['kind']=='entity' and b['kind']=='store')
        assert not (a['kind']=='store' and b['kind']=='entity')
        assert not (a['kind']=='store' and b['kind']=='store')
    for nid,n in NODES.items():
        if n['kind']=='process':
            assert any(f['source']==nid for f in FLOWS) and any(f['target']==nid for f in FLOWS)
    SVG.append('</svg>');PAGES[-1].update(nodes=NODES,flows=FLOWS,svg=''.join(SVG))
    IMAGE.save(OUT/(filename+'.png'));(OUT/(filename+'.svg')).write_text(PAGES[-1]['svg'],encoding='utf-8')
    print(filename,len(NODES),'nodes',len(FLOWS),'flows',flush=True)


DOMAINS=[
 ('Accounts and\nSign-in Security','Administrator /\nDesigner / Client','D1 / D2\n/ D8','Accounts / security / archived\nprojects and reset controls','Account / sign-in requests','Session / account status','Account / security changes','Stored identity / access'),
 ('Project Intake and\nAssignment','Visitor / Admin /\nClient / Designer','D2 / D7','Projects / assignments /\noriginals / communications','Intake / assignment / messages','Project / message / notice data','Project / communication records','Saved project / messages'),
 ('Floor Plan Analysis\nand Review','Designer /\nAdministrator','D2 / D3','Sources / jobs / evidence /\nreviews / approved legends','Plan / review / legend data','Evidence / review status','Job / candidate / review data','Saved sources / evidence'),
 ('Layouts and\nClient Publication','Admin / Designer /\nClient','D2 / D4\n/ D7','Assignments / layout versions /\npublications / Admin decisions','Role-scoped layout requests','Layout / publication status','Layouts / approved versions','Saved layouts / decisions'),
 ('Routing and\nMeasurements','Electrical Designer','D4 / D5','Layout versions / routes /\nmeasurements and provenance','Routing / measurement data','Paths / measured lengths','Route / measurement records','Shared geometry / routes'),
 ('Materials, Costs\nand Exports','Admin / Designer','D6 / D7','Materials / prices / BOMs /\nestimates / change activity','BOM / pricing / export requests','Costs / snapshots / downloads','Catalog / captured cost data','Prices / historical snapshots')]


def band(prefix,number,title,actor,store_code,store_label,cy,request,response,write,read):
    pid=prefix+'-process';eid=prefix+'-actor';sid=prefix+'-store'
    node(eid,'entity',actor,40,cy-55,240,110)
    node(pid,'process',title,620,cy-55,260,110,number)
    node(sid,'store',store_label,1200,cy-55,360,110,store_code)
    horizontal(eid,pid,cy-25,request,key=f'{number}:request')
    horizontal(pid,eid,cy+25,response,key=f'{number}:response')
    horizontal(pid,sid,cy-25,write,key=f'{number}:store-out')
    horizontal(sid,pid,cy+25,read,key=f'{number}:store-in')
    return pid


begin('Level 1 - Updated Overview',1640,'Six main processes; detailed role restrictions appear on the corresponding continuation.')
MAIN=[]
for i,(title,actor,code,store,req,res,write,read) in enumerate(DOMAINS,1):
    cy=285+(i-1)*220
    MAIN.append(band(f'main-{i}',f'{i}.0',title,actor,code,store,cy,req,res,write,read))
for i,label in enumerate(['Authorized identity / roles','Assigned plan context','Saved review geometry','Shared spatial geometry','Measured route data']):
    y=340+i*220
    flow(MAIN[i],MAIN[i+1],[(750,y),(750,y+110)],label,780,y+32,250)

# Existing-account Google sign-in and configured mail verification are external
# services. They never grant application roles or create unmanaged identities.
node('google','entity','Linked Google /\nOIDC Provider',280,100,240,65)
node('mail','entity','Configured SMTP /\nEmail Service',1000,100,260,65)
flow(MAIN[0],'google',[(680,230),(680,195),(390,195),(390,165)],'OIDC request',420,200,170,key='oidc-out')
flow('google',MAIN[0],[(420,165),(420,180),(720,180),(720,230)],'Verified claims',535,158,170,key='oidc-in')
flow(MAIN[0],'mail',[(800,230),(800,195),(1080,195),(1080,165)],'Verification mail',830,200,190,key='mail-out')
flow('mail',MAIN[0],[(1050,165),(1050,180),(760,180),(760,230)],'Delivery status',830,158,170,key='mail-in')

# Version-specific publication data bypasses the design-editing path. Matching
# letters carry the exact same named data, not a control-flow decision.
node('p-out','connector','P',482,1052,36,36)
flow(MAIN[3],'p-out',[(680,1000),(680,1040),(500,1040),(500,1052)],'Review references',522,1015,150,key='review-refs')
node('p-in','connector','P',482,1282,36,36)
flow('p-in',MAIN[5],[(500,1318),(500,1340),(620,1340)],'Review references',522,1276,95,key='review-refs')
node('e-out','connector','E',732,1512,36,36)
flow(MAIN[5],'e-out',[(750,1440),(750,1512)],'Captured costs',780,1468,200,key='captured-costs')
node('e-in','connector','E',1032,827,36,36)
flow('e-in',MAIN[3],[(1050,863),(1050,880),(820,880),(820,890)],'Captured costs',890,850,130,key='captured-costs')
text('P: approved review references for cost capture.\nE: captured costs for Client publication.',40,1480,520,70,16)
end('01-overview','Data Flow Diagram of VED Electrical Services - Level 1 overview')

DETAILS=[
 ('Accounts and Sign-in Security',[
  ('Provision / update\nmanaged accounts','Administrator','D1','Accounts / roles /\ncredential and access records','Account / role changes','Managed account status','Account / credential changes','Existing accounts / roles'),
  ('Authenticate enabled\npassword / linked identity','Admin / Designer /\nClient','D1','Credentials / linked identities /\nsession revisions','Password / sign-in request','Session / verification state','Identity / session lookup','Enabled account / role'),
  ('Manage verification,\nrecovery and sign-in methods','Admin / Designer /\nClient','D1','Recovery emails / challenges /\ntrusted-device and link records','Verification / recovery data','Verified method / status','Challenge / method changes','Stored security records'),
  ('Revoke access /\narchive workspace safely','Administrator','D1 / D2\n/ D8','Revoked access / archived\nprojects / backup and reset state','Revoke / reset / cancel request','Backup / schedule / result','Access / archive / reset changes','Scope / backup / job state')],
  'Access is invitation-only. Removing access revokes sign-in methods and sessions; project history remains.'),
 ('Project Intake and Assignment',[
  ('Receive pending Client\nrequests and originals','Client','D2','Pending intake / budgets /\npreferred Designer / originals','Details / budget / original files','Pending intake / file status','Request / original records','Stored intake / own files'),
  ('Create / assign / archive\nClient projects','Administrator','D2 / D1','Projects / Client associations /\nDesigner assignments','Project / assignment changes','Assignment / archive status','Project / allocation records','Managed accounts / projects'),
  ('Retrieve assigned\nClient project workspace','Electrical Designer','D2','Assigned projects / floors /\nsource files and layout types','Assigned project query','Authorized workspace data','Project / source selection','Assigned project / floor data'),
  ('Handle contact messages\nand scoped notifications','Visitor / Client /\nDesigner / Admin','D7','Contact messages / replies /\nactivity and read marks','Messages / replies / read marks','Authorized messages / notices','Contact / read records','Scoped messages / activity')],
  'Client originals await Admin assignment. Visitors submit contact only; message and notice reads are role-scoped.'),
 ('Floor Plan Analysis and Review',[
  ('Validate sources and\nprepare page / region inputs','Electrical Designer','D2 / D3','Originals / source pages /\njob and artifact records','Plan / page / region input','Validation / job status','Page / preprocessing artifacts','Original / source metadata'),
  ('Run local AI / CV\nwall and symbol analysis','Electrical Designer','D3','Jobs / evidence / candidates /\nsource-backed observations','Analyze / retry request','Candidate geometry / evidence','Job / analysis records','Saved jobs / source evidence'),
  ('Review / correct and\npersist versioned results','Electrical Designer','D3','Immutable candidates /\neditable review revisions','Review edits / corrections','Saved review revision','Reviewed geometry / revisions','Original candidate / history'),
  ('Maintain approved legends\nand dataset authority','Administrator','D1 / D3','Symbol legends / approved\nclasses / approver assignments','Legend / authority changes','Legend / authority status','Legend / assignment records','Stored classes / assignments')],
  'AI/CV suggestions, source observations and generated proposals remain distinct. Uploads do not retrain production models.'),
 ('Layouts and Client Publication',[
  ('Edit / store shared\n2D and 3D layout versions','Electrical Designer','D3 / D4','Saved reviews / shared geometry /\nlayout revisions','Geometry / draft / save input','Synchronized 2D / 3D layout','Saved draft / layout versions','Saved geometry / revisions'),
  ('Submit proposal and\nrecord Admin review decision','Designer submits /\nAdmin decides','D3 / D7','Saved proposal references /\ncomments / review actions','Submission / decision / comment','Submission / decision status','Submitted / approved / returned','Current proposal / decision'),
  ('Publish selected versions\nor withdraw Client visibility','Administrator','D4 / D6\n/ D7','Approved layout / captured cost\nreferences / publication history','Approve / return / publish data','Publication / withdrawal status','Version-specific publication','Approved layouts / captured costs'),
  ('Serve associated Client\npublished snapshots','Client','D2 / D4\nD6 / D7','Client association / published\nversions / captured cost snapshots','Assigned publication query','Published 2D/3D / costs / budget','Publication / association lookup','Current authorized publication')],
  'Returning or unapproving a proposal removes Client visibility. Old immutable files cannot restore withdrawn access.'),
 ('Routing and Measurements',[
  ('Set explicit circuit, panel,\nheight and scale inputs','Electrical Designer','D4 / D5','Shared geometry / source scale /\ncircuit and placement inputs','Panel / circuit / height inputs','Validated routing configuration','Routing / placement inputs','Saved geometry / configuration'),
  ('Generate route and\nmissing-connection proposals','Electrical Designer','D4 / D5','Observed wiring / source evidence /\ngenerated route proposals','Route / missing-device request','Observed / proposed paths','Generated routing proposals','Existing geometry / routes'),
  ('Measure shared paths\nand inter-floor movement','Electrical Designer','D4 / D5','Scale / elevations / connectors /\nroute length provenance','Measurement / placement query','Measured / estimated lengths','Measurement / provenance data','Geometry / scale / route data'),
  ('Confirm / save\nversioned planning routes','Electrical Designer','D5','Route versions / circuit\nconfiguration / lengths','Confirm / save route input','Saved route revision','Versioned route / measurements','Existing route / version state')],
  'Observed takeoff and generated proposals are not interchangeable. Unresolved scale, heights and wiring remain explicitly qualified.'),
 ('Materials, Costs and Exports',[
  ('Maintain catalog prices,\nassemblies and pairings','Administrator','D6 / D7','Catalog / prices / assemblies /\nwire-conduit defaults / activity','Catalog / workbook / pairing input','Catalog / price / pairing status','Catalog / price / activity changes','Stored catalog / default settings'),
  ('Compute draft BOM\nand provisional costs','Admin / Designer','D3-D6','Source quantities / geometry /\nroutes / selected product prices','Draft / product / price inputs','Draft BOM / budget / missing flags','Source / price selection','Stored geometry / prices'),
  ('Capture saved estimates\nand approved publication costs','Designer estimates /\nAdmin publishes BOM','D4-D7','Layouts / routes / prices /\nimmutable estimate and BOM captures','Estimate / approved-BOM input','Captured estimate / BOM snapshot','Immutable cost snapshots','Compatible routes / saved prices'),
  ('Export authorized\nBOM and cost documents','Admin / Designer','D3-D6','Selected saved / draft quantities /\ncaptured historical costs','CSV / XLSX download request','CSV / XLSX document','Selected source / snapshot query','Selected BOM / captured costs')],
  'Draft costs are provisional. Historical captures retain their prices; a published BOM changes only through explicit capture/publication.')]

for main_number,(title,rows,note) in enumerate(DETAILS,1):
    begin(f'Continuation - {main_number}.0 {title}',1220,f'Decomposition of {main_number}.0 - {title}')
    processes=[]
    for j,row in enumerate(rows,1):
        title2,actor,code,store,req,res,write,read=row
        processes.append(band(f'd{main_number}-{j}',f'{main_number}.{j}',title2,actor,code,store,210+(j-1)*260,req,res,write,read))
    if main_number==1:
        node('google-detail','entity','Linked Google /\nOIDC Provider',1200,310,360,75)
        flow(processes[1],'google-detail',[(760,415),(760,365),(1200,365)],'OIDC request',900,343,220,key='oidc-out')
        flow('google-detail',processes[1],[(1200,330),(720,330),(720,415)],'Verified claims',900,308,220,key='oidc-in')
        node('mail-detail','entity','Configured SMTP /\nEmail Service',1200,570,360,75)
        flow(processes[2],'mail-detail',[(760,675),(760,625),(1200,625)],'Verification mail',900,603,220,key='mail-out')
        flow('mail-detail',processes[2],[(1200,590),(720,590),(720,675)],'Delivery status',900,568,220,key='mail-in')
    text(note,40,1075,W-80,50,16,False,'center')
    end(f'{main_number+1:02d}-continuation-{main_number}',f'Data Flow Diagram - continuation of {main_number}.0')

FILE=OUT/'VED-Updated-DFD-2026-10-31.drawio'
ET.indent(MX);ET.ElementTree(MX).write(FILE,encoding='utf-8',xml_declaration=True)
parsed=ET.parse(FILE)
assert len(parsed.findall('diagram'))==7
for d in parsed.findall('diagram'):
    cells=d.findall('.//mxCell');ids={c.get('id') for c in cells}
    assert len(ids)==len(cells)
    for c in cells:
        assert c.get('parent','0') in ids
        if c.get('edge')=='1':assert c.get('source') in ids and c.get('target') in ids
        assert 'shape=image' not in c.get('style','')
assert [p['number'] for p in PAGES[0]['nodes'].values() if p['kind']=='process']==[f'{i}.0' for i in range(1,7)]
assert sorted(n['number'] for p in PAGES[1:] for n in p['nodes'].values() if n['kind']=='process')==[f'{i}.{j}' for i in range(1,7) for j in range(1,5)]
for left,right in [('p-out','p-in'),('e-out','e-in')]:
    a=next(f for f in PAGES[0]['flows'] if f['target']==left)
    b=next(f for f in PAGES[0]['flows'] if f['source']==right)
    assert (a['label'],a['key'])==(b['label'],b['key'])
for key in ['oidc-out','oidc-in','mail-out','mail-in']:
    a=next(f for f in PAGES[0]['flows'] if f['key']==key)
    b=next(f for f in PAGES[1]['flows'] if f['key']==key)
    assert a['label']==b['label']
for pi,p in enumerate(PAGES[1:],1):
    for f in p['flows']:
        source=p['nodes'][f['source']]
        if source['label']=='Client':assert p['nodes'][f['target']]['number'] in {'2.1','4.4'}
        if p['nodes'][f['target']]['label']=='Client':assert p['nodes'][f['source']]['number'] in {'2.1','4.4'}
        if source['kind']=='entity' and 'Client' in source['label']:
            assert p['nodes'][f['target']]['number'] in {'1.2','1.3','2.1','2.4','4.4'}
for f in PAGES[0]['flows']:
    if PAGES[0]['nodes'][f['source']]['kind']=='entity' and 'Client' in PAGES[0]['nodes'][f['source']]['label']:
        assert PAGES[0]['nodes'][f['target']]['number'] in {'1.0','2.0','4.0'}
for p in PAGES:
    assert not any(n['planned'] for n in p['nodes'].values())
    assert not any('Client*' in n['label'] for n in p['nodes'].values())

# The PNG copies also retain native editable single-page XML.
for i,(page,d) in enumerate(zip(PAGES,parsed.findall('diagram')),1):
    single=ET.Element('mxfile',host='app.diagrams.net',type='device');single.append(copy.deepcopy(d))
    meta=PngImagePlugin.PngInfo();meta.add_text('mxfile',quote(ET.tostring(single,encoding='unicode')))
    filename='01-overview' if i==1 else f'{i:02d}-continuation-{i-1}'
    with Image.open(OUT/(filename+'.png')) as im:im.save(OUT/(filename+'.drawio.png'),pnginfo=meta,dpi=(180,180))
    assert len(ET.fromstring(__import__('urllib.parse',fromlist=['unquote']).unquote(Image.open(OUT/(filename+'.drawio.png')).info['mxfile'])).findall('diagram'))==1

(OUT/'dfd-data.json').write_text(json.dumps([{k:v for k,v in p.items() if k!='svg'} for p in PAGES],indent=2),encoding='utf-8')
preview=['<!doctype html><html><meta charset="utf-8"><title>Updated VED DFD</title><style>body{margin:0;background:#ddd;font:16px Arial}nav{position:sticky;top:0;background:white;padding:14px}nav a{margin-right:18px}section{max-width:1600px;margin:20px auto;background:white}svg{width:100%;display:block}</style><nav>']
preview+= [f'<a href="#p{i}">{html.escape(p["name"])}</a>' for i,p in enumerate(PAGES,1)]
preview+=['</nav>']+[f'<section id="p{i}">{p["svg"]}</section>' for i,p in enumerate(PAGES,1)]+['</html>']
(OUT/'preview.html').write_text(''.join(preview),encoding='utf-8')
report={'pages':7,'overview_processes':6,'detailed_processes':24,'native_editable_xml':'PASS','all_main_processes_expanded':'PASS','continuation_payloads_match':'PASS','external_authentication_flows_balanced':'PASS','client_scope':'Implemented managed accounts; pending intake originals; own methods/contact; only associated published outputs. No design operations or direct cost-service access.','client_scope_checks':'PASS','flow_crossings':0,'flow_node_collisions':0,'flow_label_collisions':0,'node_overlaps':0,'label_overlaps':0,'process_inputs_outputs':'PASS','entity_store_separation':'PASS','text_fit':'PASS','visual_review':'PENDING','downloads_copy':'PENDING','editor_import':'NOT TESTED','verification_scope':'Static code audit and diagram validation; no application runtime or database mutation.'}
(OUT/'verification.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report,indent=2))


