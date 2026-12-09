from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from lxml import etree
from copy import deepcopy
import json,posixpath

base=Path(__file__).resolve().parent.parent
src=ZipFile('C:/Users/kupal/Downloads/VED Thesis Presentation.pptx')
native=ZipFile(base/'.build/native-replacements.pptx')
files={name:src.read(name) for name in src.namelist()}
ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main','a':'http://schemas.openxmlformats.org/drawingml/2006/main','r':'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
REL='http://schemas.openxmlformats.org/package/2006/relationships'
CT='http://schemas.openxmlformats.org/package/2006/content-types'
mapping=json.loads((base/'.build/replacement-map.json').read_text())
outline=json.loads((base/'outline/slide-outline.json').read_text())
def dump(root):return etree.tostring(root,xml_declaration=True,encoding='UTF-8',standalone=True)
def xml(name):return etree.fromstring(files[name])
for index,target in enumerate(mapping,1):
    slide_name=f'ppt/slides/slide{target}.xml'
    rel_name=f'ppt/slides/_rels/slide{target}.xml.rels'
    oldrels=xml(rel_name)
    oldlayout=next(r.get('Target') for r in oldrels if r.get('Type').endswith('/slideLayout'))
    newrels=etree.fromstring(native.read(f'ppt/slides/_rels/slide{index}.xml.rels'))
    for r in list(newrels):
        kind=r.get('Type')
        if kind.endswith('/slideLayout'):r.set('Target',oldlayout)
        elif kind.endswith('/notesSlide'):newrels.remove(r)
        elif kind.endswith('/image'):
            original=posixpath.normpath(posixpath.join('ppt/slides',r.get('Target'))).lstrip('/')
            destination='ppt/media/ved-native-'+posixpath.basename(original)
            files[destination]=native.read(original)
            r.set('Target','../media/'+posixpath.basename(destination))
        else:raise RuntimeError('Unexpected replacement relationship '+kind)
    files[slide_name]=native.read(f'ppt/slides/slide{index}.xml')
    files[rel_name]=dump(newrels)

# Use a common PowerPoint/Canva font; retain explicit bold weight.
title_updates={2:'Background of the study',6:'Significance of the study',8:'Scope and limitations',16:'Research gap and VED’s contribution',22:'Thank you'}
for name in list(files):
    if name.startswith('ppt/slides/slide') and name.endswith('.xml'):
        root=xml(name)
        for font in root.xpath('//a:latin|//a:ea|//a:cs',namespaces=ns):
            old=font.get('typeface','')
            if old and not old.startswith('+'):
                if 'Bold' in old:font.getparent().set('b','1')
                font.set('typeface','Arial')
        number=int(Path(name).stem.replace('slide',''))
        if number in title_updates:
            candidates=[sp for sp in root.xpath('//p:sp',namespaces=ns) if sp.xpath('.//a:t',namespaces=ns)]
            title=candidates[0]
            nodes=title.xpath('.//a:t',namespaces=ns)
            nodes[0].text=title_updates[number]
            for node in nodes[1:]:node.text=''
        files[name]=dump(root)

# Add source-specific presenter notes to every slide.
master='ppt/notesMasters/notesMaster1.xml'
files[master]=native.read(master)
masterrels=etree.fromstring(native.read('ppt/notesMasters/_rels/notesMaster1.xml.rels'))
for r in masterrels:
    original=posixpath.normpath(posixpath.join('ppt/notesMasters',r.get('Target'))).lstrip('/')
    destination='ppt/theme/ved-notes-theme.xml'
    files[destination]=native.read(original)
    r.set('Target','../theme/ved-notes-theme.xml')
files['ppt/notesMasters/_rels/notesMaster1.xml.rels']=dump(masterrels)
template=etree.fromstring(native.read('ppt/notesSlides/notesSlide1.xml'))
links={1:'https://docs.google.com/document/d/1mKCWrnWCwYbDmCsJuPzwI8eCORo8ME9Qwu0Ni1IQVLM/edit',2:'https://docs.google.com/document/d/1fTe_bQ_ESjha14hwErA0KxvI_M8HaFL5KwaFM5qgxII/edit',3:'https://docs.google.com/document/d/1DlVrwJXXSj_IdZi-vvR143wwzOAyStYqq9FRAgA2Qt0/edit'}
for i,record in enumerate(outline['slides'],1):
    notes=deepcopy(template)
    shape=next(s for s in notes.xpath('//p:sp',namespaces=ns) if s.xpath('./p:nvSpPr/p:nvPr/p:ph[@type="body"]',namespaces=ns))
    body=shape.find('p:txBody',ns)
    for p in list(body.findall('a:p',ns)):body.remove(p)
    chapter=1 if i<=8 else 2 if i<=16 else 3
    lines=[record['source'],links[chapter],'',*record['points']]
    for line in lines:
        p=etree.SubElement(body,'{'+ns['a']+'}p');r=etree.SubElement(p,'{'+ns['a']+'}r');t=etree.SubElement(r,'{'+ns['a']+'}t');t.text=line
    files[f'ppt/notesSlides/notesSlide{i}.xml']=dump(notes)
    rels=etree.Element('{'+REL+'}Relationships',nsmap={None:REL})
    etree.SubElement(rels,'{'+REL+'}Relationship',Id='rId1',Type=ns['r']+'/notesMaster',Target='../notesMasters/notesMaster1.xml')
    etree.SubElement(rels,'{'+REL+'}Relationship',Id='rId2',Type=ns['r']+'/slide',Target=f'../slides/slide{i}.xml')
    files[f'ppt/notesSlides/_rels/notesSlide{i}.xml.rels']=dump(rels)
    sr=xml(f'ppt/slides/_rels/slide{i}.xml.rels')
    etree.SubElement(sr,'{'+REL+'}Relationship',Id='rIdVEDNotes',Type=ns['r']+'/notesSlide',Target=f'../notesSlides/notesSlide{i}.xml')
    files[f'ppt/slides/_rels/slide{i}.xml.rels']=dump(sr)

pr=xml('ppt/_rels/presentation.xml.rels')
etree.SubElement(pr,'{'+REL+'}Relationship',Id='rIdVEDNotesMaster',Type=ns['r']+'/notesMaster',Target='notesMasters/notesMaster1.xml')
files['ppt/_rels/presentation.xml.rels']=dump(pr)
presentation=xml('ppt/presentation.xml')
masterlist=etree.Element('{'+ns['p']+'}notesMasterIdLst')
etree.SubElement(masterlist,'{'+ns['p']+'}notesMasterId',attrib={'{'+ns['r']+'}id':'rIdVEDNotesMaster'})
presentation.insert(1,masterlist)
files['ppt/presentation.xml']=dump(presentation)
types=xml('[Content_Types].xml')
existing={x.get('PartName') for x in types}
for i in range(1,23):
    part=f'/ppt/notesSlides/notesSlide{i}.xml'
    if part not in existing:etree.SubElement(types,'{'+CT+'}Override',PartName=part,ContentType='application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml')
for part,content in [('/ppt/notesMasters/notesMaster1.xml','application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml'),('/ppt/theme/ved-notes-theme.xml','application/vnd.openxmlformats-officedocument.theme+xml')]:
    if part not in existing:etree.SubElement(types,'{'+CT+'}Override',PartName=part,ContentType=content)
if not any(x.get('Extension')=='png' for x in types):etree.SubElement(types,'{'+CT+'}Default',Extension='png',ContentType='image/png')
files['[Content_Types].xml']=dump(types)
output=base/'.build/ved-corrected-candidate.pptx'
with ZipFile(output,'w',ZIP_DEFLATED) as z:
    for name,data in files.items():z.writestr(name,data)
with ZipFile(output) as z:
    assert z.testzip() is None
    assert sum(len(etree.fromstring(z.read(f'ppt/slides/slide{i}.xml')).xpath('//a:tbl',namespaces=ns)) for i in range(1,23))==6
print(json.dumps({'candidate':str(output),'native_table_slides':[7,13,14,15,19,20],'slides':22,'notes':22}))
