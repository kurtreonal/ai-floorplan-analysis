"""Keep the supplied Gantt pages intact; append an editable feature continuation."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from urllib.parse import quote, unquote
from PIL import Image, ImageDraw, ImageFont, ImageChops, PngImagePlugin
import base64
import copy
import hashlib
import io
import json
import math
import xml.etree.ElementTree as E
import zlib

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
OUT = HERE / 'original-design-update-20261104'
OUT.mkdir(exist_ok=True)
DOWNLOADS = Path('C:/Users/kupal/Downloads')
SOURCE_ZIP = DOWNLOADS / 'drive-download-20261103T172750Z-1-001.zip'
NAME = 'VED-Gantt-Original-Design-Updated-2026-11-04'
PALETTE = {'No activity': '#FFFFFF', 'Completed': '#93DA9A',
           'Planning': '#FFAD80', 'Phase schedule': '#1F3864'}

# These existing editable exports have precisely the same pixels as the supplied
# ZIP images. Extract only their Gantt pages, not unrelated embedded diagrams.
archive = ZipFile(SOURCE_ZIP)
source_images = {
    name: Image.open(io.BytesIO(archive.read(name))).convert('RGB')
    for name in archive.namelist() if name.lower().endswith('.png')
}
originals = []
for page_number, (editable, source_name) in enumerate([
    ('Gantt Chart-1.drawio.png', 'GANTT CHART 2.png'),
    ('Gantt Chart-2.drawio.png', 'GANTT CHART 1.png'),
], 1):
    image = Image.open(DOWNLOADS / editable)
    assert image.size == source_images[source_name].size
    assert ImageChops.difference(image.convert('RGB'), source_images[source_name]).getbbox() is None
    package = E.fromstring(unquote(image.info['mxfile']))
    diagram = next(d for d in package.findall('diagram') if d.get('name') == str(page_number))
    if diagram.find('mxGraphModel') is None:
        model = E.fromstring(unquote(zlib.decompress(base64.b64decode(diagram.text), -15).decode()))
        diagram = E.Element('diagram', diagram.attrib)
        diagram.append(model)
    diagram = copy.deepcopy(diagram)
    originals.append({'diagram': diagram, 'image': source_images[source_name],
                      'xml': E.tostring(diagram), 'source': source_name})

# New rows only. The first two pages retain all names, places, statuses, bars,
# fonts, shapes and coordinates exactly. Month-level shading follows the source.
FEATURES = [
    ('Managed Client, Admin and Designer Workflow', 10,
     'Admin accounts, assignments and published Client views',
     ['docs/PUBLICATION_20261030.md', 'backend/app/services/client_workflow_service.py']),
    ('3D Studio and Device Focus Controls', 10,
     'Design / Showcase views and device focus',
     ['docs/PUBLICATION_20261030.md', 'frontend/src/features/viewer-3d/StudioDeviceAsset.jsx']),
    ('Project Archiving and Workspace Data Controls', 10,
     'Archive active projects while retaining saved history',
     ['docs/PUBLICATION_20261030.md', 'backend/app/services/client_workflow_service.py']),
    ('Client Project Requests and Additional File Submission', 11,
     'Project-request and file-submission dialogs',
     ['docs/INBOX_UX_UPDATE.md', 'frontend/src/features/projects/ClientPortal.jsx']),
    ('Manual Floor Plan Creation / Create from Scratch', 11,
     'Assigned Designer draws when a plan is unavailable',
     ['docs/CREATE_FROM_SCRATCH.md', 'backend/app/services/manual_floor_plan_service.py']),
    ('Admin Dashboard, Shared Defaults and Review Comments', 11,
     'Project overview, settings and saved review feedback',
     ['docs/ADMIN_DASHBOARD.md', 'docs/ADMIN_UX_REFINEMENTS.md',
      'frontend/src/features/admin/AdminDashboard.jsx', 'backend/app/services/project_comments.py']),
    ('Source Legend Artwork and Floor Controls', 11,
     'Original symbol artwork and compact floor controls',
     ['docs/LEGEND_ARTWORK_AND_FLOOR_UI.md', 'backend/app/services/legend_glyph_service.py']),
    ('Device Brands, Batch Editing and Component Quote Display', 11,
     'Brand / model choices; partial component prices',
     ['docs/DEVICE_BRAND_REFINEMENTS.md', 'docs/WORKSPACE_SELECTION_AND_BRAND_VISUALS.md',
      'frontend/src/features/detection-review/BatchSelectionEditor.jsx',
      'frontend/src/features/detection-review/DeviceBrandEditor.jsx']),
    ('Inbox / Sent and Private Message Conversations', 11,
     'Message history, replies and participant-only access',
     ['docs/INBOX_UX_UPDATE.md', 'backend/app/services/contact_service.py']),
    ('BOM and Cost Estimate PDF Exports', 11,
     'PDF downloads using saved project and estimate data',
     ['docs/CONTACT_AND_PDF_EXPORTS.md', 'frontend/src/features/estimation/PDFExportButton.jsx',
      'frontend/src/features/projects/ApprovedClientBOM.jsx']),
]
TASKS = [{'name': name, 'month': month, 'detail': detail, 'status': 'Completed', 'sources': sources}
         for name, month, detail, sources in FEATURES]
REVIEW = [{'name': 'Full Regression and User Acceptance of New Features', 'month': 11,
           'detail': 'Remaining end-to-end checks and acceptance review', 'status': 'Planning',
           'sources': ['docs/ADMIN_UX_REFINEMENTS.md', 'docs/INBOX_UX_UPDATE.md',
                       'docs/DEVICE_BRAND_REFINEMENTS.md']}]
for task in TASKS + REVIEW:
    assert task['status'] in {'Completed', 'Planning'}
    assert all((REPO / path).is_file() for path in task['sources'])

FONTS = {}
def font(size, bold=False):
    key = (size, bold)
    if key not in FONTS:
        FONTS[key] = ImageFont.truetype('C:/Windows/Fonts/' + ('arialbd.ttf' if bold else 'arial.ttf'), size)
    return FONTS[key]

def wrap(value, width, size, bold=False):
    result = []
    for paragraph in value.split('\n'):
        line = ''
        for word in paragraph.split():
            candidate = (line + ' ' + word).strip()
            if line and font(size, bold).getlength(candidate) > width:
                result.append(line)
                line = word
            else:
                line = candidate
        result.append(line)
    assert all(font(size, bold).getlength(line) <= width for line in result)
    return result

def row_height(task):
    return max(65, len(wrap(task['name'], 295, 13, True)) * 17 + 14,
               len(wrap(task['detail'], 243, 11)) * 15 + 35)

W, LEFT, TIMELINE, RIGHT = 1470, 315, 816, 259
MARGIN = 40
HEADER_Y = 154
TABLE_H = 66 + 2 * 42 + sum(row_height(t) for t in TASKS + REVIEW)
H = HEADER_Y + TABLE_H + 168
new_diagram = E.Element('diagram', {'id': 'gantt-feature-continuation', 'name': '3 - Added Features'})
model = E.SubElement(new_diagram, 'mxGraphModel', {
    'dx': str(W), 'dy': str(H), 'grid': '1', 'gridSize': '10', 'guides': '1',
    'connect': '1', 'arrows': '1', 'page': '1', 'pageScale': '1',
    'pageWidth': str(W), 'pageHeight': str(H), 'background': '#FFFFFF'})
root = E.SubElement(model, 'root')
E.SubElement(root, 'mxCell', {'id': '0'})
E.SubElement(root, 'mxCell', {'id': '1', 'parent': '0'})
image = Image.new('RGB', (W, H), 'white')
draw = ImageDraw.Draw(image)
SEQ = 0

def rectangle(x, y, w, h, fill='white', stroke='#555555', **metadata):
    global SEQ
    SEQ += 1
    cell = E.SubElement(root, 'mxCell', {'id': f'add-box-{SEQ}', 'value': '', 'vertex': '1', 'parent': '1',
        'style': f'rounded=0;html=0;fillColor={fill};strokeColor={stroke};strokeWidth=0.8;', **metadata})
    E.SubElement(cell, 'mxGeometry', {'x': str(x), 'y': str(y), 'width': str(w), 'height': str(h), 'as': 'geometry'})
    draw.rectangle((x, y, x + w, y + h), fill=fill, outline=stroke)

def text(value, x, y, w, h, size=13, bold=False, align='center', **metadata):
    global SEQ
    SEQ += 1
    lines = wrap(value, w - 10, size, bold)
    leading = size + 4
    assert len(lines) * leading <= h, (value, h, lines)
    assert 0 <= x <= W - w and 0 <= y <= H - h
    cell = E.SubElement(root, 'mxCell', {'id': f'add-text-{SEQ}', 'value': '\n'.join(lines), 'vertex': '1', 'parent': '1',
        'style': f'text;html=0;whiteSpace=wrap;fillColor=none;strokeColor=none;fontFamily=Arial;fontSize={size};fontStyle={int(bold)};fontColor=#000000;align={align};verticalAlign=middle;spacing=5;', **metadata})
    E.SubElement(cell, 'mxGeometry', {'x': str(x), 'y': str(y), 'width': str(w), 'height': str(h), 'as': 'geometry'})
    ty = y + (h - len(lines) * leading) / 2
    for line in lines:
        length = font(size, bold).getlength(line)
        tx = x + 5 if align == 'left' else x + (w - length) / 2
        draw.text((tx, ty), line, font=font(size, bold), fill='black')
        ty += leading

text('Appendix Table. Gantt Chart', MARGIN, 20, W - 80, 35, 22, True, 'left')
rectangle((W - 620) / 2, 96, 620, 40, stroke='#888888')
text('Gantt Chart - 2026 (October - November)', (W - 620) / 2, 96, 620, 40, 20, True)
y = HEADER_Y
x0 = MARGIN + LEFT
last = x0 + TIMELINE
cw = TIMELINE / 8
rectangle(MARGIN, y, LEFT, 66)
text('RESEARCH ACTIVITIES', MARGIN, y, LEFT, 66, 13, True)
rectangle(last, y, RIGHT, 66)
text('STATUS / DESCRIPTION', last, y, RIGHT, 66, 13, True)
for j, label in enumerate(['OCTOBER', 'NOVEMBER']):
    x = x0 + 4 * j * cw
    rectangle(x, y, 4 * cw, 36)
    text(label, x, y, 4 * cw, 36, 14, True)
    for week in range(4):
        rectangle(x + week * cw, y + 36, cw, 30)
        text(f'W{week + 1}', x + week * cw, y + 36, cw, 30, 12)
y += 66
for label, tasks in [('PHASE 2 \u00b7 System Development', TASKS),
                     ('PHASE 3 \u00b7 Testing and Delivery', REVIEW)]:
    rectangle(MARGIN, y, LEFT, 42, '#F2F2F2')
    text(label, MARGIN + 5, y, LEFT - 10, 42, 12, True, 'left')
    rectangle(last, y, RIGHT, 42, '#F2F2F2')
    text('PHASE SCHEDULE', last, y, RIGHT, 42, 12, True)
    for j, month in enumerate([10, 11]):
        for week in range(4):
            rectangle(x0 + (4 * j + week) * cw, y, cw, 42,
                      PALETTE['Phase schedule'] if any(t['month'] == month for t in tasks) else '#F2F2F2')
    y += 42
    for task in tasks:
        rh = row_height(task)
        rectangle(MARGIN, y, LEFT, rh)
        text(task['name'], MARGIN + 5, y, LEFT - 10, rh, 13, True, 'left', addedFeature='1')
        rectangle(last, y, RIGHT, rh)
        text(task['status'].upper(), last, y + 4, RIGHT, 17, 11, True)
        text(task['detail'], last + 3, y + 24, RIGHT - 6, rh - 28, 11)
        for j, month in enumerate([10, 11]):
            for week in range(4):
                rectangle(x0 + (4 * j + week) * cw, y, cw, rh,
                          PALETTE[task['status']] if month == task['month'] else PALETTE['No activity'],
                          addedMonth=str(month), addedWeek=str(week + 1), addedFeature=task['name'])
        y += rh
assert y == HEADER_Y + TABLE_H
for j, (label, color) in enumerate(PALETTE.items()):
    x = MARGIN + LEFT + 20 + j * 250
    rectangle(x, y + 13, 23, 12, color, '#777777')
    text(label, x + 30, y + 9, 180, 21, 12, False, 'left', legend='1')
text('Gantt Chart of VED Electrical Services', MARGIN, y + 53, W - 80, 35, 21)
text('AI-Driven Floor Plan Analysis and 3D Visualization System for Automated Layout and Cost Estimation',
     MARGIN, y + 89, W - 80, 28, 16)
text('Month-level schedule: each active month is shown across W1-W4. Specific weekly dates were not supplied.',
     MARGIN, y + 128, W - 80, 25, 13)

native = E.Element('mxfile', {'host': 'app.diagrams.net', 'type': 'device', 'pages': '3'})
for old in originals:
    native.append(copy.deepcopy(old['diagram']))
native.append(new_diagram)
output = OUT / (NAME + '.drawio')
E.ElementTree(native).write(output, encoding='utf-8', xml_declaration=True)
parsed = E.parse(output).getroot()
assert len(parsed.findall('diagram')) == 3
for original, saved in zip(originals, parsed.findall('diagram')[:2]):
    # Full original diagram subtree equality includes cell values, coordinates,
    # colours, fonts, titles, original status words, addresses and week shading.
    assert E.tostring(saved) == original['xml']
for diagram in parsed.findall('diagram'):
    cells = diagram.findall('.//mxCell')
    ids = [c.get('id') for c in cells]
    assert len(ids) == len(set(ids))
    assert all(c.get('parent', '0') in ids for c in cells)
    assert not any('shape=image' in c.get('style', '') for c in cells)
    for c in cells:
        value = c.get('value', '').lower()
        assert not any(word in value for word in ['github', 'checkpoint', 'uncommitted', 'git ', 'phase window', 'recorded', 'open gate', 'head:'])
assert {c.get('value') for c in new_diagram.findall('.//mxCell') if c.get('legend')} == set(PALETTE)

pages = originals + [{'diagram': new_diagram, 'image': image}]
for number, page in enumerate(pages, 1):
    single = E.Element('mxfile', {'host': 'app.diagrams.net', 'type': 'device'})
    single.append(copy.deepcopy(page['diagram']))
    metadata = PngImagePlugin.PngInfo()
    metadata.add_text('mxfile', quote(E.tostring(single, encoding='unicode'), safe="~()*!.'"))
    page['image'].save(OUT / f'Gantt-Chart-{number}.drawio.png', pnginfo=metadata)
    page['image'].save(OUT / f'Gantt-Chart-{number}.png')
    recovered = E.fromstring(unquote(Image.open(OUT / f'Gantt-Chart-{number}.drawio.png').info['mxfile']))
    assert E.tostring(recovered.find('diagram')) == E.tostring(page['diagram'])
for number, old in enumerate(originals, 1):
    saved = Image.open(OUT / f'Gantt-Chart-{number}.png').convert('RGB')
    assert ImageChops.difference(saved, old['image']).getbbox() is None

features = {'added_development_features': TASKS, 'added_verification_activity': REVIEW,
            'dates': 'October and November at month level; implementation exists by 04 November 2026.',
            'status_scope': 'Completed identifies the added implementation, not completed final acceptance. The latter is Planning.',
            'locations': 'No new work locations were inferred. All original places remain unchanged.'}
(OUT / 'feature-sources.json').write_text(json.dumps(features, indent=2), encoding='utf-8')
verification = {'original_page_1_native_cells_and_design': 'PASS',
                'original_page_2_native_cells_and_design': 'PASS',
                'original_page_1_preview_pixel_match': 'PASS',
                'original_page_2_preview_pixel_match': 'PASS',
                'legend_only_original_four_categories': 'PASS',
                'native_editable_pages': 3,
                'added_feature_rows': len(TASKS),
                'added_planning_rows': len(REVIEW),
                'native_xml_and_png_roundtrip': 'PASS',
                'new_text_measured_fit': 'PASS',
                'original_zip_sha256': hashlib.sha256(SOURCE_ZIP.read_bytes()).hexdigest(),
                'visual_review': 'PENDING', 'application_tests': 'NOT RUN - chart-only task'}
(OUT / 'verification.json').write_text(json.dumps(verification, indent=2), encoding='utf-8')
(OUT / 'README.md').write_text('''# VED Gantt chart — original design with added features

Open the .drawio file in diagrams.net. All tables and labels are editable.

Pages 1 and 2 are the original supplied charts: their editable diagram cells are
unchanged, and their previews match the supplied images pixel for pixel. Original
task names, dates, statuses, places, fonts, colours and shading are retained.

Page 3 continues the same table template with the added October/November features
and one Planning activity for remaining regression and user acceptance. Completed
refers to implementation of the new feature, not full release acceptance. Dates
remain month-level, like the original. The four original legend entries are
No activity, Completed, Planning, and Phase schedule.

Each .drawio.png is also editable. feature-sources.json records the local project
documents and implementation files supporting the additions. Original archives,
images and application code were not modified.
''', encoding='utf-8')
with ZipFile(OUT / (NAME + '.zip'), 'w', ZIP_DEFLATED) as package:
    for path in sorted(OUT.iterdir()):
        if path.is_file() and path.suffix != '.zip':
            package.write(path, path.name)
print(json.dumps({'file': str(output), 'verification': verification}, indent=2))
