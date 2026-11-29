"""Enlarge the combined Gantt and move its empty July activity column to Part 1."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from urllib.parse import quote, unquote
from PIL import Image, ImageDraw, ImageFont, PngImagePlugin
import copy
import hashlib
import json
import math
import xml.etree.ElementTree as E
import argparse

HERE = Path(__file__).resolve().parent
SOURCE = HERE / 'combined-update-20261104' / 'VED-Gantt-Combined-Updated-2026-11-04.drawio'
parser = argparse.ArgumentParser()
parser.add_argument('--correct-diagram-dates', action='store_true')
parser.add_argument('--output-directory', type=Path)
parser.add_argument('--name')
args = parser.parse_args()
OUT = args.output_directory or HERE / 'larger-text-rebalanced-20261104'
OUT.mkdir(exist_ok=True)
NAME = args.name or 'VED-Gantt-Larger-Text-Jan-Jul-Aug-Nov-2026-11-04'
COLORS = {'No activity': '#FFFFFF', 'Completed': '#93DA9A',
          'Planning': '#FFAD80', 'Phase schedule': '#1F3864'}
MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY',
          'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER']

def style(c):
    return dict(item.split('=', 1) for item in c.get('style', '').split(';') if '=' in item)

def n(c, field):
    return float(c.find('mxGeometry').get(field, 0))

def words(s):
    return ' '.join(s.split())

def extract(diagram, months):
    cells = diagram.findall('.//mxCell')
    table = next(c for c in cells if c.get('style') == 'group;' and c.get('parent') == '1')
    right = next(n(c, 'x') for c in cells if c.get('parent') == table.get('id') and c.get('value') == 'STATUS / DESCRIPTION')
    cw = (right - 315) / (4 * len(months))
    groups = sorted([c for c in cells if c.get('style') == 'group;' and c.get('parent') == table.get('id')], key=lambda c: n(c, 'y'))
    rows = []
    for group in groups:
        children = [c for c in cells if c.get('parent') == group.get('id')]
        texts = sorted([c for c in children if c.get('value')], key=lambda c: n(c, 'x'))
        assert len(texts) in (2, 3)
        row = {'id': group.get('id'), 'name': words(texts[0].get('value')),
               'status': words(texts[1].get('value')), 'phase': len(texts) == 2,
               'detail': words(texts[2].get('value')) if len(texts) == 3 else '', 'calendar': {}}
        for c in children:
            if not c.get('value') and 315 <= n(c, 'x') < right and abs(n(c, 'width') - cw) < .01:
                index = round((n(c, 'x') - 315) / cw)
                month, week = months[index // 4], index % 4 + 1
                assert (month, week) not in row['calendar']
                row['calendar'][month, week] = style(c)['fillColor']
        assert len(row['calendar']) == len(months) * 4
        rows.append(row)
    return rows

source = E.parse(SOURCE).getroot()
original_rows = [extract(source.findall('diagram')[0], list(range(1, 7))),
                 extract(source.findall('diagram')[1], list(range(7, 12)))]
rows = copy.deepcopy(original_rows)
assert sum(not r['phase'] for part in rows for r in part) == 46

# July has no activity shading. Its documentation phase bar is meaningful and
# must move with the month, instead of being discarded when July leaves Part 2.
assert all(r['calendar'][7, w] == COLORS['No activity']
           for r in rows[1] if not r['phase'] for w in range(1, 5))
old_documentation = next(r for r in original_rows[1] if r['phase'] and r['name'].startswith('DOCUMENTATION'))
for r in rows[0]:
    for w in range(1, 5):
        r['calendar'][7, w] = old_documentation['calendar'][7, w] if r['phase'] and r['name'].startswith('DOCUMENTATION') else (
            '#F2F2F2' if r['phase'] else COLORS['No activity'])
for r in rows[1]:
    r['calendar'] = {key: fill for key, fill in r['calendar'].items() if key[0] != 7}

DIAGRAM_NAMES = {'System Architecture and Documentation', 'Gantt Chart', 'Sequence Diagram',
                 'Activity Diagram', 'Fishbone Diagram', 'Use Case Diagram',
                 'Entity Relationship Diagram', 'Context Diagram', 'Data Flow Diagram'}
DATE_CHANGES = []
REMOVED_PHASE_IDS = set()
if args.correct_diagram_dates:
    moved = [r for r in rows[0] if r['name'] in DIAGRAM_NAMES]
    assert len(moved) == 9 and all(not r['phase'] for r in moved)
    for r in moved:
        DATE_CHANGES.append({'id': r['id'], 'activity': r['name'],
                             'old_active_cells': [{'month': m, 'week': w} for (m, w), fill in r['calendar'].items()
                                                  if fill == COLORS['Completed']],
                             'new_active_cells': [{'month': 9, 'week': 1}],
                             'basis': 'User-authorized September Week 1 fallback; initial creation date not established'})
        r['calendar'] = {(m, w): COLORS['Completed'] if (m, w) == (9, 1) else COLORS['No activity']
                         for m in range(8, 12) for w in range(1, 5)}
    rows[0] = [r for r in rows[0] if r['name'] not in DIAGRAM_NAMES]
    empty_phase = next(r for r in rows[0] if r['phase'] and r['name'].startswith('DOCUMENTATION'))
    REMOVED_PHASE_IDS.add(empty_phase['id'])
    rows[0].remove(empty_phase)
    doc_index = next(i for i, r in enumerate(rows[1]) if r['phase'] and r['name'].startswith('DOCUMENTATION'))
    rows[1][doc_index+1:doc_index+1] = moved
    doc_phase = rows[1][doc_index]
    for point in doc_phase['calendar']:
        doc_phase['calendar'][point] = COLORS['Phase schedule'] if any(
            r['calendar'][point] != COLORS['No activity'] for r in rows[1][doc_index+1:]) else '#F2F2F2'
    assert sum(not r['phase'] for part in rows for r in part) == 46

PANELS = [
    {'number': 1, 'months': list(range(1, 8)), 'rows': rows[0], 'title': 'Gantt Chart - 2026 (January - July)'},
    {'number': 2, 'months': list(range(8, 12)), 'rows': rows[1], 'title': 'Gantt Chart - 2026 (August - November)'},
]
W, MARGIN, LEFT, RIGHT, TIMELINE = 2076, 40, 430, 390, 1176
assert LEFT + RIGHT + TIMELINE + 2 * MARGIN == W
FONTS = {}

def font(size, bold=False, scale=1):
    key = (size, bold, scale)
    if key not in FONTS:
        FONTS[key] = ImageFont.truetype('C:/Windows/Fonts/' + ('arialbd.ttf' if bold else 'arial.ttf'), round(size * scale))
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
    assert all(font(size, bold).getlength(line) <= width for line in result), (value, width, size)
    return result

def row_height(r):
    if r['phase']:
        return max(64, len(wrap(r['name'], LEFT - 30, 20, True)) * 24 + 16)
    return max(88, len(wrap(r['name'], LEFT - 30, 22, True)) * 26 + 20,
               len(wrap(r['detail'], RIGHT - 26, 18)) * 22 + 42)

native = E.Element('mxfile', {'host': 'app.diagrams.net', 'type': 'device', 'pages': '2'})
SEQ = 0
RENDERED = []
TEXT_CHECKS = []
CALENDAR_CHECKS = []
NEW_ROWS = []
SCALE = 2

def group(cid, x, y, w, h, parent='1', px=0, py=0):
    c = E.SubElement(root, 'mxCell', {'id': cid, 'value': '', 'vertex': '1', 'parent': parent, 'style': 'group;'})
    E.SubElement(c, 'mxGeometry', {'x': str(x - px), 'y': str(y - py), 'width': str(w), 'height': str(h), 'as': 'geometry'})
    return cid

def rectangle(x, y, w, h, fill='white', stroke='#555555', parent='1', px=0, py=0, **metadata):
    global SEQ
    SEQ += 1
    c = E.SubElement(root, 'mxCell', {'id': f'box-{SEQ}', 'value': '', 'vertex': '1', 'parent': parent,
        'style': f'rounded=0;html=0;fillColor={fill};strokeColor={stroke};strokeWidth=0.8;', **metadata})
    E.SubElement(c, 'mxGeometry', {'x': str(x - px), 'y': str(y - py), 'width': str(w), 'height': str(h), 'as': 'geometry'})
    pen.rectangle((round(x*SCALE), round(y*SCALE), round((x+w)*SCALE), round((y+h)*SCALE)), fill=fill, outline=stroke, width=2)

def text(value, x, y, w, h, size=22, bold=False, align='center', parent='1', px=0, py=0, **metadata):
    global SEQ
    SEQ += 1
    lines = wrap(value, w - 12, size, bold)
    leading = size + 4
    assert len(lines) * leading <= h, ('Text overflow', value, lines, h)
    assert 0 <= x <= W - w and 0 <= y <= H - h
    c = E.SubElement(root, 'mxCell', {'id': f'text-{SEQ}', 'value': '\n'.join(lines), 'vertex': '1', 'parent': parent,
        'style': f'text;html=0;whiteSpace=wrap;fillColor=none;strokeColor=none;fontFamily=Arial;fontSize={size};fontStyle={int(bold)};fontColor=#000000;align={align};verticalAlign=middle;spacing=0;spacingLeft=6;spacingRight=6;', **metadata})
    E.SubElement(c, 'mxGeometry', {'x': str(x - px), 'y': str(y - py), 'width': str(w), 'height': str(h), 'as': 'geometry'})
    ty = y + (h - len(lines) * leading) / 2
    for line in lines:
        tw = font(size, bold).getlength(line)
        tx = x + 6 if align == 'left' else x + (w - tw) / 2
        pen.text((round(tx*SCALE), round(ty*SCALE)), line, font=font(size, bold, SCALE), fill='black')
        ty += leading
    TEXT_CHECKS.append({'size': size, 'text': value})
    return c

for panel in PANELS:
    # Retain the reference's title/heading arrangement: the next part's range
    # title sits below Part 1; Part 2 begins directly with its calendar header.
    table_y = 178 if panel['number'] == 1 else 40
    table_h = 88 + sum(row_height(r) for r in panel['rows'])
    H = table_y + table_h + (176 if panel['number'] == 1 else 214)
    diagram = E.SubElement(native, 'diagram', {'id': f'gantt-larger-part-{panel["number"]}',
        'name': 'Part 1 - January to July' if panel['number'] == 1 else 'Part 2 - August to November'})
    model = E.SubElement(diagram, 'mxGraphModel', {'dx': str(W), 'dy': str(H), 'grid': '1', 'gridSize': '10',
        'guides': '1', 'connect': '1', 'arrows': '1', 'page': '1', 'pageScale': '1',
        'pageWidth': str(W), 'pageHeight': str(H), 'background': '#FFFFFF'})
    root = E.SubElement(model, 'root')
    E.SubElement(root, 'mxCell', {'id': '0'})
    E.SubElement(root, 'mxCell', {'id': '1', 'parent': '0'})
    image = Image.new('RGB', (W*SCALE, H*SCALE), 'white')
    pen = ImageDraw.Draw(image)
    if panel['number'] == 1:
        text('Appendix Table. Gantt Chart', MARGIN, 20, W-80, 46, 32, True, 'left')
        rectangle((W-900)/2, 100, 900, 56, stroke='#888888')
        text(panel['title'], (W-900)/2, 100, 900, 56, 28, True)
    table_id = group(f'part-{panel["number"]}-table', MARGIN, table_y, W-80, table_h)
    x0, right = MARGIN+LEFT, MARGIN+LEFT+TIMELINE
    y = table_y
    cw = TIMELINE / (len(panel['months']) * 4)
    rectangle(MARGIN, y, LEFT, 88, parent=table_id, px=MARGIN, py=table_y)
    text('RESEARCH ACTIVITIES', MARGIN, y, LEFT, 88, 20, True, parent=table_id, px=MARGIN, py=table_y)
    rectangle(right, y, RIGHT, 88, parent=table_id, px=MARGIN, py=table_y)
    text('STATUS / DESCRIPTION', right, y, RIGHT, 88, 20, True, parent=table_id, px=MARGIN, py=table_y)
    for j, month in enumerate(panel['months']):
        x = x0 + j*4*cw
        rectangle(x, y, 4*cw, 48, parent=table_id, px=MARGIN, py=table_y)
        text(MONTHS[month-1], x, y, 4*cw, 48, 22, True, parent=table_id, px=MARGIN, py=table_y, monthHeader=str(month))
        for week in range(4):
            rectangle(x+week*cw, y+48, cw, 40, parent=table_id, px=MARGIN, py=table_y)
            text(f'W{week+1}', x+week*cw, y+48, cw, 40, 18, parent=table_id, px=MARGIN, py=table_y)
    y += 88
    for r in panel['rows']:
        rh = row_height(r)
        row_id = group(f'part-{panel["number"]}-row-{len(NEW_ROWS)}', MARGIN, y, W-80, rh, table_id, MARGIN, table_y)
        fill = '#F2F2F2' if r['phase'] else 'white'
        rectangle(MARGIN, y, LEFT, rh, fill, parent=row_id, px=MARGIN, py=y)
        text(r['name'], MARGIN+6, y, LEFT-12, rh, 20 if r['phase'] else 22, True, 'left',
             row_id, MARGIN, y, preservedRow=r['id'], rowField='name')
        rectangle(right, y, RIGHT, rh, fill, parent=row_id, px=MARGIN, py=y)
        if r['phase']:
            text(r['status'], right, y, RIGHT, rh, 18, True, parent=row_id, px=MARGIN, py=y,
                 preservedRow=r['id'], rowField='status')
        else:
            text(r['status'], right+4, y+6, RIGHT-8, 26, 18, True, parent=row_id, px=MARGIN, py=y,
                 preservedRow=r['id'], rowField='status')
            text(r['detail'], right+7, y+36, RIGHT-14, rh-42, 18, parent=row_id, px=MARGIN, py=y,
                 preservedRow=r['id'], rowField='detail')
        for j, month in enumerate(panel['months']):
            for week in range(1, 5):
                fill = r['calendar'][month, week]
                rectangle(x0+(j*4+week-1)*cw, y, cw, rh, fill, parent=row_id, px=MARGIN, py=y,
                          preservedRow=r['id'], calendarMonth=str(month), calendarWeek=str(week))
                CALENDAR_CHECKS.append((panel['number'], r['id'], month, week, fill))
        NEW_ROWS.append((panel['number'], r))
        y += rh
    assert y == table_y + table_h
    for index, (label, fill) in enumerate(COLORS.items()):
        x = (W-1400)/2 + index*350
        rectangle(x, y+22, 32, 18, fill, '#777777')
        text(label, x+44, y+12, 280, 38, 18, False, 'left', legendEntry=label)
    if panel['number'] == 1:
        rectangle((W-900)/2, y+86, 900, 56, stroke='#888888')
        text(PANELS[1]['title'], (W-900)/2, y+86, 900, 56, 28, True)
    else:
        text('Gantt Chart of VED Electrical Services', MARGIN, y+80, W-80, 42, 26)
        text('AI-Driven Floor Plan Analysis and 3D Visualization System for Automated Layout and Cost Estimation',
             MARGIN, y+128, W-80, 36, 20)
        footnote = ('Undated diagram creation uses September W1 (1-7 September). Other activity dates are retained.'
                    if args.correct_diagram_dates else
                    'Month-level schedule: each active month is shown across W1-W4. Specific weekly dates were not supplied.')
        text(footnote,
             MARGIN, y+172, W-80, 32, 18)
    RENDERED.append({'diagram': diagram, 'image': image, 'width': W, 'height': H})

path = OUT / (NAME + '.drawio')
E.ElementTree(native).write(path, encoding='utf-8', xml_declaration=True)
saved = E.parse(path).getroot()
saved_cells = saved.findall('.//mxCell')
assert len(saved.findall('diagram')) == 2
assert min(c['size'] for c in TEXT_CHECKS) == 18
assert all(int(style(c)['fontSize']) >= 18 for c in saved_cells if c.get('value'))
expected_months = [list(range(1, 8)), list(range(8, 12))]
for number, (diagram, months) in enumerate(zip(saved.findall('diagram'), expected_months), 1):
    assert [int(c.get('monthHeader')) for c in diagram.findall('.//mxCell') if c.get('monthHeader')] == months
    cells = diagram.findall('.//mxCell')
    ids = [c.get('id') for c in cells]
    assert len(ids) == len(set(ids))
    assert all(c.get('parent', '0') in ids for c in cells)
    assert {c.get('legendEntry') for c in cells if c.get('legendEntry')} == set(COLORS)
    assert not any('image=' in c.get('style', '') for c in cells)

for part_number, old_part in enumerate(original_rows, 1):
    for old in old_part:
        if old['id'] in REMOVED_PHASE_IDS:
            continue
        now = next(r for part, r in NEW_ROWS if r['id'] == old['id'])
        assert all(now[key] == old[key] for key in ['name', 'status', 'detail', 'phase'])
        for key, fill in old['calendar'].items():
            if args.correct_diagram_dates and (old['name'] in DIAGRAM_NAMES or old['phase'] and old['name'].startswith('DOCUMENTATION')):
                continue
            if part_number == 2 and key[0] == 7:
                continue
            assert now['calendar'][key] == fill
        cells = [c for c in saved_cells if c.get('preservedRow') == old['id']]
        for field in ['name', 'status'] + ([] if old['phase'] else ['detail']):
            assert words(next(c.get('value') for c in cells if c.get('rowField') == field)) == old[field]
        for c in cells:
            if c.get('calendarMonth'):
                point = int(c.get('calendarMonth')), int(c.get('calendarWeek'))
                assert style(c)['fillColor'] == now['calendar'][point]
if args.correct_diagram_dates:
    for r in rows[1]:
        if r['name'] in DIAGRAM_NAMES:
            assert [point for point, fill in r['calendar'].items() if fill == COLORS['Completed']] == [(9, 1)]
    assert not any(r['name'] in DIAGRAM_NAMES for r in rows[0])
else:
    new_documentation = next(r for r in rows[0] if r['phase'] and r['name'].startswith('DOCUMENTATION'))
    assert all(new_documentation['calendar'][7, w] == old_documentation['calendar'][7, w] for w in range(1, 5))

for number, p in enumerate(RENDERED, 1):
    single = E.Element('mxfile', {'host': 'app.diagrams.net', 'type': 'device'})
    single.append(copy.deepcopy(p['diagram']))
    meta = PngImagePlugin.PngInfo()
    meta.add_text('mxfile', quote(E.tostring(single, encoding='unicode'), safe="~()*!.'"))
    p['image'].save(OUT / f'Gantt-Part-{number}.drawio.png', pnginfo=meta)
    p['image'].resize((p['width'], p['height']), Image.Resampling.LANCZOS).save(OUT / f'Gantt-Part-{number}.png')
    recovered = E.fromstring(unquote(Image.open(OUT / f'Gantt-Part-{number}.drawio.png').info['mxfile']))
    assert E.tostring(recovered.find('diagram')) == E.tostring(p['diagram'])

report = {'month_partition': {'part_1': 'January–July', 'part_2': 'August–November'},
          'all_46_activity_rows_retained': 'PASS', 'original_statuses_places_and_words': 'PASS',
          'existing_schedule_shading': 'PASS', 'july_documentation_phase_shading_preserved': 'PASS',
          'legend': list(COLORS), 'minimum_font_size': 18, 'activity_label_font_size': 22,
          'description_and_week_font_size': 18, 'text_fit': 'PASS', 'native_xml_and_png_roundtrip': 'PASS',
          'pages': [{'width': p['width'], 'height': p['height']} for p in RENDERED],
          'source_sha256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(), 'visual_review': 'PENDING',
          'application_tests': 'NOT RUN - artifact-only task'}
if args.correct_diagram_dates:
    report['existing_schedule_shading'] = 'PASS - unrelated activities unchanged; nine diagram dates corrected'
    report['july_documentation_phase_shading_preserved'] = 'Empty first-part phase removed after diagram activities moved to September'
    report['diagram_creation_week'] = 'September W1, user-authorized fallback'
    report['corrected_diagram_activities'] = len(DATE_CHANGES)
    (OUT / 'diagram-date-changes.json').write_text(json.dumps(DATE_CHANGES, indent=2), encoding='utf-8')
(OUT / 'verification.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
(OUT / 'README.md').write_text('''# VED Gantt chart — enlarged text and revised month grouping

Open the editable .drawio file in diagrams.net. Part 1 covers January–July;
Part 2 covers August–November. June remains in Part 1 and July moves there.

All 46 activity rows, their status/description text and their existing month
shading are retained. July has no individual activity shading; its original
documentation phase bar is retained in Part 1. The remaining July phase cells
were empty and are omitted from Part 2 with the moved month.

Activity labels are 22 pt. Status/description text, weeks and legend are 18 pt.
All diagram text is at least 18 pt. Headers, titles, row heights and column widths
are enlarged to prevent clipped text. The same table design, colours and four
legend options are used. The PNG previews with .drawio.png also remain editable.
''', encoding='utf-8')
if args.correct_diagram_dates:
    (OUT / 'README.md').write_text('''# VED Gantt chart — diagram creation dates corrected

Part 1 remains January–July; Part 2 remains August–November. The original table
design, four legend options and enlarged text are retained: activity labels
22 pt, other text at least 18 pt. All 46 activities and their statuses remain.

Initial creation dates could not be established for nine diagram activities.
They use the user's explicit September Week 1 fallback (1–7 September 2026),
not a newly verified historical creation date. Available October exports and
revisions do not prove the originals' creation dates. No revision/export date
was substituted for first creation. The affected activities now appear under
Documentation in Part 2; the empty first-part Documentation phase is removed.
The remaining documentation phase bar follows its activities. Other activity
dates, statuses, wording and locations are unchanged.

diagram-date-changes.json records every corrected activity. The PNG files with
.drawio.png also contain editable native page data.
''', encoding='utf-8')
with ZipFile(OUT / (NAME + '.zip'), 'w', ZIP_DEFLATED) as package:
    for file in sorted(OUT.iterdir()):
        if file.is_file() and file.suffix != '.zip':
            package.write(file, file.name)
print(json.dumps({'file': str(path), 'verification': report}, indent=2))
