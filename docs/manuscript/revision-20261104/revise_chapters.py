"""Revise local chapter copies, preserve the source formatting, highlight edits."""
from pathlib import Path
from copy import deepcopy
from difflib import SequenceMatcher
from zipfile import ZipFile
from PIL import Image
from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph
from docx.shared import Inches, Pt
from lxml import etree
import hashlib
import json
import re

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
OUT = HERE / 'updated'
OUT.mkdir(exist_ok=True)
REVISIONS = json.loads((HERE/'revisions.json').read_text(encoding='utf-8'))
CHANGES = []

def yellow(rpr):
    for old in rpr.findall(qn('w:highlight')):
        rpr.remove(old)
    highlight=OxmlElement('w:highlight');highlight.set(qn('w:val'),'yellow');rpr.append(highlight)

def token_spans(text):
    return [(m.group(),m.start(),m.end()) for m in re.finditer(r'\s+|\w+|[^\w\s]',text)]

def revise(p,new,ch,location,force_highlight=False):
    old=p.text
    source_runs=[];offset=0
    for r in p.runs:
        if r.text:
            source_runs.append((offset,offset+len(r.text),deepcopy(r._r.rPr)))
            offset+=len(r.text)
    fallback=next((rpr for _,_,rpr in source_runs if rpr is not None),None)
    if fallback is None:
        fallback=OxmlElement('w:rPr')
    def props(position):
        item=next((pr for start,end,pr in source_runs if start<=position<end),fallback)
        return deepcopy(item) if item is not None else OxmlElement('w:rPr')
    # Preserve drawing/field nodes. Only text-bearing runs are replaced.
    for r in list(p._p.findall(qn('w:r'))):
        if r.findall(qn('w:t')) or r.findall(qn('w:tab')) or r.findall(qn('w:br')):
            if r.xpath('.//w:drawing'):
                for node in list(r):
                    if node.tag in [qn('w:t'),qn('w:tab'),qn('w:br')]: r.remove(node)
            else: p._p.remove(r)
    a,b=token_spans(old),token_spans(new)
    matcher=SequenceMatcher(None,[x[0] for x in a],[x[0] for x in b],autojunk=False)
    pieces=[]
    for op,i,j,k,l in matcher.get_opcodes():
        if op=='delete': continue
        if k==l: continue
        start=b[k][1];end=b[l-1][2]
        if op=='equal' and not force_highlight:
            old_start=a[i][1]
            for run_start,run_end,rpr in source_runs:
                lo=max(old_start,run_start);hi=min(old_start+(end-start),run_end)
                if lo<hi:
                    pieces.append((new[start+lo-old_start:start+hi-old_start],deepcopy(rpr) if rpr is not None else OxmlElement('w:rPr'),False))
        else:
            position=a[i][1] if i<len(a) else max(0,len(old)-1)
            pieces.append((new[start:end],props(position),True))
    if not pieces and new:
        pieces=[(new,deepcopy(fallback),True)]
    # Place new text before retained image/field runs, after paragraph properties.
    insertion=1 if p._p.pPr is not None else 0
    for value,rpr,changed in pieces:
        if changed: yellow(rpr)
        run=OxmlElement('w:r');run.append(rpr)
        for index,line in enumerate(value.split('\n')):
            if index: run.append(OxmlElement('w:br'))
            t=OxmlElement('w:t');t.set(qn('xml:space'),'preserve');t.text=line;run.append(t)
        p._p.insert(insertion,run);insertion+=1
    assert p.text==new,(location,p.text,new)
    if old!=new or force_highlight:
        CHANGES.append({'chapter':ch,'location':str(location),'kind':'text' if old!=new else 'caption_for_updated_figure','before':old,'after':new})

def add_after(anchor,text,ch,location,template=None,bold=False):
    element=OxmlElement('w:p')
    if (template or anchor)._p.pPr is not None:
        element.append(deepcopy((template or anchor)._p.pPr))
        # A body paragraph can terminate a source section. Never duplicate that
        # section break when borrowing its typography for an added paragraph.
        for node in list(element[0]):
            if node.tag in [qn('w:sectPr'),qn('w:pageBreakBefore')]: element[0].remove(node)
    anchor._p.addnext(element)
    p=Paragraph(element,anchor._parent)
    r=p.add_run(text)
    if template is not None:
        rpr=next((x._r.rPr for x in template.runs if x.text and x._r.rPr is not None),None)
        if rpr is not None:
            r._r.insert(0,deepcopy(rpr))
    yellow(r._r.get_or_add_rPr())
    if bold: r.bold=True
    CHANGES.append({'chapter':ch,'location':str(location),'kind':'added_paragraph','before':'','after':text})
    return p

def drawing_only(p):
    return not p.text.strip() and bool(p._p.xpath('.//w:drawing'))

def move_drawings_after(p):
    element=OxmlElement('w:p')
    if p._p.pPr is not None: element.append(deepcopy(p._p.pPr))
    p._p.addnext(element)
    new=Paragraph(element,p._parent)
    for drawing in list(p._p.xpath('.//w:drawing')):
        run=OxmlElement('w:r');drawing.getparent().remove(drawing);run.append(drawing);new._p.append(run)
    new.paragraph_format.alignment=1
    new.paragraph_format.line_spacing=1
    new.paragraph_format.keep_with_next=True
    return new

def replace_figure(doc,p,image,ch,caption=None):
    image=Path(image)
    blips=p._p.xpath('.//a:blip')
    assert len(blips)==1,(p.text,image)
    part=doc.part.related_parts[blips[0].get(qn('r:embed'))]
    assert part.content_type=='image/png'
    part._blob=image.read_bytes()
    with Image.open(image) as im:
        width,height=im.size
    physical_w=min(5.7,Inches(5.7).inches)
    physical_h=physical_w*height/width
    if physical_h>8.1:
        physical_h=8.1;physical_w=physical_h*width/height
    cx,cy=int(Inches(physical_w)),int(Inches(physical_h))
    for node in p._p.xpath('.//wp:extent'):
        node.set('cx',str(cx));node.set('cy',str(cy))
    for node in p._p.xpath('.//pic:spPr/a:xfrm/a:ext'):
        node.set('cx',str(cx));node.set('cy',str(cy))
    for node in list(p._p.xpath('.//a:srcRect')):
        node.getparent().remove(node)
    # Old Drive exports contain floating drawings that can cover headings after
    # text reflow. Keep the figure artwork unchanged but place it in text flow.
    for anchor in list(p._p.xpath('.//wp:anchor')):
        inline=OxmlElement('wp:inline')
        for name in ['distT','distB','distL','distR']:
            inline.set(name,'0')
        for child in list(anchor):
            if child.tag in [qn('wp:extent'),qn('wp:effectExtent'),qn('wp:docPr'),qn('wp:cNvGraphicFramePr'),qn('a:graphic')]:
                inline.append(child)
        anchor.getparent().replace(anchor,inline)
    if drawing_only(p):
        p.paragraph_format.alignment=1
        p.paragraph_format.line_spacing=1
        p.paragraph_format.keep_with_next=True
        p.paragraph_format.first_line_indent=0
        p.paragraph_format.left_indent=0
        p.paragraph_format.right_indent=0
    if caption is not None:
        revise(caption,caption.text,ch,f'caption for {image.name}',True)
    CHANGES.append({'chapter':ch,'kind':'figure_replaced','source_image':str(image),'sha256':hashlib.sha256(image.read_bytes()).hexdigest(),'caption_highlighted':caption is not None})

def remove_formula_drawing(p):
    for drawing in list(p._p.xpath('.//w:drawing')):
        drawing.getparent().remove(drawing)

def math_run(value):
    run=OxmlElement('m:r');rp=OxmlElement('w:rPr');yellow(rp);run.append(rp)
    t=OxmlElement('m:t');t.text=value;run.append(t);return run

def fraction(numerator,denominator):
    f=OxmlElement('m:f');num=OxmlElement('m:num');den=OxmlElement('m:den')
    for item in numerator: num.append(item)
    for item in denominator: den.append(item)
    f.extend([num,den]);return f

def subscript(base,index):
    node=OxmlElement('m:sSub');a=OxmlElement('m:e');b=OxmlElement('m:sub')
    a.append(math_run(base));b.append(math_run(index));node.extend([a,b]);return node

def equation_after(anchor,weighted=False):
    p=add_after(anchor,'',3,'native statistical formula')
    p.paragraph_format.alignment=1
    p.paragraph_format.keep_with_next=False
    p.paragraph_format.line_spacing=1.2
    om=OxmlElement('m:oMathPara');m=OxmlElement('m:oMath');om.append(m)
    if weighted:
        acc=OxmlElement('m:acc');pr=OxmlElement('m:accPr');char=OxmlElement('m:chr');char.set(qn('m:val'),'\u0305');pr.append(char)
        e=OxmlElement('m:e');e.append(math_run('x'));acc.extend([pr,e]);m.append(acc);m.append(math_run(' = '))
        m.append(fraction([math_run('\u03a3('),subscript('f','i'),math_run(' '),subscript('x','i'),math_run(')')],[math_run('N')]))
    else:
        m.append(math_run('P = '));m.append(fraction([math_run('f')],[math_run('n')]));m.append(math_run(' \u00d7 100'))
    p._p.append(om)
    CHANGES.append({'chapter':3,'kind':'native_equation','formula':'weighted mean' if weighted else 'percentage'})

sources=[]
outputs=[]
for ch in [1,2,3]:
    source=HERE/'source'/f'Chapter-{ch}-Original.docx'
    source_hash=hashlib.sha256(source.read_bytes()).hexdigest()
    sources.append({'chapter':ch,'path':str(source),'sha256':source_hash})
    doc=Document(source)
    original=list(doc.paragraphs)
    for index,value in REVISIONS[str(ch)].items():
        revise(original[int(index)],value,ch,f'paragraph {index}')
    if ch==1:
        additions=[
            ('143','Manual Floor Plan. Refers to an explicitly marked drawing created by the assigned Designer after the Administrator endorses a project whose source plan is unavailable. It uses entered dimensions and the existing layout workspace without invoking AI detection.'),
            ('135','Captured Unit Price. Refers to the stored price basis used for an estimate item so that later catalog updates do not silently change that saved estimate.'),
            ('145','Private Conversation. Refers to a message thread visible to its permitted participants under the application access rules.'),
            ('145','Published Output. Refers to a selected saved layout or cost version made available by the Administrator to an associated Client; it is separate from a Designer draft.')]
        anchors={}
        for index,text in additions:
            anchor=anchors.get(index,original[int(index)])
            anchors[index]=add_after(anchor,text,ch,'definition after '+index,original[136])
            added=anchors[index]
            label,body=text.split('. ',1)
            properties=deepcopy(added.runs[0]._r.rPr)
            for run in list(added._p.findall(qn('w:r'))):
                added._p.remove(run)
            for value,bold in [(label+'. ',True),(body,False)]:
                run=added.add_run(value)
                run._r.insert(0,deepcopy(properties))
                run.bold=bold
    if ch==2:
        heading=add_after(original[-1],'Synthesis and Relevance to the Present Study',ch,'synthesis heading',original[65],True)
        heading.paragraph_format.page_break_before=True
        heading.paragraph_format.keep_with_next=True
        paragraphs=[
            'The reviewed studies support combining visual evidence, spatial data, deterministic estimation, and expert review. In VED, machine proposals require Designer review and correction where needed. The manual-drawing path supports unavailable plans without implying that AI reconstructed missing source information.',
            'One saved geometry model connects 2D/3D views, routes, and quantities. Source artwork, batch edits, and compatible brand/model choices extend this workflow. Authored 3D assets are representative previews rather than certified manufacturer replicas.',
            'Traceable costs require supported quantities and recorded prices. VED preserves captured prices, marks partial or unquoted components, and generates PDFs from saved data. Admin-managed assignments, selected Client publication, review comments, and private conversations control how this information is shared.',
            'These sources inform the design and planned evaluation. Their published accuracy, efficiency, significance tests, and usability ratings are not VED findings. Formal respondent evaluation and independent production-model acceptance remain pending; readable PDFs or implemented features do not establish either result.'
        ]
        anchor=heading
        for text in paragraphs: anchor=add_after(anchor,text,ch,'synthesis',original[85])
        # The source's odd-page section start creates a blank page after reflow.
        # Retain the section and its formatting but start it on the next page.
        for section in doc.sections:
            type_node=section._sectPr.find(qn('w:type'))
            if type_node is not None and type_node.get(qn('w:val')) in ['oddPage','evenPage']:
                type_node.set(qn('w:val'),'nextPage')
    if ch==3:
        # The Drive source stored a second body paragraph inside an inline
        # content control. Preserve its text as its own paragraph, rather than
        # letting it run directly into the newly revised paragraph.
        for control in list(original[14]._p.findall(qn('w:sdt'))):
            element=OxmlElement('w:p')
            element.append(deepcopy(original[14]._p.pPr))
            original[14]._p.addnext(element)
            original[14]._p.remove(control)
            element.append(control)
        original[92].paragraph_format.alignment=3
        original[92].paragraph_format.first_line_indent=Inches(0.5)
        original[137].paragraph_format.page_break_before=True
        original[137].paragraph_format.keep_with_next=True
        original[137].paragraph_format.space_before=Pt(0)
        original[137].paragraph_format.space_after=Pt(12)
        original[138].paragraph_format.page_break_before=False
        for p in [original[137],original[138]]:
            for br in list(p._p.xpath('.//w:br[@w:type="page"]')):
                br.getparent().remove(br)
        # Replace sprint images with the date-corrected six-page board.
        sprint_dir=REPO/'docs/planning/diagram-dates-corrected-20261104'
        for number,pindex,cindex in [(1,21,22),(2,31,32),(3,43,44),(5,70,71)]:
            replace_figure(doc,original[pindex],sprint_dir/f'Sprint-{number}.drawio.png',ch,original[cindex])
        image4=original[56]
        old_caption=image4.text
        revise(image4,'',ch,'separate Figure 6 image and caption')
        cap4=add_after(image4,old_caption,ch,'Figure 6 caption',original[71])
        replace_figure(doc,image4,sprint_dir/'Sprint-4.drawio.png',ch,cap4)
        image6=move_drawings_after(original[92])
        cap6=add_after(image6,'Figure 8. Sprint 6: Reporting, Go-Live and Evaluation',ch,'Figure 8 caption',original[71])
        replace_figure(doc,image6,sprint_dir/'Sprint-6.drawio.png',ch,cap6)
        # Corrected Gantt images remain two linked parts with the same date ranges.
        gantt_dir=REPO/'docs/gantt/diagram-dates-corrected-20261104'
        replace_figure(doc,original[139],gantt_dir/'Gantt-Part-1.drawio.png',ch,original[140])
        replace_figure(doc,original[142],gantt_dir/'Gantt-Part-2.drawio.png',ch,original[143])
        # Refresh the four existing ERD domains from the latest approved 18 pt set.
        for letter,pindex,cindex in [('a',167,168),('b',170,171),('c',173,174),('d',176,177)]:
            replace_figure(doc,original[pindex],REPO/f'docs/erd/readable-18pt-20261031/part-{letter}.drawio.png',ch,original[cindex])
        add_after(original[177],'Project intake, assignment instructions, publication references, and account-scoped conversations extend the project and administrative records. Conversation membership is checked independently of ordinary project visibility.',ch,'ERD extension description',original[108])
        add_after(original[28],'Client project requests, additional-file submission, authorized conversations, and published PDF downloads follow the current role restrictions. These functions do not grant Clients access to Designer drafts or administrative mutations.',ch,'Client use-case clarification',original[108])
        revise(original[165],'Use Case Diagram. Admin assigns Designer projects and publishes Client outputs. Requests, manual plans, messages, and PDFs extend this view.',ch,'use-case current access clarification')
        revise(original[152],'Activity Diagram 2: Layout, Routing, and Cost Estimation. The report stage is conceptual; current PDFs are generated in the browser from authorized saved data.',ch,'activity report-stage clarification')
        # Use the approved compact four-page DFD instead of the older six-page set.
        dfd_dir=REPO/'docs/dfd/paper-revision'
        captions=[
            'Data Flow Diagram 1: Accounts, Project Analysis, Layout Publication, Routing, and Costing Overview',
            'Data Flow Diagram 2: Managed Sign-in, Account Access, Session Recovery, and Workspace Archiving (Processes 1.1-1.4)',
            'Data Flow Diagram 3: Analysis and Review, Shared Layouts, and Client Publication (Processes 2.1-2.3 and 3.1-3.3)',
            'Data Flow Diagram 4: Routing and Measurement, Costing, and Exports (Processes 4.1-4.3 and 5.1-5.3)']
        for file,pindex,cindex,caption in zip(['01-level1','02-access','03-analysis-layout','04-routing-cost'],[184,187,191,196],[185,188,192,197],captions):
            revise(original[cindex],caption,ch,f'DFD caption {cindex}')
            replace_figure(doc,original[pindex],dfd_dir/(file+'.drawio.png'),ch,original[cindex])
        move_drawings_after(original[184])
        for index in range(198,206):
            p=original[index]
            if p._p.getparent() is not None:
                CHANGES.append({'chapter':ch,'location':f'paragraph {index}','kind':'superseded_DFD_continuation_removed','before':p.text,'after':'covered by merged routing/cost continuation'})
                p._p.getparent().remove(p._p)
        add_after(original[197],'PDF downloads use authorized saved or published BOM and estimate data and are generated in the browser. The data-flow view does not imply a separate server-side PDF-history endpoint. Manual drawing, product selection, and conversation extensions use the existing project-access boundaries.',ch,'DFD extension description',original[108])
        move_drawings_after(original[178])
        # Correct the respondent arithmetic without changing the proposed sample.
        cell=doc.tables[0].cell(2,2)
        revise(cell.paragraphs[0],'13.04%',ch,'Table 4 VED personnel percentage')
        revise(original[105],'Table 4. Proposed Respondent Distribution',ch,'Table 4 caption')
        revise(original[125],'Table 5. Five-Point Rating Scale',ch,'Table 5 caption')
        # Replace tiny anchored formula bitmaps with readable native equations.
        remove_formula_drawing(original[112]);remove_formula_drawing(original[117])
        equation_after(original[113],False);equation_after(original[118],True)
        # Keep appendix headings and updated pictures attached to their captions.
        for p in doc.paragraphs:
            if p.text.strip().startswith('Appendix '):
                p.paragraph_format.keep_with_next=True
    # Preserve the template while preventing isolated section/table headings.
    headings={1:[77,82,91,102,111,117,127],2:[0,2,3,6,10,14,18,22,23,27,31,35,39,43,44,48,52,56,61,65,66,70,74,78,82],3:[0,2,6,12,27,35,62,78,93,100,107,110,137]}
    for index in headings[ch]:
        if original[index]._p.getparent() is not None:
            original[index].paragraph_format.keep_with_next=True
    for p in doc.paragraphs:
        if p.text.strip().startswith('Table ') and len(p.text)<100:
            p.paragraph_format.keep_with_next=True
            following=p._p.getnext()
            while following is not None and following.tag==qn('w:p') and not ''.join(following.itertext()).strip() and not following.xpath('.//w:drawing'):
                Paragraph(following,p._parent).paragraph_format.keep_with_next=True
                following=following.getnext()
    output=OUT/f'VED-Chapter-{ch}-Revised-Highlighted-2026-11-04.docx'
    doc.save(output)
    assert hashlib.sha256(source.read_bytes()).hexdigest()==source_hash
    check=Document(output)
    assert len(check.tables)==len(doc.tables)
    with ZipFile(output) as z:
        assert z.testzip() is None
        xml=etree.fromstring(z.read('word/document.xml'))
        highlights=xml.xpath('count(//w:highlight[@w:val="yellow"])',namespaces={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'})
        assert highlights>0
    outputs.append({'chapter':ch,'path':str(output.resolve()),'highlighted_runs':int(highlights),'paragraphs':len(check.paragraphs),'tables':len(check.tables),'source_unchanged':True})

(HERE/'content-changes.json').write_text(json.dumps(CHANGES,indent=2),encoding='utf-8')
(HERE/'source-manifest.json').write_text(json.dumps(sources,indent=2),encoding='utf-8')
(HERE/'verification.json').write_text(json.dumps({'outputs':outputs,'drive_writes':0,'source_archives_unchanged':True,'render_review':'PENDING'},indent=2),encoding='utf-8')
print(json.dumps(outputs,indent=2))
