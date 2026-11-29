"""Inspect the user-supplied sprint artwork and recover native editable cells."""
from pathlib import Path
from zipfile import ZipFile
from urllib.parse import unquote
from io import BytesIO
import xml.etree.ElementTree as E
import json,base64,zlib,hashlib
from PIL import Image

out=Path(__file__).resolve().parent/'update-20261104';out.mkdir(exist_ok=True)
source=out/'source';source.mkdir(exist_ok=True)
pages={};versions=[]
with ZipFile('C:/Users/kupal/Downloads/SPRINT-20261103T165056Z-1-001.zip') as z:
    for info in z.infolist():
        if not info.filename.lower().endswith('.png'):continue
        data=z.read(info);p=source/Path(info.filename).name;p.write_bytes(data)
        im=Image.open(BytesIO(data));mx=E.fromstring(unquote(im.info['mxfile']))
        for diagram in mx.findall('diagram'):
            if diagram.find('mxGraphModel') is None:
                diagram.append(E.fromstring(unquote(zlib.decompress(base64.b64decode(diagram.text),-15).decode())))
                diagram.text=None
            key=diagram.get('id');digest=hashlib.sha256(E.tostring(diagram)).hexdigest()
            pages.setdefault(key,{}).setdefault(digest,[]).append(p.name)
        versions.append(mx)
        print('IMAGE',p.name,im.size,'native pages',len(mx),flush=True)
E.ElementTree(versions[0]).write(source/'original.drawio',encoding='utf-8',xml_declaration=True)
dump=[]
for d in versions[0]:
    model=d.find('mxGraphModel');cells=model.findall('./root/mxCell')
    labels=[{'id':c.get('id'),'value':c.get('value'),'parent':c.get('parent'),
             'style':c.get('style'),'geometry':c.find('mxGeometry').attrib} for c in cells if c.get('value')]
    dump.append({'id':d.get('id'),'name':d.get('name'),'width':model.get('pageWidth'),'height':model.get('pageHeight'),'labels':labels})
    keep=[x for x in labels if x['parent'].startswith('panel-') or x['value'].startswith('Current:') or 'phase' in x['value'].lower() or 'snapshot' in x['value'].lower() or 'gate' in x['value'].lower() or 'October' in x['value'] or 'September' in x['value']]
    print(json.dumps({'page':d.get('name'),'size':[model.get('pageWidth'),model.get('pageHeight')],
                      'content':[(x['id'],x['value']) for x in keep]}),flush=True)
(source/'source-cells.json').write_text(json.dumps(dump,indent=2),encoding='utf-8')
print('CONSISTENT EMBEDDED DIAGRAMS',all(len(v)==1 for v in pages.values()),flush=True)
