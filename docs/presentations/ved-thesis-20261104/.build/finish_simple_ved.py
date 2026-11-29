from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from copy import deepcopy
from lxml import etree
import shutil
base=Path(__file__).resolve().parent.parent
source=ZipFile('C:/Users/kupal/Downloads/VED Chapters 1–3 — Canva Asset Redesign.pptx')
authored=ZipFile(base/'.build/simple-ved-intermediate.pptx')
files={k:authored.read(k) for k in authored.namelist()}
ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main','a':'http://schemas.openxmlformats.org/drawingml/2006/main'}
for n in [7,13,14,15,19,20]:
 name=f'ppt/slides/slide{n}.xml'
 original=etree.fromstring(source.read(name));new=etree.fromstring(files[name])
 old_frames=original.xpath('//p:graphicFrame[a:graphic/a:graphicData/a:tbl]',namespaces=ns)
 new_frames=new.xpath('//p:graphicFrame[a:graphic/a:graphicData/a:tbl]',namespaces=ns)
 for src,dst in zip(old_frames,new_frames):
  replacement=deepcopy(src)
  replacement.find('p:nvGraphicFramePr/p:cNvPr',ns).set('id',dst.find('p:nvGraphicFramePr/p:cNvPr',ns).get('id'))
  for f in replacement.xpath('.//a:latin',namespaces=ns):
   if 'bold' in f.get('typeface','').lower():f.getparent().set('b','1')
   f.set('typeface','Arial')
  dst.getparent().replace(dst,replacement)
 files[name]=etree.tostring(new,xml_declaration=True,encoding='UTF-8',standalone=True)
out=base/'output/VED-Simple-UI-Presentation-2026-11-05.pptx'
with ZipFile(out,'w',ZIP_DEFLATED) as z:
 for name,data in files.items():z.writestr(name,data)
print(out)
