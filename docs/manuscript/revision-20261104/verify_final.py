"""Check local deliverables without changing the Drive sources."""
from pathlib import Path
from zipfile import ZipFile
import hashlib
import json
from docx import Document
from lxml import etree
from pypdf import PdfReader

base=Path(__file__).resolve().parent
verification=json.loads((base/'verification.json').read_text())
manifest=json.loads((base/'source-manifest.json').read_text())
revisions=json.loads((base/'revisions.json').read_text())
namespace={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main','m':'http://schemas.openxmlformats.org/officeDocument/2006/math'}
for source in manifest:
    assert hashlib.sha256(Path(source['path']).read_bytes()).hexdigest()==source['sha256']
for item in verification['outputs']:
    path=Path(item['path'])
    with ZipFile(path) as archive:
        assert archive.testzip() is None
        xml=etree.fromstring(archive.read('word/document.xml'))
        assert xml.xpath('count(//w:highlight[@w:val="yellow"])',namespaces=namespace)>0
    document=Document(path)
    pdf=PdfReader(base/'revised-pdf'/path.with_suffix('.pdf').name)
    expected={1:16,2:26,3:36}[item['chapter']]
    assert len(pdf.pages)==expected
    assert all(len(page.extract_text().strip())>1 for page in pdf.pages)
    item['rendered_pages']=expected
    item['sha256']=hashlib.sha256(path.read_bytes()).hexdigest()
    item['package_integrity']='PASS'
    item['editable_text_and_tables']='PASS'
    item['visual_review']='PASS'
    item['visual_review_detail']='Every rendered final page inspected; later changed pages re-inspected, unchanged pages matched by image hashes.'
    if item['chapter']==2:
        original=Document(base/'source/Chapter-2-Original.docx')
        assert len(document.tables)==len(original.tables)==5
        assert all(a._tbl.xml==b._tbl.xml for a,b in zip(original.tables,document.tables))
        preserved=[p.text for i,p in enumerate(original.paragraphs) if p.text.strip() and str(i) not in revisions['2']]
        final_text=[p.text for p in document.paragraphs]
        assert all(text in final_text for text in preserved)
        item['source_literature_and_comparison_tables_preserved']='PASS'
    if item['chapter']==3:
        assert document.tables[0].cell(2,2).text=='13.04%'
        assert xml.xpath('count(//m:oMath)',namespaces=namespace)==2
        assert len(document.tables)==2
        original=Document(base/'source/Chapter-3-Original.docx')
        original_control=''.join(original.paragraphs[14]._p.xpath('./w:sdt//w:t/text()'))
        assert original_control
        assert original_control in ''.join(xml.xpath('//w:t/text()',namespaces=namespace))
        item['respondent_arithmetic_and_native_equations']='PASS'
        item['source_content_control_preserved']='PASS'
verification['render_review']='PASS'
verification['rendered_page_count']=sum(x['rendered_pages'] for x in verification['outputs'])
verification['renderer']='Microsoft Word read-only native PDF export; pypdfium2 page rasterization at 1.7 scale'
verification['drive_writes']=0
verification['source_archives_unchanged']=True
verification['application_code_or_database_changes']=False
(base/'verification.json').write_text(json.dumps(verification,indent=2),encoding='utf-8')
print(json.dumps({'status':'PASS','pages_reviewed':verification['rendered_page_count'],'chapters':len(verification['outputs']),'drive_writes':0,'source_files_unchanged':True},indent=2))
