from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import pypdfium2 as pdfium
import json

HERE=Path(__file__).resolve().parent
SUMMARY=[]
for chapter in [1,2,3]:
    source=HERE/'revised-pdf'/f'VED-Chapter-{chapter}-Revised-Highlighted-2026-11-04.pdf'
    target=HERE/f'rendered-chapter-{chapter}'
    target.mkdir(exist_ok=True)
    pdf=pdfium.PdfDocument(source)
    thumbs=[]
    for number,page in enumerate(pdf,1):
        image=page.render(scale=1.7).to_pil().convert('RGB')
        image.save(target/f'page-{number:02}.png')
        thumb=image.copy();thumb.thumbnail((200,285));thumbs.append(thumb)
    cols=5;rows=(len(thumbs)+cols-1)//cols
    overview=Image.new('RGB',(cols*220,rows*315),'#dddddd');pen=ImageDraw.Draw(overview)
    for i,image in enumerate(thumbs):
        x=10+(i%cols)*220;y=8+(i//cols)*315
        pen.text((x,y),str(i+1),fill='black');overview.paste(image,(x,y+22))
    overview.save(target/'overview.png')
    SUMMARY.append({'chapter':chapter,'pages':len(pdf),'folder':str(target.resolve())})
print(json.dumps(SUMMARY,indent=2))
