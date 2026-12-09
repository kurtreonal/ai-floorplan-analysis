from pathlib import Path
import json
from collections import Counter
from pypdf import PdfReader
import pypdfium2 as pdfium
import pdfplumber
from PIL import Image,ImageOps,ImageDraw

base=Path(__file__).resolve().parent
source=Path('C:/Users/kupal/Downloads/ANATOLENS SLIDES.pdf')
reader=PdfReader(source)
pages=base/'reference-pages'
pages.mkdir(exist_ok=True)
audit=[]
document=pdfium.PdfDocument(source)
with pdfplumber.open(source) as pdf:
    for i,page in enumerate(pdf.pages):
        audit.append({'page':i+1,'text':reader.pages[i].extract_text(),'width':page.width,'height':page.height,'fonts':Counter(c['fontname'] for c in page.chars),'font_sizes':Counter(round(c['size'],1) for c in page.chars),'text_colors':Counter(str(c['non_stroking_color']) for c in page.chars),'rectangle_colors':Counter(str(c.get('non_stroking_color')) for c in page.rects)})
        document[i].render(scale=0.8).to_pil().save(pages/f'slide-{i+1:02}.png')
(base/'reference-audit.json').write_text(json.dumps(audit,indent=2),encoding='utf-8')
for group,start in enumerate(range(0,len(document),6),1):
    contact=Image.new('RGB',(1152,740),'#e5e7eb')
    draw=ImageDraw.Draw(contact)
    for j,index in enumerate(range(start,min(start+6,len(document)))):
        im=Image.open(pages/f'slide-{index+1:02}.png')
        im.thumbnail((560,315))
        x=(j%2)*576+8;y=(j//2)*246+24
        im=ImageOps.contain(im,(552,216))
        contact.paste(im,(x,y));draw.text((x,y-18),f'Reference slide {index+1}',fill='black')
    contact.save(pages/f'overview-{group}.png')
print(json.dumps({'slides':len(audit),'dimensions':[audit[0]['width'],audit[0]['height']],'fonts':list(set(k for a in audit for k in a['fonts'])),'text_colors':list(set(k for a in audit for k in a['text_colors']))},indent=2))
