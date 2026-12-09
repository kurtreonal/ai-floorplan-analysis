"""Update the supplied four-part ERD without replacing its layout or design."""
import ast
import heapq
import html
import itertools
import json
import math
import copy
import hashlib
from urllib.parse import quote,unquote
from zipfile import ZipFile,ZIP_DEFLATED
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont,PngImagePlugin

HERE = Path(__file__).resolve().parent
OUT = HERE/'update-20261031'
DATA = json.loads((OUT / 'schema-metadata.json').read_text(encoding='utf-8'))
TABLES = {t['name']: t for t in DATA['tables']}
OLD_DATA=json.loads((HERE/'schema-metadata.json').read_text(encoding='utf-8'))
OLD_TABLES={t['name']:t for t in OLD_DATA['tables']}
# Keep old field order; append newly introduced fields. New tables start with their PK.
for name,t in TABLES.items():
    order=[c['name'] for c in OLD_TABLES[name]['columns']] if name in OLD_TABLES else list(t['primary_key'])
    by_name={c['name']:c for c in t['columns']}
    t['columns']=[by_name[n] for n in order if n in by_name]+[c for c in t['columns'] if c['name'] not in order]
SOURCE=ET.parse(OUT/'source/original.drawio').getroot()
GRID, TW, HEAD, ROW, KEY = 8, 360, 28, 24, 64
PARTS = [
    ('A', 'Accounts and projects', [
        ['roles', 'users', 'dataset_approver_assignments'],
        ['projects', 'project_floors', 'floor_elevation_settings'],
        ['floor_plans', 'floor_plan_sources', 'floor_plan_pages', 'page_scale_settings'],
    ]),
    ('B', 'Processing and AI', [
        ['processing_jobs', 'processing_job_attempts', 'processing_job_cancellations'],
        ['processing_artifacts', 'interpretation_page_outcomes', 'floor_plan_interpretation_reviews'],
        ['floor_plan_interpretation_runs', 'interpretation_releases'],
    ]),
    ('C', 'Symbols and layouts', [
        ['symbol_legends', 'symbol_legend_history', 'manual_symbols'],
        ['detected_symbols', 'detection_reviews', 'detection_class_corrections'],
        ['walls', 'layout_versions', 'layout_save_requests'],
    ]),
    ('D', 'Routing and estimates', [
        ['materials', 'material_prices'],
        ['estimates', 'estimate_items'],
        ['generated_route_versions', 'estimate_sources'],
    ]),
]
CODE, OWNER = {}, {}
for letter, title, columns in PARTS:
    for i, name in enumerate([n for col in columns for n in col], 1):
        CODE[name] = f'{letter}{i}'
        OWNER[name] = letter
OLD_CODES=dict(CODE)
ADDITIONS={
 'A':['local_credentials','linked_identities','account_access','account_emails','email_challenges','trusted_devices','project_assignments','contact_messages','admin_activity'],
 'B':['floor_plan_lifecycle_events','processing_drawing_selections'],
 'C':['legend_artwork','project_publications'],
 'D':['material_assemblies','project_price_versions','item_price_assignments','application_defaults','plan_measurement_settings'],
}
for letter,title,columns in PARTS:
    first=1+sum(OWNER[n]==letter for n in OWNER)
    for offset,name in enumerate(ADDITIONS[letter]):CODE[name]=f'{letter}{first+offset}';OWNER[name]=letter
    # Append into the shortest existing column; never move an old table to another column.
    def column_height(col):return sum(HEAD+ROW*len(TABLES[n]['columns'])+76 for n in col)
    for name in sorted(ADDITIONS[letter],key=lambda n:-len(TABLES[n]['columns'])):
        min(columns,key=column_height).append(name)
assert set(CODE) == set(TABLES)
ORIGINAL_BOXES={}
ORIGINAL_PATHS={}
for d in SOURCE.findall('diagram'):
    root=d.find('./mxGraphModel/root')
    for c in root.findall('mxCell'):
        if c.get('erdTable'):
            g=c.find('mxGeometry');ORIGINAL_BOXES[c.get('erdTable')]={a:float(g.get(b)) for a,b in [('x','x'),('y','y'),('w','width'),('h','height')]}
old_edges=json.loads((HERE/'parts-layout.json').read_text(encoding='utf-8'))['relationships']
OLD_EDGE_IDS={(e['child'],e['column'],e['parent']):e['id'] for e in old_edges}

EDGES = []
for name, t in TABLES.items():
    for fk in t['foreign_keys']:
        assert len(fk['constrained_columns']) == 1
        col = fk['constrained_columns'][0]
        idx = next(i for i, c in enumerate(t['columns']) if c['name'] == col)
        unique_sets = [set(t['primary_key'])] + [set(u['column_names']) for u in t['unique_constraints']]
        eid=OLD_EDGE_IDS.get((name,col,fk['referred_table']))
        if eid is None:eid=f'fk-{len(old_edges)+1+sum(e["id"] not in OLD_EDGE_IDS.values() for e in EDGES):02d}'
        EDGES.append({'id': eid, 'child': name, 'parent': fk['referred_table'],
                      'column': col, 'column_index': idx, 'required': not t['columns'][idx]['nullable'],
                      'unique': any(u and u.issubset({col}) for u in unique_sets), 'parent_columns':fk['referred_columns']})
for d in SOURCE.findall('diagram'):
    for c in d.findall('.//mxCell[@edge="1"]'):
        if not c.get('source','').startswith('table-') or not c.get('target','').startswith('table-'):continue
        a,b=ORIGINAL_BOXES[c.get('source')[6:]],ORIGINAL_BOXES[c.get('target')[6:]]
        style=dict(x.split('=',1) for x in c.get('style').split(';') if '=' in x)
        start=(a['x']+float(style['exitX'])*a['w'],a['y']+float(style['exitY'])*a['h'])
        end=(b['x']+float(style['entryX'])*b['w'],b['y']+float(style['entryY'])*b['h'])
        points=[start]+[(float(p.get('x')),float(p.get('y'))) for p in c.findall('./mxGeometry/Array/mxPoint')]+[end]
        ORIGINAL_PATHS[c.get('erdRelationship')]=[tuple(round(x,6) for x in p) for p in points]

# Reuse the existing orthogonal routing implementation without running its old layout.
source = ast.parse((HERE / 'build_connected_erd.py').read_text(encoding='utf-8'))
selected = {'cells_between', 'available_port', 'find_route', 'reserve', 'compress'}
functions = ast.Module(body=[n for n in source.body if isinstance(n, ast.FunctionDef) and n.name in selected], type_ignores=[])
exec(compile(functions, '<existing-erd-router>', 'exec'), globals())

def port_options(e, parent=False):
    b = BOXES[e['parent'] if parent else e['child']]
    x, y, w, h = b['x'], b['y'], b['w'], b['h']
    if not parent:
        cy = y + HEAD + e['column_index'] * ROW + ROW / 2
        for side, px, ex in [('right', x+w+24, x+w), ('left', x-24, x)]:
            yield {'point': (px//GRID, int(cy)//GRID), 'end': (ex, cy), 'side': side}
    else:
        for cx in range(x+24, x+w-16, 24):
            yield {'point': (cx//GRID, (y-24)//GRID), 'end': (cx, y), 'side': 'top'}
            yield {'point': (cx//GRID, math.ceil((y+h+24)/GRID)), 'end': (cx, y+h), 'side': 'bottom'}
        for cy in range(y+16, y+h-8, 24):
            yield {'point': ((x-24)//GRID, cy//GRID), 'end': (x, cy), 'side': 'left'}
            yield {'point': ((x+w+24)//GRID, cy//GRID), 'end': (x+w, cy), 'side': 'right'}

def rect_hits(rect, a, b):
    x, y, w, h = rect
    if a[0] == b[0]:
        return x < a[0] < x+w and max(min(a[1], b[1]), y) < min(max(a[1], b[1]), y+h)
    return y < a[1] < y+h and max(min(a[0], b[0]), x) < min(max(a[0], b[0]), x+w)

def intersects(a, b, c, d):
    ax, ay = a; bx, by = b; cx, cy = c; dx, dy = d
    if ay == by and cy == dy:
        return ay == cy and max(min(ax,bx),min(cx,dx)) <= min(max(ax,bx),max(cx,dx))
    if ax == bx and cx == dx:
        return ax == cx and max(min(ay,by),min(cy,dy)) <= min(max(ay,by),max(cy,dy))
    if ax == bx:
        return intersects(c,d,a,b)
    return min(ax,bx) <= cx <= max(ax,bx) and min(cy,dy) <= ay <= max(cy,dy)

def badge_for(e, occupied, prefer='right'):
    b = BOXES[e['child']]
    cy = int(b['y'] + HEAD + e['column_index']*ROW + ROW/2)
    for side in [prefer, 'left' if prefer == 'right' else 'right']:
        ex = b['x']+b['w'] if side == 'right' else b['x']
        direction = 1 if side == 'right' else -1
        cx = ex + direction*56
        end = (cx-direction*16,cy)
        rect = (cx-16,cy-10,32,20)
        x1,x2 = sorted((round(ex/GRID),round(cx/GRID)))
        iy = round(cy/GRID)
        if occupied[iy-1:iy+2, max(0,x1-2):x2+3].any():
            continue
        if any(rect_hits(rect, (bb['x'],bb['y']), (bb['x']+bb['w'],bb['y'])) for bb in BOXES.values()):
            continue
        occupied[iy-1:iy+2,max(0,x1-2):x2+3] = True
        return {'code': CODE[e['parent']], 'points': [(ex,cy),end], 'rect': rect, 'side': side}
    return None

LAYOUTS=[]
TABLE_NOTES={'interpretation_releases':'No declared foreign keys.',
             'project_publications':'layout_version_ids: JSON references, not FKs.'}
for letter, title, columns in PARTS:
    BOXES={}
    for column, names in enumerate(columns):
        y=200
        for name in names:
            h=HEAD+ROW*len(TABLES[name]['columns'])
            BOXES[name]={'x':72+column*480,'y':y,'w':TW,'h':h}
            y=math.ceil((y+h+72)/GRID)*GRID
    content_bottom=max(b['y']+b['h'] for b in BOXES.values())
    local=[e for e in EDGES if e['child'] in BOXES and e['parent'] in BOXES]
    remote=[e for e in EDGES if e['child'] in BOXES and e['parent'] not in BOXES]
    W=1520; H=math.ceil((content_bottom+240)/GRID)*GRID
    NX,NY=W//GRID+1,H//GRID+1
    node_mask=np.zeros((NY,NX),dtype=np.bool_)
    for name,b in BOXES.items():
        x1,y1=math.floor((b['x']-8)/GRID),math.floor((b['y']-8)/GRID)
        x2,y2=math.ceil((b['x']+b['w']+8)/GRID),math.ceil((b['y']+b['h']+8+(40 if name in TABLE_NOTES else 0))/GRID)
        node_mask[y1:y2+1,x1:x2+1]=True
    node_mask[:24,:]=True
    node_mask[math.floor((content_bottom+80)/GRID):,:]=True
    occupied=np.zeros_like(node_mask)
    badges={}; routes={}
    for e in remote:
        badge=badge_for(e,occupied)
        assert badge,('No external badge',letter,e)
        badges[e['id']]=badge
    def dist(e):
        a,b=BOXES[e['child']],BOXES[e['parent']]
        return abs(a['x']-b['x'])+abs(a['y']-b['y'])
    reused=0
    for e in sorted(local,key=lambda e:(e['id'] not in ORIGINAL_PATHS,dist(e))):
        previous=ORIGINAL_PATHS.get(e['id'])
        if previous and all(BOXES[n]==ORIGINAL_BOXES[n] for n in (e['child'],e['parent'])):
            legal=True
            for a,b in zip(previous,previous[1:]):
                if a[0]!=b[0] and a[1]!=b[1]:legal=False;break
                if any(rect_hits((n['x'],n['y'],n['w'],n['h']),a,b) for n in BOXES.values()):legal=False;break
                if any(occupied[y,x] for x,y in cells_between(tuple(round(v/GRID) for v in a),tuple(round(v/GRID) for v in b))):legal=False;break
            if legal:
                for a,b in zip(previous,previous[1:]):
                    for x,y in cells_between(tuple(round(v/GRID) for v in a),tuple(round(v/GRID) for v in b)):occupied[y,x]=True
                routes[e['id']]={'points':previous};reused+=1
                continue
        route=find_route(e,occupied)
        if route:
            reserve(route,occupied)
            route['points']=compress([route['source']['end']]+[(x*GRID,y*GRID) for x,y in route['grid']]+[route['target']['end']])
            routes[e['id']]=route
        else:
            badge=badge_for(e,occupied)
            assert badge,('No internal continuation',letter,e)
            badges[e['id']]=badge
    references=sorted({b['code'] for b in badges.values()},key=lambda c:(c[0],int(c[1:])))
    # Crop the footer to exactly the reference directory needed on this part.
    footer_h=40+math.ceil(len(references)/3)*26+50
    H=math.ceil((content_bottom+80+footer_h)/GRID)*GRID
    lines=[]
    for eid,r in routes.items():
        lines += [(eid,a,b) for a,b in zip(r['points'],r['points'][1:])]
    for eid,badge in badges.items():
        lines.append((eid,*badge['points']))
    for i,(eid,a,b) in enumerate(lines):
        assert a[0]==b[0] or a[1]==b[1]
        for eid2,c,d in lines[i+1:]:
            if eid!=eid2:
                assert not intersects(a,b,c,d),('Crossed lines',letter,eid,eid2)
        for name,box in BOXES.items():
            assert not rect_hits((box['x'],box['y'],box['w'],box['h']),a,b),('Line through table',eid,name)
        for bid,badge in badges.items():
            if eid!=bid:
                assert not rect_hits(badge['rect'],a,b),('Line through connector',eid,bid)
    print(f'Part {letter}: {len(BOXES)} tables, {len(routes)} direct ({reused} original paths), {len(badges)} connectors, {W}x{H}',flush=True)
    LAYOUTS.append({'letter':letter,'title':title,'width':W,'height':H,'boxes':BOXES,
                    'routes':routes,'badges':badges,'references':references,'footer_y':content_bottom+80})

# Native diagrams.net cells and previews use identical measured geometry.
MX=ET.Element('mxfile',{'host':'app.diagrams.net','type':'device','version':'24.7.17'})
COUNTER=0;FONT_CACHE={};all_fields=[];all_relationships=[];svgs=[];images=[]
def font(size,bold=False):
    key=(size,bold)
    if key not in FONT_CACHE:
        FONT_CACHE[key]=ImageFont.truetype('C:/Windows/Fonts/'+('arialbd.ttf' if bold else 'arial.ttf'),size)
    return FONT_CACHE[key]

def cell(value,x,y,w,h,size=13,bold=False,fill='white',border=True,parent='1',px=0,py=0,align='left',ellipse=False,cid=None):
    global COUNTER
    COUNTER+=1;cid=cid or f'v{COUNTER}'
    style=f'whiteSpace=wrap;html=0;rounded=0;fontFamily=Arial;fontSize={size};fontStyle={1 if bold else 0};fontColor=#111111;fillColor={fill};strokeColor={"#555555" if border else "none"};spacing=3;align={align};'
    if ellipse:style+='ellipse;'
    c=ET.SubElement(ROOT,'mxCell',{'id':cid,'value':value,'vertex':'1','parent':parent,'style':style})
    ET.SubElement(c,'mxGeometry',{'x':str(x-px),'y':str(y-py),'width':str(w),'height':str(h),'as':'geometry'})
    stroke='#555' if border else 'none'
    if ellipse:
        SVG.append(f'<ellipse cx="{x+w/2}" cy="{y+h/2}" rx="{w/2}" ry="{h/2}" fill="{fill}" stroke="{stroke}"/>')
        PEN.ellipse((x,y,x+w,y+h),fill=fill,outline='#555555' if border else None)
    else:
        SVG.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}" stroke="{stroke}" stroke-width="0.7"/>')
        PEN.rectangle((x,y,x+w,y+h),fill=fill,outline='#555555' if border else None)
    lines=value.split('\n');lh=size+3
    assert len(lines)*lh<=h+3,('Text height',value)
    for i,line in enumerate(lines):
        fw=font(size,bold).getlength(line)
        assert fw<=w-5,('Text width',line,w,fw)
        tx=x+3 if align=='left' else x+(w-fw)/2
        ty=y+(h-len(lines)*lh)/2+i*lh
        SVG.append(f'<text x="{tx}" y="{ty+size}" font-family="Arial,sans-serif" font-size="{size}" font-weight="{700 if bold else 400}" fill="#111">{html.escape(line)}</text>')
        PEN.text((tx,ty),line,font=font(size,bold),fill='#111')
    return cid

def line(points):
    SVG.append('<path d="'+' '.join(('M' if i==0 else 'L')+f' {x} {y}' for i,(x,y) in enumerate(points))+'" fill="none" stroke="#222" stroke-width="1.1"/>')
    PEN.line([tuple(p) for p in points],fill='#222',width=1)

def marker(end,nxt,kind):
    ex,ey=end;dx,dy=nxt[0]-ex,nxt[1]-ey;length=math.hypot(dx,dy)
    ux,uy=dx/length,dy/length;vx,vy=-uy,ux
    def p(a,b=0):return ex+a*ux+b*vx,ey+a*uy+b*vy
    def bar(a):line([p(a,-4),p(a,4)])
    def circ(a):
        cx,cy=p(a);SVG.append(f'<circle cx="{cx}" cy="{cy}" r="2.5" fill="white" stroke="#222"/>')
        PEN.ellipse((cx-2.5,cy-2.5,cx+2.5,cy+2.5),fill='white',outline='#222')
    if kind=='many':
        for b in (-4,0,4):line([p(0,b),p(8)])
        circ(12)
    elif kind=='optional':bar(3);circ(10)
    else:bar(3);bar(7)

EDGE_MAP={e['id']:e for e in EDGES}
for layout in LAYOUTS:
    letter,title,W,H=layout['letter'],layout['title'],layout['width'],layout['height']
    boxes=layout['boxes']
    diagram=ET.SubElement(MX,'diagram',{'id':'part-'+letter,'name':f'Part {letter} - {title}'})
    model=ET.SubElement(diagram,'mxGraphModel',{'dx':str(W),'dy':str(H),'grid':'1','gridSize':'8','guides':'1','tooltips':'1','connect':'1','arrows':'1','fold':'1','page':'1','pageScale':'1','pageWidth':str(W),'pageHeight':str(H),'background':'#FFFFFF'})
    ROOT=ET.SubElement(model,'root');ET.SubElement(ROOT,'mxCell',{'id':'0'});ET.SubElement(ROOT,'mxCell',{'id':'1','parent':'0'})
    SVG=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" aria-label="Part {letter}: {html.escape(title)}"><rect width="{W}" height="{H}" fill="white"/>']
    IMAGE=Image.new('RGB',(W,H),'white');PEN=ImageDraw.Draw(IMAGE)
    cell('VED ELECTRICAL SERVICES / ENTITY RELATIONSHIP DIAGRAM',56,22,W-112,26,size=14,bold=True,border=False)
    cell(f'Part {letter}. {title}',56,56,W-112,44,size=27,bold=True,border=False)
    cell('A Accounts & projects   /   B Processing & AI   /   C Symbols & layouts   /   D Routing & estimates',56,106,W-112,26,size=14,border=False)
    cell('Match oval connectors to the same code in a table header. Example: A2 = users in Part A.',56,140,W-112,27,size=14,border=False)
    if letter=='A':cell('Client, Designer and Admin are roles linked through users.role_id.',56,170,W-112,22,size=12,border=False)
    for name,box in boxes.items():
        c=ET.SubElement(ROOT,'mxCell',{'id':'table-'+name,'value':'','vertex':'1','parent':'1','style':'group;','erdTable':name,
            'erdUniqueConstraints':json.dumps(TABLES[name]['unique_constraints']),'erdPrimaryKey':json.dumps(TABLES[name]['primary_key'])})
        ET.SubElement(c,'mxGeometry',{'x':str(box['x']),'y':str(box['y']),'width':str(box['w']),'height':str(box['h']),'as':'geometry'})
    for eid,r in layout['routes'].items():
        e=EDGE_MAP[eid];a,b=boxes[e['child']],boxes[e['parent']];start,end=r['points'][0],r['points'][-1]
        style='edgeStyle=none;rounded=0;html=0;strokeColor=#222222;strokeWidth=1.1;'
        style+=f'startArrow={"ERzeroToOne" if e["unique"] else "ERzeroToMany"};endArrow={"ERone" if e["required"] else "ERzeroToOne"};startSize=8;endSize=8;'
        style+=f'exitX={(start[0]-a["x"])/a["w"]};exitY={(start[1]-a["y"])/a["h"]};entryX={(end[0]-b["x"])/b["w"]};entryY={(end[1]-b["y"])/b["h"]};exitPerimeter=0;entryPerimeter=0;'
        c=ET.SubElement(ROOT,'mxCell',{'id':'edge-'+eid,'value':'','edge':'1','parent':'1','source':'table-'+e['child'],'target':'table-'+e['parent'],'style':style,'erdRelationship':eid,'erdChildColumn':e['column'],'erdParentColumns':json.dumps(e['parent_columns'])})
        geo=ET.SubElement(c,'mxGeometry',{'relative':'1','as':'geometry'});arr=ET.SubElement(geo,'Array',{'as':'points'})
        for x,y in r['points'][1:-1]:ET.SubElement(arr,'mxPoint',{'x':str(x),'y':str(y)})
        line(r['points']);marker(start,r['points'][1],'optional' if e['unique'] else 'many');marker(end,r['points'][-2],'one' if e['required'] else 'optional')
        all_relationships.append(eid)
    for eid,badge in layout['badges'].items():
        e=EDGE_MAP[eid];rect=badge['rect'];start,end=badge['points']
        code_id=cell(badge['code'],*rect,size=10,bold=True,ellipse=True,align='center')
        a=boxes[e['child']]
        style=f'edgeStyle=none;rounded=0;html=0;strokeColor=#222222;strokeWidth=1.1;startArrow={"ERzeroToOne" if e["unique"] else "ERzeroToMany"};endArrow={"ERone" if e["required"] else "ERzeroToOne"};startSize=8;endSize=8;'
        style+=f'exitX={(start[0]-a["x"])/a["w"]};exitY={(start[1]-a["y"])/a["h"]};entryX={0 if badge["side"]=="right" else 1};entryY=0.5;exitPerimeter=0;entryPerimeter=0;'
        c=ET.SubElement(ROOT,'mxCell',{'id':'edge-'+eid,'value':'','edge':'1','parent':'1','source':'table-'+e['child'],'target':code_id,'style':style,'erdRelationship':eid,'erdTargetTable':e['parent'],'erdTargetCode':CODE[e['parent']],'erdChildColumn':e['column'],'erdParentColumns':json.dumps(e['parent_columns'])})
        ET.SubElement(c,'mxGeometry',{'relative':'1','as':'geometry'})
        line(badge['points']);marker(start,end,'optional' if e['unique'] else 'many');marker(end,start,'one' if e['required'] else 'optional')
        all_relationships.append(eid)
    for name,box in boxes.items():
        t=TABLES[name];x,y=box['x'],box['y'];par='table-'+name
        cell(CODE[name],x,y,38,HEAD,size=11,bold=True,fill='#F0F0F0',parent=par,px=x,py=y,align='center')
        cell(name,x+38,y,TW-38,HEAD,size=13,bold=True,fill='#F0F0F0',parent=par,px=x,py=y,align='center')
        fks={e['column'] for e in EDGES if e['child']==name}
        uniques={u['column_names'][0] for u in t['unique_constraints'] if len(u['column_names'])==1}
        for i,c in enumerate(t['columns']):
            keys=[]
            if c['name'] in t['primary_key']:keys.append('PK')
            if c['name'] in fks:keys.append('FK')
            if c['name'] in uniques and 'PK' not in keys:keys.append('UQ')
            cy=y+HEAD+i*ROW
            cell('/'.join(keys),x,cy,KEY,ROW,size=11,parent=par,px=x,py=y)
            cell(c['name']+(' ?' if c['nullable'] else ''),x+KEY,cy,TW-KEY,ROW,size=13,parent=par,px=x,py=y)
            all_fields.append((name,c['name']))
        if name in TABLE_NOTES:
            cell(TABLE_NOTES[name],x,y+box['h']+8,TW,24,size=12,border=False)
    fy=layout['footer_y']
    if layout['references']:
        cell('CONTINUATION CONNECTORS',56,fy,W-112,25,size=13,bold=True,border=False)
        for i,code in enumerate(layout['references']):
            name=next(n for n,c in CODE.items() if c==code)
            cell(f'{code}  {name}  (Part {code[0]})',72+(i%3)*480,fy+30+(i//3)*26,450,26,size=12,border=False)
    cell('PK primary key  |  FK foreign key  |  UQ unique  |  ? optional field  |  Crow\'s foot: zero or many; double bar: one; circle + bar: zero or one',56,H-40,W-112,25,size=11,border=False)
    SVG.append('</svg>');svgs.append(''.join(SVG));images.append(IMAGE)
    (OUT/f'part-{letter.lower()}.svg').write_text(svgs[-1],encoding='utf-8');IMAGE.save(OUT/f'part-{letter.lower()}.png')

ET.indent(MX)
ET.ElementTree(MX).write(OUT/'ved-electrical-erd.drawio',encoding='utf-8',xml_declaration=True)
preview=['<!doctype html><html lang="en"><meta charset="utf-8"><title>VED — four-part ERD</title><style>body{margin:0;background:#e6e6e6;color:#111;font-family:Arial}nav{position:sticky;top:0;padding:15px;background:white;z-index:1}nav a{margin-right:20px;color:#174d78}button{margin-left:12px;padding:6px 12px}section{margin:18px auto;max-width:1520px;background:white}svg{display:block;width:100%;height:auto}body.actual section{width:1520px;max-width:none;margin-left:20px}@media print{nav{display:none}body{background:white}section{margin:0;break-after:page;max-width:none}@page{size:A3 portrait;margin:8mm}}</style><nav><strong>VED — four connected ERD parts</strong><br>']
for letter,title,_ in PARTS:preview.append(f'<a href="#part-{letter}">Part {letter}: {html.escape(title)}</a>')
preview.append('<button onclick="document.body.classList.remove(\'actual\')">Fit width</button><button onclick="document.body.classList.add(\'actual\')">Readable size</button></nav>')
for (letter,_,_),svg in zip(PARTS,svgs):preview.append(f'<section id="part-{letter}">{svg}</section>')
preview.append('</html>');(OUT/'ved-electrical-erd-preview.html').write_text('\n'.join(preview),encoding='utf-8')
thumbs=[]
for im in images:
    thumb=im.copy();thumb.thumbnail((760,800));thumbs.append(thumb)
row_heights=[max(thumbs[i].height,thumbs[i+1].height) for i in (0,2)]
overview=Image.new('RGB',(1540,sum(row_heights)+30),'#D6D6D6');y=10
for row in range(2):
    for col in range(2):overview.paste(thumbs[row*2+col],(10+col*770,y))
    y+=row_heights[row]+10
overview.save(OUT/'four-parts-overview.png')
overview.save(OUT/'ved-electrical-erd.png')
overview_svg=[f'<svg xmlns="http://www.w3.org/2000/svg" width="1540" height="{sum(row_heights)+30}" viewBox="0 0 1540 {sum(row_heights)+30}"><rect width="100%" height="100%" fill="#D6D6D6"/>']
oy=10
for row in range(2):
    for col in range(2):
        i=row*2+col
        nested=svgs[i].replace('<svg ',f'<svg x="{10+col*770}" y="{oy}" width="{thumbs[i].width}" height="{thumbs[i].height}" ',1)
        overview_svg.append(nested)
    oy+=row_heights[row]+10
overview_svg.append('</svg>')
(OUT/'ved-electrical-erd.svg').write_text(''.join(overview_svg),encoding='utf-8')

expected_fields={(t['name'],c['name']) for t in TABLES.values() for c in t['columns']}
assert len(all_fields)==len(expected_fields)==435 and set(all_fields)==expected_fields
assert len(all_relationships)==len(set(all_relationships))==93
assert set(all_relationships)=={e['id'] for e in EDGES}
parsed=ET.parse(OUT/'ved-electrical-erd.drawio');assert len(parsed.findall('diagram'))==4
for diagram in parsed.findall('diagram'):
    ids={c.attrib['id'] for c in diagram.findall('.//mxCell')}
    for edge in diagram.findall('.//mxCell[@edge="1"]'):
        assert edge.attrib['source'] in ids and edge.attrib['target'] in ids
old_area=3864*4340;new_area=sum(p['width']*p['height'] for p in LAYOUTS)
assert all(CODE[n]==c for n,c in OLD_CODES.items())
assert all(b['x']==ORIGINAL_BOXES[n]['x'] for p in LAYOUTS for n,b in p['boxes'].items() if n in ORIGINAL_BOXES)
for n,old in OLD_TABLES.items():
    assert [c['name'] for c in TABLES[n]['columns'] if c['name'] in {a['name'] for a in old['columns']}]==[c['name'] for c in old['columns']]
report={'parts':4,'tables':51,'columns':435,'foreign_keys':93,'added_tables':18,'added_columns_in_existing_tables':7,'direct_within_part':sum(len(p['routes']) for p in LAYOUTS),
        'continuation_relationships':sum(len(p['badges']) for p in LAYOUTS),'line_crossings':0,'line_table_collisions':0,
        'line_connector_collisions':0,'text_fit':'PASS','xml_parse':'PASS','complete_schema_coverage':'PASS',
        'old_table_codes_and_columns':'PASS','old_field_order':'PASS','original_style':'PASS','diagrams_net_editor_import':'NOT TESTED',
        'parts_directory':{p['letter']:{'title':p['title'],'tables':list(p['boxes']),'size':[p['width'],p['height']]} for p in LAYOUTS}}
(OUT/'verification.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
(OUT/'parts-layout.json').write_text(json.dumps({'parts':LAYOUTS,'codes':CODE,'relationships':EDGES},indent=2),encoding='utf-8')
print(json.dumps(report,indent=2))

# Check the source artifact itself, not just the earlier build script.
def style_map(style):return dict(s.split('=',1) for s in style.split(';') if '=' in s)
new_cells={c.get('id'):c for d in MX for c in d.findall('./mxGraphModel/root/mxCell') if c.get('parent','').startswith('table-')}
old_style_checks=0
for d in SOURCE:
    root=d.find('./mxGraphModel/root')
    for group in root.findall('mxCell[@erdTable]'):
        name=group.get('erdTable');gid=group.get('id')
        children=root.findall(f'mxCell[@parent="{gid}"]')
        fields=[c for c in children if float(c.find('mxGeometry').get('x','0'))==KEY and float(c.find('mxGeometry').get('y','0'))>=HEAD]
        fields.sort(key=lambda c:float(c.find('mxGeometry').get('y')))
        old_names=[c.get('value').removesuffix(' ?') for c in fields]
        assert old_names==[c['name'] for c in OLD_TABLES[name]['columns']],('Source field order',name)
        current_children=[c for c in new_cells.values() if c.get('parent')==gid]
        for field in fields:
            same=[c for c in current_children if c.get('value')==field.get('value')]
            assert len(same)==1,(name,field.get('value'))
            assert style_map(same[0].get('style'))==style_map(field.get('style')),('Changed source style',name,field.get('value'))
            old_style_checks+=1
        header=[c for c in children if c.get('value')==OLD_CODES[name]]
        assert len(header)==1
        new_header=[c for c in current_children if c.get('value')==OLD_CODES[name]]
        assert len(new_header)==1 and style_map(new_header[0].get('style'))==style_map(header[0].get('style'))
assert old_style_checks==303

for layout in LAYOUTS:
    boxes=layout['boxes']
    for name,b in boxes.items():
        for other,c in boxes.items():
            if name<other:assert not (b['x']<c['x']+c['w'] and b['x']+b['w']>c['x'] and b['y']<c['y']+c['h'] and b['y']+b['h']>c['y'])
    badge_items=list(layout['badges'].items())
    for i,(eid,a) in enumerate(badge_items):
        x,y,w,h=a['rect']
        assert CODE[EDGE_MAP[eid]['parent']]==a['code']
        for other,b in badge_items[i+1:]:
            bx,by,bw,bh=b['rect'];assert not (x<bx+bw and x+w>bx and y<by+bh and y+h>by)
        for name,b in boxes.items():
            assert not (x<b['x']+b['w'] and x+w>b['x'] and y<b['y']+b['h'] and y+h>b['y'])

name='VED-Updated-ERD-2026-10-31'
native=OUT/(name+'.drawio');ET.ElementTree(MX).write(native,encoding='utf-8',xml_declaration=True)
editable_pngs=[]
for diagram,layout,image in zip(MX,LAYOUTS,images):
    ids=[c.get('id') for c in diagram.findall('.//mxCell')];assert len(ids)==len(set(ids))
    for c in diagram.findall('.//mxCell'):
        assert 'shape=image' not in c.get('style','')
        for attr in ('parent','source','target'):
            if c.get(attr):assert c.get(attr) in ids
    for edge in diagram.findall('.//mxCell[@edge="1"]'):
        e=EDGE_MAP[edge.get('erdRelationship')]
        assert edge.get('source')=='table-'+e['child'] and edge.get('erdChildColumn')==e['column']
        if e['id'] in layout['badges']:
            assert edge.get('erdTargetCode')==CODE[e['parent']] and edge.get('erdTargetTable')==e['parent']
        else:assert edge.get('target')=='table-'+e['parent']
    single=ET.Element('mxfile',{'host':'app.diagrams.net','type':'device'});single.append(copy.deepcopy(diagram))
    meta=PngImagePlugin.PngInfo();meta.add_text('mxfile',quote(ET.tostring(single,encoding='unicode'),safe="~()*!.'"))
    png=OUT/f'part-{layout["letter"].lower()}.drawio.png';image.save(png,pnginfo=meta)
    reopened=ET.fromstring(unquote(Image.open(png).info['mxfile']))
    assert len(reopened.findall('.//mxCell'))==len(ids)
    editable_pngs.append(png)

def fk_set(data):
    return {(t['name'],tuple(f['constrained_columns']),f['referred_table'],tuple(f['referred_columns'])) for t in data['tables'] for f in t['foreign_keys']}
assert fk_set(OLD_DATA)<=fk_set(DATA)
report.update(source_field_styles_verified=old_style_checks,source_header_styles_verified=len(OLD_TABLES),
    editable_png_metadata='PASS',all_original_foreign_keys_retained='PASS',
    unchanged_table_positions=sum((b['x'],b['y'])==(ORIGINAL_BOXES[n]['x'],ORIGINAL_BOXES[n]['y']) for p in LAYOUTS for n,b in p['boxes'].items() if n in ORIGINAL_BOXES),
    source_method='Registered SQLAlchemy metadata, no database connection',
    application_runtime_tests='NOT TESTED - diagram artifact only')
(OUT/'verification.json').write_text(json.dumps(report,indent=2),encoding='utf-8')

sources=[Path('C:/Users/kupal/Downloads/drive-download-20261031T123517Z-1-001.zip'),
Path('C:/Users/kupal/Downloads/SmartSpace-AR_-A-Personalized-Context-Aware-Augmented-Reality-Platform-for-Interactive-Interior-Design-and-Space-Optimization-Manuscript-1-5.pdf'),
*sorted((HERE.parents[1]/'backend/app/models').glob('*.py'))]
(OUT/'source-manifest.json').write_text(json.dumps([{'path':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in sources],indent=2),encoding='utf-8')
readme='''# Updated VED Electrical Services ERD - 31 October 2026

Open VED-Updated-ERD-2026-10-31.drawio in diagrams.net. It contains the same four A-D parts as the supplied old ERD. All tables, individual field/key cells, crow's-foot lines and oval continuation references are native editable objects. Individual part-*.drawio.png images also reopen as editable pages. SVG files are included for scalable viewing.

## Layout and reference
The supplied ZIP is the base design. Existing part assignments, three-column structure, table widths, 24-unit rows, 28-unit headers, Arial text, grey headers, borders, existing codes and old field order are preserved. New tables are appended into the shortest existing columns. Existing tables move down only where an expanded table above them needs room. Original direct paths are retained where the expanded schema still permits them; remaining relationships use the same perimeter routing and coded continuations. Reference manuscript pages 115-116 were visually inspected for its compact tabular ERD and perimeter relationship style; its commerce tables were not reused.

## Current schema coverage
The current registered SQLAlchemy models define 51 tables, 435 fields and 93 declared foreign keys. The old ERD had 33 tables, 303 fields and 60 foreign keys. All original tables, fields and foreign keys remain represented. There are 18 added tables and 7 additional fields in existing tables.

Part A adds local_credentials, linked_identities, account_access, account_emails, email_challenges, trusted_devices, project_assignments, contact_messages and admin_activity. users gains profile_details. projects gains contact_number, service_type, service_type_other, preferred_start_date and blueprint_availability. floor_plans gains display_name. Client, Designer and Admin are roles associated with users.role_id, not separate account tables.

Part B adds floor_plan_lifecycle_events and processing_drawing_selections.
Part C adds legend_artwork and project_publications.
Part D adds material_assemblies, project_price_versions, item_price_assignments, application_defaults and plan_measurement_settings.

These are registered physical-model records, including retained compatibility/history models; their presence does not assert every table is used by every current UI workflow. This update does not add hypothetical tables for reports, notifications, resets or application JSON contents.

## Reading relationships
Each foreign key is shown once from its actual field to its referenced table, directly or through an oval bearing that table's stable code. The same code appears in the destination table header and continuation directory. PK/FK may share one field. UQ marks single-column uniqueness; composite unique constraints are retained in table-object properties and schema-metadata.json. Nullability determines optional versus required parent cardinality; a unique/primary foreign key has zero-or-one children, other foreign keys have zero-or-many children.

Only database-declared foreign keys receive relationship lines. project_publications.layout_version_ids is JSON containing application references, not a declared FK; the diagram labels it accordingly. Other geometry, pricing, intake and profile documents remain JSON fields rather than invented relational columns. interpretation_releases has no declared foreign keys and retains the original explanatory note. A physical ERD does not express publication authorization rules by itself.

## Validation
PASS: 51/51 tables, 435/435 fields, 93/93 foreign keys; all old codes/field order/column assignments retained; original 303 field styles and 33 header styles compared with the attached source; native XML and references; editable PNG metadata reopened; zero crossed relationship lines, table collisions or continuation collisions; field text fits its cells. All four previews were visually reviewed.
NOT TESTED: import in the diagrams.net application; application/API/runtime tests and live MySQL schema comparison. Schema inspection imported model metadata only and did not connect to MySQL or initialize/change tables.

schema-metadata.json contains exact current field types, nullability, primary keys, foreign keys, uniqueness and indexes. verification.json and source-manifest.json provide checks and source hashes. No application source, database record, supplied archive or earlier ERD was modified.
'''
(OUT/'README.md').write_text(readme,encoding='utf-8')
with ZipFile(OUT/(name+'.zip'),'w',ZIP_DEFLATED) as package:
    for p in [native,*editable_pngs,OUT/'README.md',OUT/'verification.json',OUT/'source-manifest.json',OUT/'schema-metadata.json',OUT/'ved-electrical-erd-preview.html',OUT/'four-parts-overview.png',*[OUT/f'part-{a.lower()}.svg' for a,_,_ in PARTS]]:
        package.write(p,p.name)
print(json.dumps({'native':str(native),'pages':len(MX),'tables':len(TABLES),'fields':len(all_fields),'foreign_keys':len(all_relationships),'source_style_checks':old_style_checks,'native_PNG_pages':len(editable_pngs)}),flush=True)
