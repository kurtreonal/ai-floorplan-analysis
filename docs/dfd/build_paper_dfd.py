"""Preserve the original five-process DFD and the seniors' four-page composition."""
import html
import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, PngImagePlugin
from urllib.parse import quote
import copy
import hashlib
import re
from zipfile import ZipFile, ZIP_DEFLATED

OUT=Path(__file__).resolve().parent / "paper-revision"
OUT.mkdir(exist_ok=True)
ROOT_PATH=OUT.parents[2]
W=1200
FONT={};SEQ=0;PAGES=[];ISSUES=[];MX=ET.Element('mxfile',{'host':'app.diagrams.net','type':'device','version':'24.7.17'})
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
    text('Appendix Figure. '+('Data Flow Diagram' if not PAGES else 'Continuation'),40,20,W-80,32,18,True)
    PAGES.append({'name':name,'height':height})
def node(cid,kind,label,x,y,w,h,number='',planned=False):
    NODES[cid]={'kind':kind,'label':label,'x':x,'y':y,'w':w,'h':h,'planned':planned,'number':number}
    c=ET.SubElement(ROOT,'mxCell',{'id':cid,'value':'','vertex':'1','parent':'1','style':'group;'})
    ET.SubElement(c,'mxGeometry',{'x':str(x),'y':str(y),'width':str(w),'height':str(h),'as':'geometry'})
    dash='dashed=1;' if planned else ''
    if kind=='store':
        # Open-ended Gane-Sarson data store; code compartment on the left.
        for pts in [[(x,y),(x+w,y)],[(x,y+h),(x+w,y+h)],[(x,y),(x,y+h)],[(x+54,y),(x+54,y+h)]]:
            cell('',min(p[0] for p in pts),min(p[1] for p in pts),max(abs(pts[1][0]-pts[0][0]),1),max(abs(pts[1][1]-pts[0][1]),1),'fillColor=#000000;strokeColor=none;',cid,x,y);line(pts)
        text(number,x+3,y+10,48,h-20,12,True,'center',cid,x,y)
        text(label,x+62,y+10,w-70,h-20,13,False,'center',cid,x,y)
    elif kind=='connector':
        cell(label,x,y,w,h,'ellipse;html=0;fillColor=#FFFFFF;strokeColor=#000000;fontFamily=Arial;fontSize=15;align=center;verticalAlign=middle;',cid,x,y)
        SVG.append(f'<ellipse cx="{x+w/2}" cy="{y+h/2}" rx="{w/2}" ry="{h/2}" fill="white" stroke="black"/>');PEN.ellipse((x,y,x+w,y+h),fill='white',outline='black')
        # native ellipse already owns its label; preview text only
        fw=font(15,True).getlength(label);PEN.text((x+(w-fw)/2,y+(h-19)/2),label,font=font(15,True),fill='black')
        SVG.append(f'<text x="{x+(w-fw)/2}" y="{y+(h-19)/2+15}" font-family="Arial" font-size="15" font-weight="700">{label}</text>')
    else:
        rounding=12 if kind=='process' else 0
        cell('',x,y,w,h,f'rounded={1 if rounding else 0};arcSize=8;fillColor=#FFFFFF;strokeColor=#000000;strokeWidth=1;{dash}',cid,x,y)
        SVG.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rounding}" fill="white" stroke="black"'+(' stroke-dasharray="7 5"' if planned else '')+'/>')
        PEN.rounded_rectangle((x,y,x+w,y+h),radius=rounding,fill='white',outline='black',width=1)
        if kind=='process':
            line([(x,y+25),(x+w,y+25)])
            cell('',x,y+25,w,1,'fillColor=#000000;strokeColor=none;',cid,x,y)
            text(number,x,y+1,w,23,14,False,'center',cid,x,y)
            text(label,x+12,y+31,w-24,h-39,13,False,'center',cid,x,y)
        else:text(label,x+10,y+8,w-20,h-16,13,False,'center',cid,x,y)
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
    label_lines=wrapped(label,lw-8,12)
    label_width=math.ceil(max(font(12).getlength(s) for s in label_lines))+8
    if center_label:lx+=(lw-label_width)/2
    lh=len(label_lines)*16+4
    text(label,lx,ly,label_width,lh,12,fill=True)
    FLOWS.append({'id':fid,'source':s,'target':t,'label':label,'points':points,'planned':dash,'key':key})
    LABELS.append((fid,(lx,ly,label_width,lh)))
def horizontal(s,t,y,label,dash=False,reverse=False,key=None):
    a,b=NODES[s],NODES[t]
    if a['x']<b['x']:x1=a['x']+a['w'];x2=b['x']
    else:x1=a['x'];x2=b['x']+b['w']
    left=min(x1,x2);width=abs(x2-x1)-28
    lines=len(wrapped(label,width-8,12));lh=lines*16+4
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
    def check(ok,*details):
        if not ok:ISSUES.append((filename,*details))
    text(caption,40,HEIGHT-90,W-80,35,17,False,'center')
    text('VED Electrical Services - planning and estimation system.',40,HEIGHT-48,W-80,22,12,False,'center')
    text(str(len(PAGES)),40,HEIGHT-23,W-80,21,12,False,'center')
    segments=[(f['id'],a,b) for f in FLOWS for a,b in zip(f['points'],f['points'][1:])]
    for i,(fid,a,b) in enumerate(segments):
        check(a[0]==b[0] or a[1]==b[1],'Diagonal',fid)
        for other,c,d in segments[i+1:]:
            if fid!=other:check(not intersection(a,b,c,d),'Crossed flows',fid,other)
        for nid,n in NODES.items():
            check(not hit((n['x'],n['y'],n['w'],n['h']),a,b),'Flow through node',fid,nid)
        for lid,rect in LABELS:
            if lid!=fid:check(not hit(rect,a,b),'Flow through label',fid,lid)
    for fid,rect in LABELS:
        for nid,n in NODES.items():check(not (rect[0]<n['x']+n['w'] and rect[0]+rect[2]>n['x'] and rect[1]<n['y']+n['h'] and rect[1]+rect[3]>n['y']),'Label through node',fid,nid)
    for i,(fid,rect) in enumerate(LABELS):
        for other,b in LABELS[i+1:]:
            check(not (rect[0]<b[0]+b[2] and rect[0]+rect[2]>b[0] and rect[1]<b[1]+b[3] and rect[1]+rect[3]>b[1]),'Overlapping labels',fid,other)
    node_items=list(NODES.items())
    for i,(nid,a) in enumerate(node_items):
        for other,b in node_items[i+1:]:
            check(not (a['x']<b['x']+b['w'] and a['x']+a['w']>b['x'] and a['y']<b['y']+b['h'] and a['y']+a['h']>b['y']),'Overlapping nodes',nid,other)
    for f in FLOWS:
        a,b=NODES[f['source']],NODES[f['target']]
        assert not (a['kind']=='entity' and b['kind']=='store')
        assert not (a['kind']=='store' and b['kind']=='entity')
        assert not (a['kind']=='store' and b['kind']=='store')
    for nid,n in NODES.items():
        if n['kind']=='process':
            assert any(f['source']==nid for f in FLOWS) and any(f['target']==nid for f in FLOWS)
    SVG.append('</svg>');PAGES[-1].update(nodes=NODES,flows=FLOWS,labels=LABELS,svg=''.join(SVG),filename=filename)
    IMAGE.save(OUT/(filename+'.png'));(OUT/(filename+'.svg')).write_text(PAGES[-1]['svg'],encoding='utf-8')
    print(filename,len(NODES),'nodes',len(FLOWS),'flows',flush=True)

# Page 1 follows the reference's compact, staggered five-process overview.
begin('Level 1 - Overview',1120,'')
for cid,label,x,y,num in [
 ('p1','Accounts and\nAccess Management',480,130,'1.0'),
 ('p2','Projects, Analysis\nand Review',480,310,'2.0'),
 ('p3','Layouts and\nClient Publication',480,530,'3.0'),
 ('p4','Routing and\nMeasurements',480,800,'4.0'),
 ('p5','Materials, Costs\nand Exports',820,530,'5.0')]:
 node(cid,'process',label,x,y,180,85,num)
node('users','entity','Admin / Designer /\nClient',80,150,150,80)
node('admin-auth','entity','Administrator',80,80,150,50)
node('oidc','entity','Linked Google /\nOIDC Provider',820,235,160,60)
node('mail-main','entity','SMTP / Email\nService',1000,230,155,60)
node('designer2','entity','Designer / Client',250,305,130,70)
node('admin2','entity','Administrator',80,350,150,65)
node('designer3','entity','Electrical Designer',80,475,150,50)
node('client','entity','Client',80,540,150,100)
node('admin3','entity','Administrator',80,660,150,65)
node('designer4','entity','Electrical Designer',80,755,150,70)
node('admin5','entity','Administrator',1000,335,155,65)
node('designer5','entity','Electrical Designer',820,920,170,60)
node('export-main','entity','Admin / Designer',1000,920,155,60)
for cid,label,x,y,w,h,code in [
 ('s1','Managed accounts / roles',800,140,250,70,'D1'),
 ('s2','Projects / intake /\nreview data',800,315,180,75,'D2/D6'),
 ('s3','Layouts / published refs',780,415,220,60,'D3/D6'),
 ('s4','Saved route versions',80,875,210,60,'D4'),
 ('s5','Materials / prices /\nestimate snapshots',820,820,275,65,'D5')]:
 node(cid,'store',label,x,y,w,h,code)
node('k-out','connector','K',315,640,30,30)
node('k-in','connector','K',830,480,30,30)
node('r-out','connector','R',565,935,30,30)
node('r-in','connector','R',1050,475,30,30)
flow('users','p1',[(230,172),(330,172),(330,150),(480,150)],'Sign-in data',350,147,125,key='auth-in')
flow('admin-auth','p1',[(230,95),(380,95),(380,135),(480,135)],'Account / access changes',245,88,160,key='accounts-in')
flow('p1','admin-auth',[(540,130),(540,70),(160,70),(160,80)],'Managed account status',250,54,160,key='accounts-out')
flow('p1','mail-main',[(640,215),(640,300),(1125,300),(1125,290)],'Verification mail',1020,302,150,key='mail-out')
flow('mail-main','p1',[(1155,250),(1175,250),(1175,115),(650,115),(650,130)],'Delivery status',840,98,150,key='mail-in')
flow('p1','users',[(480,183),(360,183),(360,240),(160,240),(160,230)],'Session / access result',190,245,165,key='auth-out')
horizontal('p1','s1',160,'Managed account updates')
horizontal('s1','p1',190,'Role / user records')
flow('p1','oidc',[(660,205),(720,205),(720,255),(820,255)],'Auth request',723,239,95,key='oidc-out')
flow('oidc','p1',[(820,279),(690,279),(690,210),(660,210)],'OIDC claims',704,263,95,key='oidc-in')
flow('p1','p2',[(560,215),(560,310)],'Role / scope',580,235,60)
horizontal('designer2','p2',333,'Intake / plan / messages',key='plan-in')
horizontal('p2','designer2',370,'Replies',key='plan-out')
horizontal('p2','s2',335,'Source / review data')
horizontal('s2','p2',370,'Saved evidence')
flow('admin2','p2',[(230,380),(390,380),(390,385),(480,385)],'Assign / legend data',245,387,128,key='legend-in')
flow('p2','admin2',[(515,395),(515,440),(160,440),(160,415)],'Project / legend status',280,424,150,key='legend-out')
flow('p2','p3',[(560,395),(560,530)],'Saved review geometry',580,402,150,key='geometry')
flow('designer3','p3',[(230,495),(450,495),(450,540),(480,540)],'Edit / save request',260,478,160,key='layout-edit')
flow('p3','designer3',[(480,548),(430,548),(430,535),(230,535),(230,525)],'Saved layouts',265,519,140,key='layout-result')
horizontal('client','p3',560,'Published layout query',key='client-layout-in')
horizontal('p3','client',590,'Published 2D / 3D layout',key='client-layout-out')
flow('client','k-out',[(230,630),(330,630),(330,640)],'Published cost query',245,608,170,key='client-cost-in')
flow('k-in','p5',[(845,510),(845,530)],'Published cost query',870,493,170,key='client-cost-in')
flow('admin3','p3',[(230,680),(455,680),(455,600),(480,600)],'Approve / return / publish',350,645,100,key='publication-in')
flow('p3','admin3',[(540,615),(540,710),(230,710)],'Publication / decision status',400,714,140,key='publication-out')
node('v-out','connector','V',605,670,30,30)
node('v-in','connector','V',1115,635,30,30)
flow('p3','v-out',[(620,615),(620,670)],'Publication refs',640,642,120,key='publication-refs')
flow('v-in','p5',[(1130,635),(1130,620),(1030,620),(1030,610),(1000,610)],'Publication refs',995,630,110,key='publication-refs')
flow('p3','s3',[(660,565),(690,565),(690,440),(780,440)],'Save layout',697,424,80)
flow('s3','p3',[(780,460),(720,460),(720,600),(660,600)],'Layout data',727,554,90)
flow('p3','p4',[(560,615),(560,800)],'Metric geometry',583,716,150)
flow('designer4','p4',[(230,785),(360,785),(360,830),(480,830)],'Routing inputs',245,769,125,key='route-in')
flow('p4','designer4',[(480,814),(380,814),(380,730),(160,730),(160,755)],'Routes / lengths',245,713,115,key='route-out')
flow('p4','s4',[(515,885),(515,955),(180,955),(180,935)],'Save measured routes',255,939,190)
flow('s4','p4',[(240,875),(240,850),(480,850)],'Saved routes',270,833,130)
flow('p4','r-out',[(580,885),(580,935)],'Route data',611,902,150,key='routing-handoff')
flow('r-in','p5',[(1065,505),(1065,545),(1000,545)],'Route data',1007,511,140,key='routing-handoff')
flow('admin5','p5',[(1110,400),(1110,560),(1000,560)],'Price updates',1008,439,95,key='price-in')
flow('p5','admin5',[(1000,578),(1185,578),(1185,380),(1155,380)],'Catalog / price status',1008,580,158,key='price-out')
flow('designer5','p5',[(880,920),(880,900),(800,900),(800,600),(820,600)],'Estimate request',824,891,140,key='estimate-in')
flow('p5','designer5',[(820,582),(770,582),(770,925),(820,925)],'Saved estimate',671,851,94,key='estimate-out')
flow('p5','s5',[(870,615),(870,820)],'Save prices\nand estimates',880,750,88)
flow('s5','p5',[(965,820),(965,615)],'Prices / snapshots',980,795,130)
flow('p5','client',[(1000,600),(1170,600),(1170,990),(50,990),(50,605),(80,605)],'Published cost snapshot',412,974,220,key='client-cost-out')
node('e-out','connector','E',1095,850,30,30)
node('e-in','connector','E',1010,700,30,30)
node('x-out','connector','X',1050,750,30,30)
node('x-in','connector','X',1135,870,30,30)
flow('export-main','e-out',[(1110,920),(1110,880)],'Export query',1000,887,80,key='export-in')
flow('e-in','p5',[(1025,700),(1025,675),(990,675),(990,615)],'Export query',1040,685,90,key='export-in')
flow('p5','x-out',[(980,615),(980,765),(1050,765)],'BOM',1085,738,80,key='export-out')
flow('x-in','export-main',[(1150,900),(1150,910),(1140,910),(1140,920)],'BOM',1133,840,35,key='export-out')
text('K: cost query. R: routes. V: publication refs. E: export query. X: CSV / XLSX BOM file.',220,1010,900,22,12)
end('01-level1','Data Flow Diagram Level 1 of VED Electrical Services')

# Page 2 mirrors the reference's full-page Level 2.1 access continuation.
begin('Continuation - Level 2.1 Access',760,'')
node('users','entity','Admin / Designer /\nClient',100,140,180,80)
node('oidc','entity','Linked Google /\nOIDC Provider',875,140,180,80)
node('a1','process','Password / linked\nGoogle sign-in',490,140,180,80,'1.1')
node('a2','process','Managed accounts\nand local roles',490,320,180,80,'1.2')
node('a3','process','Session, recovery\nand sign-in methods',490,500,180,80,'1.3')
node('s1','store','Accounts / methods /\nsecurity records',850,330,240,65,'D1/D6')
node('admin-a','entity','Administrator',80,330,150,65)
node('mail','entity','SMTP / Email\nService',80,430,150,50)
node('admin-reset','entity','Administrator',875,430,180,50)
node('a4','process','Revoke / archive\nworkspace access',850,500,180,80,'1.4')
horizontal('users','a1',162,'Sign-in data',key='auth-in')
horizontal('a1','oidc',162,'Auth request',key='oidc-out')
horizontal('oidc','a1',197,'OIDC claims',key='oidc-in')
flow('a1','a2',[(580,220),(580,320)],'Enabled identity',605,255,210)
horizontal('admin-a','a2',350,'Account / access changes',key='accounts-in')
horizontal('a2','admin-a',380,'Managed account status',key='accounts-out')
horizontal('a2','s1',350,'Account / method updates')
horizontal('s1','a2',380,'Stored account / role')
flow('a2','a3',[(580,400),(580,500)],'Account and access state',605,433,220)
flow('a3','users',[(580,580),(580,650),(60,650),(60,260),(180,260),(180,220)],'Session / access result',250,633,200,key='auth-out')
flow('a3','mail',[(490,515),(350,515),(350,450),(230,450)],'Verification mail',365,465,115,key='mail-out')
flow('mail','a3',[(230,470),(320,470),(320,555),(490,555)],'Delivery status',365,538,115,key='mail-in')
flow('admin-reset','a4',[(980,480),(980,500)],'Reset / revoke',1040,480,80)
flow('a4','admin-reset',[(850,550),(800,550),(800,460),(875,460)],'Scope / status',710,480,70)
flow('a4','s1',[(1030,550),(1160,550),(1160,360),(1090,360)],'Archive / revoke',1050,585,110)
flow('s1','a4',[(1090,380),(1130,380),(1130,520),(1030,520)],'Access / state',1055,420,70)
text('Admin-managed access; linked Google does not create accounts. Revocation keeps project history.',180,102,900,22,12)
text('Reset waits for backup; original files and history are retained.',720,610,450,22,12)
end('02-access','Data Flow Diagram Level 2.1 of VED Electrical Services')

# Page 3 contains two compact continuation figures, as reference page 3 does.
begin('Continuation - Level 2.2 and 2.3',1370,'')
for cid,label,y,num in [('f1','Intake, assignments\nand project uploads',145,'2.1'),('f2','Analyze local\nAI / CV sources',300,'2.2'),('f3','Review / correct\ncandidate results',455,'2.3')]:
 node(cid,'process',label,430,y,180,95 if cid=='f1' else 75,num)
node('designer-a','entity','Admin / Client /\nDesigner',80,170,150,70)
node('admin','entity','Administrator',80,320,150,60)
node('designer-b','entity','Electrical Designer',80,470,150,65)
for cid,label,y in [('source','Projects / originals /\nactivity records',155),('processing','Jobs / sources /\napproved legends',315),('review','Candidates / review\nrecords',470)]:
 node(cid,'store',label,820,y,240,65,'D2/D6' if cid=='source' else 'D2')
horizontal('designer-a','f1',175,'Intake / plan / messages',key='plan-in')
flow('f1','designer-a',[(430,205),(340,205),(340,270),(130,270),(130,240)],'Intake / project replies',165,254,165,key='plan-out')
horizontal('f1','source',175,'Project / activity data')
horizontal('source','f1',205,'Sources / replies')
flow('f1','f2',[(520,240),(520,300)],'Assigned source reference',542,252,220)
horizontal('admin','f2',335,'Approved legends',key='legend-in')
horizontal('f2','admin',365,'Legend / job status',key='legend-out')
horizontal('f2','processing',332,'Source / job updates')
horizontal('processing','f2',363,'Originals / job records')
flow('f2','f3',[(520,375),(520,455)],'Advisory candidates',542,402,210)
horizontal('designer-b','f3',489,'Review / corrections',key='plan-in-review')
horizontal('f3','designer-b',518,'Candidates / review status',key='plan-out-candidates')
horizontal('f3','review',491,'Candidate / review updates')
horizontal('review','f3',522,'Saved evidence / review')
node('g-out','connector','G',505,565,30,30)
flow('f3','g-out',[(520,530),(520,565)],'Saved review geometry',542,538,170,key='geometry')
text('Data Flow Diagram Level 2.2 of VED Electrical Services',40,600,1120,30,17,False,'center')
text('Admin creates and assigns projects. Client submits pending intake. Designer opens assigned plans; messages are role-scoped.',230,635,900,22,12)
node('g-in','connector','G',505,665,30,30)
node('l1','process','Edit and save\nshared geometry',430,715,180,75,'3.1')
node('publish','process','Review, publish\nor return proposal',820,855,180,85,'3.2')
node('l2','process','Read published\n2D / 3D layout',820,1040,180,85,'3.3')
node('designer-l','entity','Electrical Designer',80,740,150,70)
node('client-l','entity','Client',80,1100,150,70)
node('admin-l','entity','Administrator',80,855,150,70)
node('layout','store','Saved layout /\ncost versions',430,950,240,65,'D3/D5')
node('publication','store','Current publication /\nClient association',820,960,240,65,'D6')
flow('g-in','l1',[(520,695),(520,715)],'Saved review geometry',542,690,170,key='geometry')
horizontal('designer-l','l1',755,'Edit / save request',key='layout-edit')
flow('l1','designer-l',[(430,780),(300,780),(300,835),(130,835),(130,810)],'Saved layouts',170,818,120,key='layout-result')
flow('l1','layout',[(510,790),(510,950)],'Layout snapshot',531,857,100)
node('l-out','connector','L',705,780,30,30)
flow('l1','l-out',[(610,760),(720,760),(720,780)],'Metric geometry',737,760,150,key='metric-handoff')
flow('admin-l','publish',[(230,875),(300,875),(300,1030),(780,1030),(780,905),(820,905)],'Approve / return / publish',330,1029,220,key='publication-in')
flow('publish','admin-l',[(820,915),(800,915),(800,1055),(280,1055),(280,905),(230,905)],'Publication / decision status',330,1059,220,key='publication-out')
flow('layout','publish',[(640,950),(640,830),(900,830),(900,855)],'Layout / cost refs',770,807,200)
flow('publish','publication',[(860,940),(860,960)],'Publication refs',1010,936,150)
node('v-out','connector','V',1105,900,30,30)
flow('publish','v-out',[(1000,880),(1120,880),(1120,900)],'Publication refs',1010,855,160,key='publication-refs')
flow('l2','publication',[(880,1040),(880,1025)],'Access query',1070,1044,120)
flow('publication','l2',[(940,1025),(940,1040)],'Published versions',1070,1018,120)
flow('client-l','l2',[(230,1130),(300,1130),(300,1190),(900,1190),(900,1125)],'Published layout query',390,1174,180,key='client-layout-in')
flow('l2','client-l',[(1000,1100),(1120,1100),(1120,1220),(70,1220),(70,1145),(80,1145)],'Published 2D / 3D layout',410,1204,260,key='client-layout-out')
text('G: reviewed geometry. L: metric geometry. V: publication references. Returning a proposal withdraws Client visibility.',190,1250,1000,22,12)
end('03-analysis-layout','Data Flow Diagram Level 2.3 of VED Electrical Services')

# Page 4 repeats the reference's two-figure routing / estimate continuation.
begin('Continuation - Level 2.4 and 2.5',1380,'')
for cid,label,x,y,num in [('r1','Retrieve Canonical\nMetric Geometry',430,150,'4.1'),('r2','Generate Electrical\nRoute Points',430,310,'4.2'),('r3','Measure and Save\nRoute Version',820,450,'4.3')]:
 node(cid,'process',label,x,y,180,85 if cid=='r3' else 75,num)
node('designer-r','entity','Electrical Designer',80,170,150,70)
node('layout-r','store','Canonical layouts',820,155,240,65,'D3')
node('routes','store','Saved route versions',430,470,240,70,'D4')
node('l-in','connector','L',505,90,30,30)
flow('l-in','r1',[(520,120),(520,150)],'Metric geometry',542,125,160,key='metric-handoff')
horizontal('designer-r','r1',175,'Routing inputs',key='route-in')
horizontal('r1','layout-r',175,'Layout version selection')
horizontal('layout-r','r1',205,'Saved metric geometry')
flow('r1','r2',[(520,225),(520,310)],'Geometry / route settings',542,251,230)
flow('r2','r3',[(610,350),(700,350),(700,470),(820,470)],'Route points',720,453,95)
horizontal('r3','routes',493,'Route snapshot')
horizontal('routes','r3',523,'Saved lengths')
flow('r3','designer-r',[(1000,490),(1120,490),(1120,580),(50,580),(50,210),(80,210)],'Routes / lengths',355,564,180,key='route-out')
node('r-out','connector','R',1055,400,30,30)
flow('r3','r-out',[(1000,460),(1070,460),(1070,430)],'Route data',1007,436,90,key='routing-handoff')
text('Data Flow Diagram Level 2.4 of VED Electrical Services',40,613,1120,30,17,False,'center')
node('e1','process','Catalog, prices\nand pairings',430,715,180,75,'5.1')
node('e2','process','Compute BOM / save\ncaptured estimates',430,925,180,80,'5.2')
node('e3','process','Serve costs / export\nrole-scoped BOM',820,1110,180,80,'5.3')
node('admin-e','entity','Administrator',80,740,150,70)
node('designer-e','entity','Electrical Designer',80,935,150,70)
node('client-e','entity','Client',80,1100,150,70)
node('export-e','entity','Admin / Designer',80,1015,150,60)
node('e-out','connector','E',300,1040,30,30)
node('e-in','connector','E',700,1050,30,30)
node('x-out','connector','X',760,1200,30,30)
node('x-in','connector','X',350,1100,30,30)
node('prices','store','Materials / prices',820,730,250,65,'D5')
node('estimate','store','Estimate snapshots /\ncaptured prices',430,1130,240,65,'D5')
node('layout-e','store','Canonical layout\nversions',820,925,250,80,'D3')
node('r-in','connector','R',600,840,30,30)
horizontal('admin-e','e1',755,'Price updates',key='price-in')
horizontal('e1','admin-e',785,'Catalog / price status',key='price-out')
horizontal('e1','prices',755,'Catalog / price revisions')
horizontal('prices','e1',785,'Stored material prices')
flow('e1','e2',[(520,790),(520,925)],'Stored prices',542,801,120)
flow('r-in','e2',[(615,870),(615,900),(585,900),(585,925)],'Route data',633,883,100,key='routing-handoff')
horizontal('designer-e','e2',955,'Estimate request',key='estimate-in')
horizontal('e2','designer-e',990,'Saved estimate',key='estimate-out')
horizontal('e2','layout-e',951,'Layout version selection')
horizontal('layout-e','e2',990,'Verified geometry / quantities')
flow('e2','estimate',[(520,1005),(520,1130)],'Captured estimate items',542,1052,210)
horizontal('e3','estimate',1135,'Snapshot selection')
flow('estimate','e3',[(670,1175),(820,1175)],'Captured costs',700,1162,100)
node('v-in','connector','V',1035,1040,30,30)
flow('v-in','e3',[(1050,1070),(1050,1090),(955,1090),(955,1110)],'Publication refs',1010,1090,140,key='publication-refs')
flow('client-e','e3',[(230,1130),(300,1130),(300,1235),(900,1235),(900,1190)],'Published cost query',390,1219,220,key='client-cost-in')
flow('e3','client-e',[(1000,1170),(1120,1170),(1120,1265),(70,1265),(70,1145),(80,1145)],'Published cost snapshot',405,1249,220,key='client-cost-out')
flow('export-e','e-out',[(230,1055),(300,1055)],'Export query',235,1020,100,key='export-in')
flow('e-in','e3',[(715,1080),(715,1090),(840,1090),(840,1110)],'Export query',730,1073,100,key='export-in')
flow('e3','x-out',[(820,1185),(775,1185),(775,1200)],'BOM',720,1200,40,key='export-out')
flow('x-in','export-e',[(365,1100),(365,1085),(160,1085),(160,1075)],'BOM',235,1087,95,key='export-out')
text('Client reads published costs only. Admin / Designer exports CSV / XLSX. Draft previews remain provisional.',220,1270,950,20,12)
end('04-routing-cost','Data Flow Diagram Level 2.5 of VED Electrical Services')

# Remove blank bands, preserving each figure's geometry and its circulating paths.
ET.register_namespace('', 'http://www.w3.org/2000/svg')
for index,page in enumerate(PAGES):
    if index==0:continue
    old_h=page['height']
    def shift_y(y):
        if index==1:return y-30 if y>=80 else y
        if index==2:return y-70 if y>=120 else y
        return y-70 if y>=680 else y-30 if y>=80 else y
    new_h=shift_y(old_h)
    graph=MX[index].find('mxGraphModel')
    graph.set('pageHeight',str(new_h));graph.set('dy',str(new_h))
    for c in graph.find('root').findall('mxCell'):
        geometry=c.find('mxGeometry')
        if geometry is None:continue
        if c.get('parent')=='1' and c.get('vertex')=='1':
            geometry.set('y',str(shift_y(float(geometry.get('y','0')))))
        for point in geometry.findall('./Array/mxPoint'):
            point.set('y',str(shift_y(float(point.get('y')))))
    svg=ET.fromstring(page['svg']);svg.set('viewBox',f'0 0 {W} {new_h}')
    for i,element in enumerate(svg):
        if i==0:element.set('height',str(new_h));continue
        tag=element.tag.split('}')[-1]
        if tag in ('rect','text'):ys=[float(element.get('y','0'))]
        elif tag=='ellipse':ys=[float(element.get('cy'))-float(element.get('ry'))]
        elif tag in ('path','polygon'):
            nums=[float(x) for x in re.findall(r'-?\d+(?:\.\d+)?',element.get('d') or element.get('points'))]
            ys=nums[1::2]
        else:raise AssertionError(tag)
        dy=shift_y(min(ys))-min(ys)
        if dy:element.set('transform',f'translate(0,{dy})')
    page['svg']=ET.tostring(svg,encoding='unicode')
    for n in page['nodes'].values():n['y']=shift_y(n['y'])
    for f in page['flows']:f['points']=[(x,shift_y(y)) for x,y in f['points']]
    page['labels']=[(fid,(x,shift_y(y),w,h)) for fid,(x,y,w,h) in page['labels']]
    old_image=Image.open(OUT/(page['filename']+'.png'))
    compact=Image.new('RGB',(W,new_h),'white')
    compact.paste(old_image.crop((0,0,W,50)),(0,0))
    if index in (1,2):
        cut=80 if index==1 else 120
        compact.paste(old_image.crop((0,cut,W,old_h)),(0,50))
    else:
        compact.paste(old_image.crop((0,80,W,680)),(0,50))
        compact.paste(old_image.crop((0,680,W,old_h)),(0,610))
    page['height']=new_h
    compact.save(OUT/(page['filename']+'.png'))
    (OUT/(page['filename']+'.svg')).write_text(page['svg'],encoding='utf-8')

# Repeat collision checks on the final compact geometry, independently of rendering.
for page in PAGES:
    nodes,flows,labels=page['nodes'],page['flows'],page['labels']
    segments=[(f['id'],a,b) for f in flows for a,b in zip(f['points'],f['points'][1:])]
    for i,(fid,a,b) in enumerate(segments):
        for other,c,d in segments[i+1:]:
            if fid!=other and intersection(a,b,c,d):ISSUES.append((page['filename'],'Compact crossed flows',fid,other))
        for nid,n in nodes.items():
            if hit((n['x'],n['y'],n['w'],n['h']),a,b):ISSUES.append((page['filename'],'Compact arrow through node',fid,nid))
        for lid,rect in labels:
            if lid!=fid and hit(rect,a,b):ISSUES.append((page['filename'],'Compact arrow through label',fid,lid))
    for fid,(x,y,w,h) in labels:
        assert x>=0 and y>=52 and x+w<=W and y+h<=page['height']
        for nid,n in nodes.items():
            if x<n['x']+n['w'] and x+w>n['x'] and y<n['y']+n['h'] and y+h>n['y']:
                ISSUES.append((page['filename'],'Compact label through node',fid,nid))
    for i,(fid,a) in enumerate(labels):
        for other,b in labels[i+1:]:
            if a[0]<b[0]+b[2] and a[0]+a[2]>b[0] and a[1]<b[1]+b[3] and a[1]+a[3]>b[1]:
                ISSUES.append((page['filename'],'Compact overlapping labels',fid,other))
assert not ISSUES,ISSUES
assert len(PAGES)==4
expected={'p1':(480,130),'p2':(480,310),'p3':(480,530),'p4':(480,800),'p5':(820,530)}
assert all((PAGES[0]['nodes'][key]['x'],PAGES[0]['nodes'][key]['y'])==xy for key,xy in expected.items())
numbers=[n['number'] for p in PAGES[1:] for n in p['nodes'].values() if n['kind']=='process']
assert sorted(numbers)==sorted([f'{a}.{b}' for a,maximum in [(1,4),(2,3),(3,3),(4,3),(5,3)] for b in range(1,maximum+1)])

# Every physical continuation circle has one, and only one, correctly paired flow.
continuation_report={}
for context,pages in [('overview',PAGES[:1]),('details',PAGES[1:])]:
    letters={}
    for p in pages:
        for nid,n in p['nodes'].items():
            if n['kind']!='connector':continue
            adjacent=[f for f in p['flows'] if f['source']==nid or f['target']==nid]
            assert len(adjacent)==1,(context,nid,adjacent)
            f=adjacent[0]
            letters.setdefault(n['label'],[]).append((f['key'],f['label'],f['target']==nid))
    for letter,pair in letters.items():
        assert len(pair)==2 and pair[0][:2]==pair[1][:2] and pair[0][2]!=pair[1][2],(context,letter,pair)
    continuation_report[context]=letters

overview_keys={f['key'] for f in PAGES[0]['flows'] if f['key']}
detail_keys={f['key'] for p in PAGES[1:] for f in p['flows'] if f['key']}
assert overview_keys<=detail_keys,overview_keys-detail_keys
for p in PAGES:
    for f in p['flows']:
        a,b=p['nodes'][f['source']],p['nodes'][f['target']]
        for n in (a,b):
            if n['label']=='Client':
                assert f['key'] in {'client-layout-in','client-layout-out','client-cost-in','client-cost-out'},f

artifact_name='VED-DFD-Paper-Revision-2026-10-31'
native=OUT/(artifact_name+'.drawio')
ET.indent(MX,space='  ');ET.ElementTree(MX).write(native,encoding='utf-8',xml_declaration=True)
png_files=[]
for index,page in enumerate(PAGES):
    diagram=MX[index]
    cells=diagram.findall('.//mxCell');ids=[c.get('id') for c in cells]
    assert len(ids)==len(set(ids))
    for c in cells:
        for attr in ('parent','source','target'):
            if c.get(attr):assert c.get(attr) in ids,(index,c.get('id'),attr)
        assert 'shape=image' not in c.get('style','')
    single=ET.Element('mxfile',{'host':'app.diagrams.net','type':'device'})
    single.append(copy.deepcopy(diagram))
    metadata=PngImagePlugin.PngInfo();metadata.add_text('mxfile',quote(ET.tostring(single,encoding='unicode'),safe="~()*!.'"))
    target=OUT/(page['filename']+'.drawio.png')
    Image.open(OUT/(page['filename']+'.png')).save(target,pnginfo=metadata)
    from urllib.parse import unquote
    reopened=ET.fromstring(unquote(Image.open(target).info['mxfile']))
    assert len(reopened.findall('.//mxCell'))==len(cells)
    png_files.append(target)
ET.parse(native)
data=[{k:v for k,v in p.items() if k!='svg'} for p in PAGES]
(OUT/'dfd-data.json').write_text(json.dumps(data,indent=2),encoding='utf-8')

source_paths=[
Path('C:/Users/kupal/Downloads/SmartSpace-AR_-A-Personalized-Context-Aware-Augmented-Reality-Platform-for-Interactive-Interior-Design-and-Space-Optimization-Manuscript-1-5.pdf'),
Path('C:/Users/kupal/Downloads/VED-Updated-DFD-2026-10-31.zip'),
Path('C:/Users/kupal/Downloads/drive-download-20261030T184520Z-1-001.zip'),
Path(__file__).parent/'build_reference_dfd.py',
*[(ROOT_PATH/rel) for rel in [
'backend/app/services/local_accounts.py','backend/app/services/authentication.py',
'backend/app/services/client_intake_service.py','backend/app/services/client_workflow_service.py',
'backend/app/services/draft_approval_service.py','backend/app/services/approved_bom_publication.py',
'backend/app/services/workspace_reset.py','backend/app/api/routes/estimates.py',
'backend/app/api/routes/contact.py','backend/app/api/routes/notifications.py']]]
manifest=[{'path':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in source_paths if p.exists()]
(OUT/'source-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
verification={'pages':4,'main_processes':5,'detail_processes':len(numbers),
'main_process_positions_preserved':'PASS','crossings_and_collisions':ISSUES,
'text_fit':'PASS','native_editable_XML':'PASS','editable_PNG_metadata':'PASS',
'continuations':continuation_report,'overview_detail_keys':'PASS','separate_Client_and_private_export_flows':'PASS',
'compacted_heights':[p['height'] for p in PAGES],
'native_drawio_application_import':'NOT TESTED','application_tests':'NOT TESTED - diagram-only change'}
(OUT/'verification.json').write_text(json.dumps(verification,indent=2),encoding='utf-8')
readme='''# VED DFD — original-design paper revision, 31 October 2026

Open VED-DFD-Paper-Revision-2026-10-31.drawio in diagrams.net. All shapes, text, stores, continuation circles and arrows are native editable objects. Each drawio.png also opens as an editable individual page.

This replaces the rejected seven-page arrangement. It retains the ORIGINAL five-process staggered overview and its process positions, numbers, open-ended stores, black-and-white notation and circulating orthogonal arrows. The design reference is the seniors' manuscript, physical/printed pages 118–121. Reference content was not copied into the VED data model.

Four compact drawing pages follow that composition:
1. Connected five-process overview.
2. Access and account continuation (1.1–1.4).
3. Analysis/review (2.1–2.3), followed by layouts/publication (3.1–3.3).
4. Routing/measurement (4.1–4.3), followed by costing/export (5.1–5.3).

Changes from the original: Admin-managed accounts and password/linked-Google sign-in; email verification/recovery and revoked access; guarded reset/archiving; pending Client intake and role-scoped project communication; Admin allocation; saved shared geometry; Designer proposals and Admin approval/return/publication; withdrawal of Client visibility; captured historical costs; material catalogues/pairings; separate Admin/Designer CSV/XLSX BOM exports. Client published-output reads have separate arrows from private exports.

Current code allows Clients to submit pending project details/originals for Admin review. This is distinct from editing a design. Only associated, currently published saved layouts and cost versions are visible to Clients. Approval shown here is the application's publication decision, not professional electrical certification. Quantities/draft previews remain qualified planning results.

Logical stores preserve the ORIGINAL numbering: D1 accounts/roles/security; D2 projects, originals, processing evidence, legends and review records; D3 shared layout versions; D4 route versions/measurements; D5 catalogues, prices and captured estimates; D6 common publication, association, communication, activity and preservation records. Combined store codes identify several existing record groups, not new proposed tables. Original files and history remain preserved.

Matching continuation pairs carry the same payload and opposite arrival/departure direction: K cost query; G reviewed geometry; L metric geometry; R measured routing; V publication references; E export query; X CSV/XLSX BOM file. A repeated actor/store denotes the same external role/logical records.

Repository evidence: local_accounts.py and authentication.py; client_intake_service.py and client_workflow_service.py; draft_approval_service.py and approved_bom_publication.py; workspace_reset.py; routes/estimates.py, contact.py and notifications.py. source-manifest.json records source hashes. The previous audit is retained in ../update-20261031/README.md; its six-process numbering and rejected layout do not apply to this revision. No PDF-report endpoint or completed end-to-end VLM migration is claimed.

PASS: native XML parsing/references, 5 main + 16 detailed processes, preserved main positions, text fit, matched continuation payloads, overview/detail keys, zero crossed flows, zero arrow-through-node/other-label collisions and no overlapping nodes/flow captions. Checks run again after blank-band compression. Editable PNG metadata was reopened and checked. All four previews were visually inspected during authoring.
NOT TESTED: import in the diagrams.net application; application/API/database runtime tests (diagram-only work). No application code, database, original source ZIP/PDF or earlier diagram was modified.
'''
(OUT/'README.md').write_text(readme,encoding='utf-8')
previews=''.join(f'<article><img src="{p.name}" alt="{html.escape(PAGES[i]["name"])}"></article>' for i,p in enumerate(png_files))
(OUT/'preview.html').write_text('<!doctype html><meta charset="utf-8"><title>VED DFD — paper revision</title><style>body{margin:20px;background:#ddd;font-family:Arial}article{max-width:1200px;background:white;margin:0 auto 24px}img{display:block;width:100%;height:auto}@media print{@page{size:A4 portrait;margin:10mm}body{margin:0;background:white}article{break-after:page;margin:0}article:last-child{break-after:auto}}</style>'+previews,encoding='utf-8')
with ZipFile(OUT/(artifact_name+'.zip'),'w',ZIP_DEFLATED) as package:
    for p in [native,*png_files,OUT/'README.md',OUT/'preview.html',OUT/'verification.json',OUT/'source-manifest.json',*[OUT/(p['filename']+'.svg') for p in PAGES]]:
        package.write(p,p.name)
print(json.dumps({'drawio':str(native),'pages':len(PAGES),'height_after_compression':[p['height'] for p in PAGES],'issues':ISSUES}),flush=True)


