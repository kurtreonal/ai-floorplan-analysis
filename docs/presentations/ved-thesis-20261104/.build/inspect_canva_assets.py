from pathlib import Path
from zipfile import ZipFile
from lxml import etree
import json,posixpath,shutil
from PIL import Image,ImageOps,ImageDraw
base=Path(__file__).resolve().parent.parent
folder=base/'assets/canva-library';folder.mkdir(exist_ok=True)
source=Path('C:/Users/kupal/Downloads/VED Redesign — Canva Template and Asset Working Board.pptx')
shutil.copy2(source,base/'.build/canva-template-and-assets.pptx')
ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main','a':'http://schemas.openxmlformats.org/drawingml/2006/main','r':'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
records=[]; pictures=[]
with ZipFile(source) as z:
 for n in range(1,12):
  rels={r.get('Id'):posixpath.normpath(posixpath.join('ppt/slides',r.get('Target'))) for r in etree.fromstring(z.read(f'ppt/slides/_rels/slide{n}.xml.rels'))}
  root=etree.fromstring(z.read(f'ppt/slides/slide{n}.xml'))
  for el in root.xpath('//p:sp[a:blipFill or p:spPr/a:blipFill] | //p:pic',namespaces=ns):
   prop=el.find('.//p:cNvPr',ns);blip=el.find('.//a:blip',ns)
   if blip is None:continue
   target=rels[blip.get('{'+ns['r']+'}embed')]
   file=folder/Path(target).name
   if not file.exists():file.write_bytes(z.read(target))
   xform=el.find('.//a:xfrm',ns);off=xform.find('a:off',ns);ext=xform.find('a:ext',ns)
   info={'slide':n,'file':file.name,'name':prop.get('name'),'description':prop.get('descr'),'x':int(off.get('x'))/9525,'y':int(off.get('y'))/9525,'w':int(ext.get('cx'))/9525,'h':int(ext.get('cy'))/9525}
   records.append(info)
 for file in folder.iterdir():
  try:
   im=Image.open(file).convert('RGBA');pictures.append((file,im.copy()))
  except:pass
 (folder/'asset-map.json').write_text(json.dumps(records,indent=2),encoding='utf-8')
 canvas=Image.new('RGB',(1000,((len(pictures)+3)//4)*205),'#e5e7eb');draw=ImageDraw.Draw(canvas)
 for i,(f,im) in enumerate(pictures):
  x=(i%4)*250;y=(i//4)*205
  im.thumbnail((230,170));canvas.paste(im,(x+(250-im.width)//2,y),im)
  draw.text((x+6,y+173),f.name,fill='black')
 canvas.save(base/'.build/canva-assets-overview.jpg')
print(json.dumps(records,indent=2))
