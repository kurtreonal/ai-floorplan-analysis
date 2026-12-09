"""Extend the existing July–October Gantt; insert additions into its own phases."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from urllib.parse import quote, unquote
from PIL import Image, ImageDraw, ImageFont, PngImagePlugin
import copy
import json
import math
import re
import xml.etree.ElementTree as E

HERE = Path(__file__).resolve().parent
SOURCE_DIR = HERE / 'original-design-update-20261104'
OUT = HERE / 'combined-update-20261104'
OUT.mkdir(exist_ok=True)
NAME = 'VED-Gantt-Combined-Updated-2026-11-04'
baseline = E.parse(SOURCE_DIR / 'VED-Gantt-Original-Design-Updated-2026-11-04.drawio').getroot()
feature_data = json.loads((SOURCE_DIR / 'feature-sources.json').read_text(encoding='utf-8'))
features = feature_data['added_development_features']
reviews = feature_data['added_verification_activity']
assert len(features) == 10 and len(reviews) == 1

result = E.Element('mxfile', {'host': 'app.diagrams.net', 'type': 'device', 'pages': '2'})
for original in baseline.findall('diagram')[:2]:
    result.append(copy.deepcopy(original))
research, development = result.findall('diagram')
before_research, before_development = baseline.findall('diagram')[:2]

# The only necessary text edit in the research page is the existing title for
# the following development table: October becomes November.
changed_titles = []
for c in research.findall('.//mxCell'):
    if c.get('value') == 'Gantt Chart - 2026 (July - October)':
        c.set('value', 'Gantt Chart - 2026 (July - November)')
        changed_titles.append(c.get('id'))
assert len(changed_titles) == 1

root = development.find('mxGraphModel/root')
old_cells = before_development.findall('.//mxCell')
cells = list(root)
by_id = {c.get('id'): c for c in cells}
table = next(c for c in cells if c.get('style') == 'group;' and c.get('parent') == '1')
table_id = table.get('id')
old_groups = [c for c in cells if c.get('style') == 'group;' and c.get('parent') == table_id]
phase3 = next(g for g in old_groups if any(c.get('value', '').startswith('PHASE 3')
              for c in cells if c.get('parent') == g.get('id')))
documentation = next(g for g in old_groups if any(c.get('value', '').startswith('DOCUMENTATION')
                    for c in cells if c.get('parent') == g.get('id')))
phase3_y = float(phase3.find('mxGeometry').get('y'))
documentation_y = float(documentation.find('mxGeometry').get('y'))
template_group = next(g for g in old_groups if any(c.get('value') == 'System Foundation and Database'
                      for c in cells if c.get('parent') == g.get('id')))
template = [copy.deepcopy(template_group)] + [copy.deepcopy(c) for c in cells if c.get('parent') == template_group.get('id')]
ROW_H = 65
DEV_ADD = len(features) * ROW_H
REVIEW_ADD = len(reviews) * ROW_H
ADD_H = DEV_ADD + REVIEW_ADD
ADD_W = 204  # Four new week columns; all original week columns remain 51 wide.
OLD_W, NEW_W = 1390, 1594
OLD_RIGHT, NEW_RIGHT = 1131, 1335
COLORS = {'No activity': '#FFFFFF', 'Completed': '#93DA9A',
          'Planning': '#FFAD80', 'Phase schedule': '#1F3864'}

def coord(c, axis):
    return float(c.find('mxGeometry').get(axis, 0))

def put(c, axis, value):
    c.find('mxGeometry').set(axis, str(int(value)) if int(value) == value else str(value))

def set_fill(c, color):
    c.set('style', re.sub(r'fillColor=[^;]*;', f'fillColor={color};', c.get('style')))

# Move only what has to move for the added rows and month. New cells are added
# around the original cells rather than reconstructing their content or styles.
table_x, table_y = coord(table, 'x'), coord(table, 'y')
put(table, 'width', NEW_W)
put(table, 'height', coord(table, 'height') + ADD_H)
put(table, 'x', 40)
put(table, 'y', 40)
for c in cells:
    if c is table or c.find('mxGeometry') is None:
        continue
    if c.get('parent') == '1':
        put(c, 'x', coord(c, 'x') - table_x + 40)
        put(c, 'y', coord(c, 'y') - table_y + 40 + ADD_H)
        if coord(c, 'width') == OLD_W:
            put(c, 'width', NEW_W)
        else:
            # Keep the original compact legend centered below the wider table.
            put(c, 'x', coord(c, 'x') + ADD_W / 2)
    elif c in old_groups:
        y = coord(c, 'y')
        put(c, 'y', y + (DEV_ADD if y >= phase3_y else 0) + (REVIEW_ADD if y >= documentation_y else 0))
        put(c, 'width', NEW_W)
    elif coord(c, 'x') >= OLD_RIGHT:
        # The existing status/description column moves right; its text and size stay.
        put(c, 'x', coord(c, 'x') + ADD_W)

new_tasks = {}
new_groups = []
for prefix, tasks, start_y in [('feature', features, phase3_y),
                              ('review', reviews, documentation_y + DEV_ADD)]:
    for index, task in enumerate(tasks):
        renamed = {c.get('id'): f'combined-{prefix}-{index}-{i}' for i, c in enumerate(template)}
        cloned = [copy.deepcopy(c) for c in template]
        group = cloned[0]
        for c in cloned:
            c.set('id', renamed[c.get('id')])
            if c.get('parent') in renamed:
                c.set('parent', renamed[c.get('parent')])
            if c is group:
                put(c, 'y', start_y + index * ROW_H)
                put(c, 'width', NEW_W)
                put(c, 'height', ROW_H)
                c.set('addedFeature', task['name'])
            else:
                x = coord(c, 'x')
                if x >= OLD_RIGHT:
                    put(c, 'x', x + ADD_W)
                if c.get('value'):
                    if x == 5:
                        c.set('value', task['name'])
                    elif x == OLD_RIGHT:
                        c.set('value', task['status'].upper())
                    else:
                        c.set('value', task['detail'])
                elif 315 <= x < OLD_RIGHT and coord(c, 'width') == 51:
                    month = 7 + int((x - 315) // 204)
                    set_fill(c, COLORS[task['status']] if month == task['month'] else COLORS['No activity'])
            root.append(c)
        new_tasks[group.get('id')] = task
        new_groups.append(group)

# Append November to the header by copying October's cells in the existing style.
header_source = [c for c in old_cells if c.get('parent') == table_id and c.find('mxGeometry') is not None
                 and 927 <= coord(c, 'x') < OLD_RIGHT]
assert len(header_source) == 10
for index, old in enumerate(header_source):
    c = copy.deepcopy(old)
    c.set('id', f'combined-november-header-{index}')
    put(c, 'x', coord(c, 'x') + ADD_W)
    if c.get('value') == 'OCTOBER':
        c.set('value', 'NOVEMBER')
    root.append(c)

def add_november_cell(group, fill):
    first = next(c for c in old_cells if c.get('parent') == template_group.get('id')
                 and not c.get('value') and c.find('mxGeometry') is not None
                 and coord(c, 'x') == 315 and coord(c, 'width') == 51)
    for week in range(4):
        c = copy.deepcopy(first)
        c.set('id', f'combined-nov-{group.get("id")}-{week}')
        c.set('parent', group.get('id'))
        c.set('addedMonth', 'NOVEMBER')
        put(c, 'x', OLD_RIGHT + week * 51)
        put(c, 'height', coord(group, 'height'))
        set_fill(c, fill)
        root.append(c)

for group in old_groups + new_groups:
    task = new_tasks.get(group.get('id'))
    old_labels = [c.get('value', '') for c in old_cells if c.get('parent') == group.get('id')]
    if task:
        fill = COLORS[task['status']] if task['month'] == 11 else COLORS['No activity']
    elif any(label.startswith(('PHASE 2', 'PHASE 3')) for label in old_labels):
        fill = COLORS['Phase schedule']
    elif any(label.startswith('DOCUMENTATION') for label in old_labels):
        fill = '#F2F2F2'
    else:
        fill = COLORS['No activity']
    add_november_cell(group, fill)

model = development.find('mxGraphModel')
model.set('pageWidth', str(NEW_W + 80))
model.set('pageHeight', str(int(coord(table, 'height') + 80 + 154)))
model.set('dx', model.get('pageWidth'))
model.set('dy', model.get('pageHeight'))
development.set('name', '2 - July to November')

# Preservation gate: original leaf values and styles are unchanged except for
# the month range title; every original calendar cell keeps its original width,
# height, fill, position within its row and parent. Row insertions only move rows.
for before, after in [(before_research, research), (before_development, development)]:
    saved = {c.get('id'): c for c in after.findall('.//mxCell')}
    for old in before.findall('.//mxCell'):
        new = saved[old.get('id')]
        expected_value = old.get('value')
        if old.get('id') in changed_titles:
            expected_value = 'Gantt Chart - 2026 (July - November)'
        assert new.get('value') == expected_value
        assert new.get('style') == old.get('style')
        if old.get('parent') not in {'1', None} and old.find('mxGeometry') is not None:
            # Original time cells are recognizable by their 51-wide grid boxes.
            if coord(old, 'width') == 51 and 315 <= coord(old, 'x') < OLD_RIGHT:
                assert E.tostring(new.find('mxGeometry')) == E.tostring(old.find('mxGeometry'))

for d in result.findall('diagram'):
    cells_d = d.findall('.//mxCell')
    ids = [c.get('id') for c in cells_d]
    assert len(ids) == len(set(ids))
    assert all(c.get('parent', '0') in ids for c in cells_d)
    assert not any('image=' in c.get('style', '') for c in cells_d)
    assert not any(any(w in c.get('value', '').lower() for w in ['github', 'git ', 'checkpoint', 'uncommitted']) for c in cells_d)
assert len(result.findall('diagram')) == 2
assert len(new_groups) == 11
assert len([c for c in root if c.get('value') == 'NOVEMBER']) == 1
all_rows = sorted(old_groups + new_groups, key=lambda c: coord(c, 'y'))
for a, b in zip(all_rows, all_rows[1:]):
    assert coord(a, 'y') + coord(a, 'height') == coord(b, 'y')
assert coord(all_rows[-1], 'y') + coord(all_rows[-1], 'height') == coord(table, 'height')

path = OUT / (NAME + '.drawio')
E.ElementTree(result).write(path, encoding='utf-8', xml_declaration=True)
assert len(E.parse(path).findall('diagram')) == 2

# Render native cells directly; PNGs also carry editable page XML metadata.
fonts = {}
def font(size, bold=False, scale=1):
    key = (size, bold, scale)
    if key not in fonts:
        fonts[key] = ImageFont.truetype('C:/Windows/Fonts/' + ('arialbd.ttf' if bold else 'arial.ttf'), round(size * scale))
    return fonts[key]

def wrap(value, width, size, bold):
    lines = []
    for paragraph in value.split('\n'):
        line = ''
        for word in paragraph.split():
            candidate = (line + ' ' + word).strip()
            if line and font(size, bold).getlength(candidate) > width:
                lines.append(line)
                line = word
            else:
                line = candidate
        lines.append(line)
    return lines

checked_text = 0
for number, diagram in enumerate(result.findall('diagram'), 1):
    cs = diagram.findall('.//mxCell')
    byid = {c.get('id'): c for c in cs}
    def geometry(c):
        g = c.find('mxGeometry')
        x, y = float(g.get('x', 0)), float(g.get('y', 0))
        parent = c.get('parent')
        visited = set()
        while parent in byid:
            assert parent not in visited
            visited.add(parent)
            p = byid[parent]
            if p.find('mxGeometry') is not None:
                x += coord(p, 'x')
                y += coord(p, 'y')
            parent = p.get('parent')
        return x, y, float(g.get('width', 0)), float(g.get('height', 0))
    visible = [c for c in cs if c.get('vertex') == '1' and c.get('style') != 'group;' and c.find('mxGeometry') is not None]
    boxes = [geometry(c) for c in visible]
    minx, miny = min(b[0] for b in boxes), min(b[1] for b in boxes)
    width = math.ceil(max(b[0] + b[2] for b in boxes) - minx) + 2
    height = math.ceil(max(b[1] + b[3] for b in boxes) - miny) + 2
    SCALE = 2
    image = Image.new('RGB', (width * SCALE, height * SCALE), 'white')
    pen = ImageDraw.Draw(image)
    for c in visible:
        style = dict(s.split('=', 1) for s in c.get('style', '').split(';') if '=' in s)
        x, y, w, h = geometry(c)
        x, y = x - minx + 1, y - miny + 1
        if not c.get('value'):
            fill = style.get('fillColor', '#FFFFFF')
            stroke = style.get('strokeColor', '#555555')
            pen.rectangle((round(x * SCALE), round(y * SCALE), round((x+w) * SCALE), round((y+h) * SCALE)),
                          fill=None if fill == 'none' else fill, outline=None if stroke == 'none' else stroke,
                          width=max(1, round(float(style.get('strokeWidth', 1)) * SCALE)))
            continue
        size = int(style.get('fontSize', 12))
        bold = style.get('fontStyle') == '1'
        lines = wrap(c.get('value'), w - 10, size, bold)
        leading = size + 4
        assert len(lines) * leading <= h, ('Text overflow', c.get('value'), lines, h)
        assert all(font(size, bold).getlength(line) <= w - 10 for line in lines)
        ty = y + (h - len(lines) * leading) / 2
        for line in lines:
            tw = font(size, bold).getlength(line)
            tx = x + 5 if style.get('align') == 'left' else x + (w - tw) / 2
            pen.text((round(tx * SCALE), round(ty * SCALE)), line, font=font(size, bold, SCALE), fill='black')
            ty += leading
        checked_text += 1
    single = E.Element('mxfile', {'host': 'app.diagrams.net', 'type': 'device'})
    single.append(copy.deepcopy(diagram))
    meta = PngImagePlugin.PngInfo()
    meta.add_text('mxfile', quote(E.tostring(single, encoding='unicode'), safe="~()*!.'"))
    image.save(OUT / f'Gantt-Chart-{number}.drawio.png', pnginfo=meta)
    image.resize((width, height), Image.Resampling.LANCZOS).save(OUT / f'Gantt-Chart-{number}.png')
    recovered = E.fromstring(unquote(Image.open(OUT / f'Gantt-Chart-{number}.drawio.png').info['mxfile']))
    assert E.tostring(recovered.find('diagram')) == E.tostring(diagram)

verification = {'original_task_names_statuses_places_styles': 'PASS',
                'original_week_cells_and_shading': 'PASS',
                'november_added_to_existing_development_table': 'PASS',
                'new_features_inserted_under_system_development': len(features),
                'new_verification_inserted_under_testing_and_delivery': len(reviews),
                'separate_feature_chart': False,
                'original_legend_categories_retained': list(COLORS),
                'editable_pages': 2, 'native_xml_and_png_roundtrip': 'PASS',
                'row_alignment_and_text_fit': 'PASS', 'text_cells_measured': checked_text,
                'visual_review': 'PENDING', 'application_tests': 'NOT RUN - diagram-only task'}
(OUT / 'verification.json').write_text(json.dumps(verification, indent=2), encoding='utf-8')
(OUT / 'feature-sources.json').write_text(json.dumps(feature_data, indent=2), encoding='utf-8')
(OUT / 'README.md').write_text('''# VED Gantt chart — combined update

Open the .drawio file in diagrams.net. The original January–June chart remains.
The existing development chart now runs July–November. Its new feature rows are
inserted under System Development; remaining verification is under Testing and
Delivery. There is no separate feature chart.

All original task names, statuses, places, colours, font styles and month shading
are retained. Existing week columns remain 51 units wide. November adds four week
columns, and the status column moves right. Rows below insertions move down.
Only the existing July–October range title changes to July–November.

The original legend remains No activity, Completed, Planning, Phase schedule.
Dates retain the original month-level convention. New feature implementation is
Completed; remaining full verification and acceptance is Planning. Original source
statuses are preserved without a new claim that final deployment was verified.

The .drawio.png previews also contain editable native diagram data.
''', encoding='utf-8')
with ZipFile(OUT / (NAME + '.zip'), 'w', ZIP_DEFLATED) as package:
    for file in sorted(OUT.iterdir()):
        if file.is_file() and file.suffix != '.zip':
            package.write(file, file.name)
print(json.dumps({'file': str(path), 'verification': verification}, indent=2))
