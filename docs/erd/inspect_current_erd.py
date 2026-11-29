"""Read the supplied diagram and registered SQLAlchemy schema; do not connect to a DB."""
from pathlib import Path
from zipfile import ZipFile
import sys,json,base64,zlib,hashlib
from urllib.parse import unquote
from io import BytesIO
import xml.etree.ElementTree as ET
from PIL import Image

HERE=Path(__file__).resolve().parent
OUT=HERE/'update-20261031';OUT.mkdir(exist_ok=True)
SOURCE=OUT/'source';SOURCE.mkdir(exist_ok=True)
archive=Path('C:/Users/kupal/Downloads/drive-download-20261031T123517Z-1-001.zip')
with ZipFile(archive) as z:
    for item in z.infolist():
        if not item.filename.lower().endswith('.png'):continue
        data=z.read(item)
        target=SOURCE/Path(item.filename).name;target.write_bytes(data)
        im=Image.open(BytesIO(data));mx=ET.fromstring(unquote(im.info['mxfile']))
        for d in mx.findall('diagram'):
            if d.find('mxGraphModel') is None:
                d.append(ET.fromstring(unquote(zlib.decompress(base64.b64decode(d.text),-15).decode())))
                d.text=None
        if not (SOURCE/'original.drawio').exists():
            ET.ElementTree(mx).write(SOURCE/'original.drawio',encoding='utf-8',xml_declaration=True)
        print('SOURCE',target.name,im.size,'pages',len(mx),flush=True)

repo=HERE.parents[1]
sys.path[:0]=[str(repo/'backend'),str(repo/'backend/.venv/Lib/site-packages')]
import app.models
from app.models.base import Base
from sqlalchemy import UniqueConstraint

tables=[]
for name,t in sorted(Base.metadata.tables.items()):
    unique=[{'name':c.name,'column_names':[x.name for x in c.columns]} for c in t.constraints if isinstance(c,UniqueConstraint)]
    indexes=[{'name':c.name,'column_names':[x.name for x in c.columns],'unique':c.unique} for c in t.indexes]
    unique += [{'name':i['name'],'column_names':i['column_names']} for i in indexes if i['unique']]
    tables.append({'name':name,'columns':[{'name':c.name,'type':str(c.type),'nullable':c.nullable} for c in t.columns],
        'primary_key':[c.name for c in t.primary_key.columns],
        'foreign_keys':[{'constrained_columns':[x.name for x in f.columns],
            'referred_table':f.referred_table.name,'referred_columns':[e.column.name for e in f.elements],
            'name':f.name,'ondelete':f.ondelete} for f in t.foreign_key_constraints],
        'unique_constraints':unique,'indexes':indexes})
schema={'source':'Registered SQLAlchemy model metadata; no database connection','tables':tables}
(OUT/'schema-metadata.json').write_text(json.dumps(schema,indent=2),encoding='utf-8')
old=json.loads((HERE/'schema-metadata.json').read_text(encoding='utf-8'))
oldtables={t['name']:t for t in old['tables']}
current={t['name']:t for t in tables}
diff={'old_tables':len(oldtables),'current_tables':len(current),'current_columns':sum(len(t['columns']) for t in tables),
    'current_foreign_keys':sum(len(t['foreign_keys']) for t in tables),
    'added_tables':sorted(current.keys()-oldtables.keys()),'removed_tables':sorted(oldtables.keys()-current.keys()),
    'changed_tables':{n:{'added_columns':sorted({c['name'] for c in current[n]['columns']}-{c['name'] for c in oldtables[n]['columns']}),
                        'removed_columns':sorted({c['name'] for c in oldtables[n]['columns']}-{c['name'] for c in current[n]['columns']})}
        for n in current.keys()&oldtables.keys() if current[n]!=oldtables[n]}}
(OUT/'schema-diff.json').write_text(json.dumps(diff,indent=2),encoding='utf-8')
print(json.dumps(diff,indent=2),flush=True)
for page in mx.findall('diagram'):
    model=page.find('mxGraphModel');cells=model.findall('./root/mxCell')
    groups=[c for c in cells if c.get('erdTable')]
    print('PAGE',page.get('name'),model.get('pageWidth'),model.get('pageHeight'),
        [(c.get('erdTable'),c.find('mxGeometry').attrib) for c in groups],flush=True)
