"""Update only the supplied sprint board's text using the accepted Gantt chart."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from urllib.parse import quote, unquote
from io import BytesIO
from PIL import Image, ImageDraw, ImageFont, PngImagePlugin
import base64
import copy
import hashlib
import html
import json
import re
import xml.etree.ElementTree as E
import zlib
import argparse

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--gantt', type=Path)
parser.add_argument('--output-directory', type=Path)
parser.add_argument('--name')
args = parser.parse_args()
OUT = args.output_directory or HERE / 'gantt-aligned-20261104'
OUT.mkdir(exist_ok=True)
SOURCE = Path('C:/Users/kupal/Downloads/SPRINT-20261103T165056Z-1-001.zip')
GANTT = args.gantt or REPO / 'docs/gantt/larger-text-rebalanced-20261104/VED-Gantt-Larger-Text-Jan-Jul-Aug-Nov-2026-11-04.drawio'
NAME = args.name or 'VED-Sprint-Planning-Gantt-Aligned-2026-11-04'

def signature(node, ignore_values=False):
    return (node.tag, tuple(sorted((k, v) for k, v in node.attrib.items() if not (ignore_values and k == 'value'))),
            tuple(signature(c, ignore_values) for c in node))

# Read the current attachment afresh, rather than using a rejected board revision.
versions = []
with ZipFile(SOURCE) as archive:
    for entry in archive.infolist():
        if not entry.filename.lower().endswith('.png'):
            continue
        im = Image.open(BytesIO(archive.read(entry)))
        root = E.fromstring(unquote(im.info['mxfile']))
        for d in root.findall('diagram'):
            if d.find('mxGraphModel') is None:
                d.append(E.fromstring(unquote(zlib.decompress(base64.b64decode(d.text), -15).decode())))
                d.text = None
        assert len(root.findall('diagram')) == 6
        versions.append(root)
assert len(versions) == 6
assert all(signature(v) == signature(versions[0]) for v in versions)
mx = copy.deepcopy(versions[0])
original = copy.deepcopy(mx)

# Recover all 46 activities and their exact status/month shading from the latest
# accepted editable Gantt, including the October/November additions.
gantt = E.parse(GANTT).getroot()
gantt_rows = {}
for c in gantt.findall('.//mxCell'):
    key = c.get('preservedRow')
    if not key:
        continue
    row = gantt_rows.setdefault(key, {'id': key, 'months': set(), 'weeks': set()})
    if c.get('rowField'):
        row[c.get('rowField')] = ' '.join(c.get('value', '').split())
    if c.get('calendarMonth'):
        fill = dict(p.split('=', 1) for p in c.get('style', '').split(';') if '=' in p)['fillColor']
        if fill in {'#93DA9A', '#FFAD80'}:
            row['months'].add(int(c.get('calendarMonth')))
            row['weeks'].add((int(c.get('calendarMonth')), int(c.get('calendarWeek'))))
tasks = [r for r in gantt_rows.values() if r['status'] != 'PHASE SCHEDULE']
assert len(tasks) == 46
for task in tasks:
    task['months'] = sorted(task['months'])
    task['weeks'] = [{'month': month, 'week': week} for month, week in sorted(task['weeks'])]
    assert task['months'] and task['status'] in {'COMPLETED', 'PLANNING'}

DIAGRAM_NAMES = {'System Architecture and Documentation', 'Gantt Chart', 'Sequence Diagram',
                 'Activity Diagram', 'Fishbone Diagram', 'Use Case Diagram',
                 'Entity Relationship Diagram', 'Context Diagram', 'Data Flow Diagram'}
corrected_diagrams = all(t['weeks'] == [{'month': 9, 'week': 1}] for t in tasks if t['name'] in DIAGRAM_NAMES)
if corrected_diagrams:
    # Reordered Gantt rows must be mapped by their stable source IDs, not indices.
    prior_mapping = json.loads((HERE / 'gantt-aligned-20261104/sprint-to-gantt-mapping.json').read_text(encoding='utf-8'))
    task_index = {t['id']: i for i, t in enumerate(tasks)}
    ASSIGNMENTS = [[task_index[t['id']] for t in sprint['gantt_activities']] for sprint in prior_mapping['sprints']]
    gantt_index = next(i for i, t in enumerate(tasks) if t['name'] == 'Gantt Chart')
    ASSIGNMENTS[0].remove(gantt_index)
    ASSIGNMENTS[1].append(gantt_index)
else:
    ASSIGNMENTS = [list(range(7)) + [9], [7, 8] + list(range(10, 17)), list(range(17, 21)),
                   list(range(21, 38)), [39, 42, 43, 44, 45], [38, 40, 41]]
assert sorted(i for group in ASSIGNMENTS for i in group) == list(range(46))
assert [tasks[g[0]]['name'] for g in ASSIGNMENTS] == [
    'Initial Research and Literature Review', 'System Architecture and Documentation',
    'System Foundation and Database', 'AI / Computer Vision Pipeline',
    'Testing and Verification', 'BOM and Cost Estimate PDF Exports']
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
          'August', 'September', 'October', 'November']

UPDATES = [
    dict(focus='Requirements Analysis',
         goal='Define the project requirements, user workflow and prioritized development backlog.',
         activities=[
             'Review literature, consult research advisers and observe the existing VED workflow.',
             'Identify the problem, gather data and define technical and system requirements.',
             'Analyze findings and plan the upload, layout, routing, costing and reporting backlog.',
         ],
         milestone='Completed research, problem analysis and requirements, with a prioritized VED development backlog.',
         state='Done'),
    dict(focus='User Design and System Planning',
         goal='Prepare the system architecture, diagrams and workspace prototypes for implementation.',
         activities=[
             'Prepare the system architecture, database design and shared layout data contracts.',
             'Create the sequence, activity, fishbone, use case, ERD, context and data flow diagrams.',
             'Develop wireframes and workspace prototypes for uploads, layouts and estimates.',
         ],
         milestone='Completed architecture, system diagrams and UI prototypes supporting the VED implementation.',
         state='Done'),
    dict(focus='Platform and Data Foundations',
         goal='Establish the database, sign-in, project records, floor-plan uploads and processing framework.',
         activities=[
             'Set up the application foundation and MySQL database.',
             'Implement sign-in, project management and persistent project records.',
             'Validate and store floor-plan uploads; establish the processing framework.',
             'Complete the initial deployment and system-preparation tasks.',
         ],
         milestone='Working foundation, database, sign-in, projects, floor-plan uploads and initial system preparation.',
         state='Done'),
    dict(focus='Integrated Planning',
         goal='Connect AI review, manual drawings, 2D/3D editing, routes, estimates and the managed Client workflow.',
         activities=[
             'Integrate AI review, 2D/3D, routing and material estimates; plan VLM review and validation.',
             'Add managed accounts, Client requests, assignments, approved views and project archiving.',
             'Add manual drawings, 3D Studio, source artwork, device brands and batch editing.',
             'Add Admin overview, shared defaults, review comments and private Inbox/Sent conversations.',
         ],
         milestone='Connected planning and Client workflows with device selection, component prices and messaging; VLM review remains planned.',
         state='Done; VLM planned'),
    dict(focus='Testing and Stabilization',
         goal='Verify the integrated workflows and complete the checks marked Planning in the Gantt chart.',
         activities=[
             'Prepare test cases and system checklists for accounts, projects and Client access.',
             'Test AI review, 2D/3D editing, manual drawings, routes and saved device choices.',
             'Check prices, captured estimates, artwork and private message access.',
             'Run full regression and user acceptance for the new features; record results.',
         ],
         milestone='Test cases, functional checks, system checklists and acceptance results for the updated workflows.',
         state='Planned'),
    dict(focus='Reporting and Evaluation',
         goal='Deliver project and estimate PDFs and finish the remaining reporting and readiness checks.',
         activities=[
             'Complete the planned reporting work and retain the finished final-system preparation.',
             'Provide BOM and cost estimate PDFs using saved project data and captured prices.',
             'Allow Clients to download published BOM and estimate PDFs for their projects.',
             'Use the planned regression and acceptance results to confirm delivery readiness.',
         ],
         milestone='BOM and estimate PDFs delivered; complete the planned reporting and confirm delivery readiness.',
         state='PDFs done; reporting planned'),
]

if corrected_diagrams:
    UPDATES[1]['activities'][0] = 'Prepare the system architecture and Gantt chart for the VED workflow.'
    UPDATES[1]['goal'] = 'Prepare the architecture, system diagrams and workspace prototypes for the VED workflow.'

for number, (update, indexes) in enumerate(zip(UPDATES, ASSIGNMENTS), 1):
    selected = [tasks[i] for i in indexes]
    first = min(m for t in selected for m in t['months'])
    last = max(m for t in selected for m in t['months'])
    update['timeline'] = (f'{MONTHS[first-1]} 2026' if first == last else f'{MONTHS[first-1]} - {MONTHS[last-1]} 2026')
    update['window_months'] = [first, last]
    update['gantt_activities'] = selected
    update['source_status_counts'] = {state: sum(t['status'] == state for t in selected) for state in ['COMPLETED', 'PLANNING']}
if corrected_diagrams:
    assert [u['window_months'] for u in UPDATES] == [[1, 4], [5, 9], [8, 8], [8, 11], [9, 11], [9, 11]]
    UPDATES[1]['timeline'] = 'May 2026\nSeptember Week 1, 2026'
else:
    assert [u['window_months'] for u in UPDATES] == [[1, 4], [3, 5], [8, 8], [8, 11], [9, 11], [9, 11]]
assert [u['source_status_counts']['PLANNING'] for u in UPDATES] == [0, 0, 0, 1, 5, 1]

FONTS = {}
CHANGES = []
FIT = []
def style(c):
    return dict(item.split('=', 1) if '=' in item else (item, '1') for item in c.get('style', '').split(';') if item)

def font(size, bold=False, scale=1):
    key = (size, bold, scale)
    if key not in FONTS:
        FONTS[key] = ImageFont.truetype('C:/Windows/Fonts/' + ('arialbd.ttf' if bold else 'arial.ttf'), round(size * scale))
    return FONTS[key]

def wrap(value, width, size, bold):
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

def replace(c, value, page, field):
    s, g = style(c), c.find('mxGeometry')
    size, bold = float(s.get('fontSize', 12)), int(s.get('fontStyle', '0')) & 1
    pad = float(s.get('spacing', 0))
    lines = wrap(value, float(g.get('width')) - 2*pad - 4, size, bold)
    assert len(lines) * (size+6) <= float(g.get('height')) - 2*pad + 2, ('Overflow', page, field, value, lines)
    CHANGES.append({'page': page, 'cell': c.get('id'), 'field': field, 'before': c.get('value'), 'after': '\n'.join(lines)})
    c.set('value', '\n'.join(lines))
    FIT.append({'page': page, 'cell': c.get('id'), 'line_count': len(lines), 'size': size})

for number, (diagram, update) in enumerate(zip(mx.findall('diagram'), UPDATES), 1):
    cells = diagram.findall('.//mxCell')
    left = [c for c in cells if c.get('parent') == f'panel-{number}-0' and c.get('value')]
    focus = next(c for c in left if c.get('value').startswith('Focus:'))
    goal = next(c for c in left if c.get('value').startswith('Goal:'))
    replace(focus, 'Focus: ' + update['focus'], number, 'focus')
    replace(goal, 'Goal: ' + update['goal'], number, 'goal')
    assert float(focus.find('mxGeometry').get('y')) + len(focus.get('value').split('\n')) * (float(style(focus)['fontSize'])+6) <= float(goal.find('mxGeometry').get('y')) - 8
    activities = sorted([c for c in cells if c.get('parent') == f'panel-{number}-1' and c.get('value') not in (None, '', 'ACTIVITIES')],
                        key=lambda c: float(c.find('mxGeometry').get('y', 0)))
    assert len(activities) == len(update['activities'])
    for cell, value in zip(activities, update['activities']):
        replace(cell, value, number, 'activity')
    milestone = next(c for c in cells if c.get('parent') == f'panel-{number}-2' and c.get('value') not in (None, '', 'MILESTONE DELIVERABLE'))
    replace(milestone, update['milestone'], number, 'milestone')
    replace(next(c for c in cells if c.get('value', '').startswith('Current:')), 'Current: ' + update['state'], number, 'status')
    timeline = next(c for c in cells if c.get('value') and c.get('parent') == '1'
                    and c.find('mxGeometry').get('x') == '434' and c.find('mxGeometry').get('y') == '715')
    replace(timeline, update['timeline'], number, 'timeline')
    footer = next(c for c in cells if c.get('value', '').startswith('VED Electrical Services | Snapshot:'))
    footer_value = ('VED Electrical Services | Updated: 04 Nov 2026 | Corrected Gantt | Undated diagrams: September W1'
                    if corrected_diagrams else 'VED Electrical Services | Updated: 04 Nov 2026 | Timeline and status: current Gantt chart')
    replace(footer, footer_value, number, 'footer')

assert signature(mx, True) == signature(original, True), 'Template structure, layout or styling changed'
changed_ids = {(c['page'], c['cell']) for c in CHANGES}
for number, (old, new) in enumerate(zip(original.findall('diagram'), mx.findall('diagram')), 1):
    old_cells = {c.get('id'): c for c in old.findall('.//mxCell')}
    cells = new.findall('.//mxCell')
    ids = [c.get('id') for c in cells]
    assert len(ids) == len(set(ids))
    for c in cells:
        for key in ['parent', 'source', 'target']:
            assert not c.get(key) or c.get(key) in ids
        if (number, c.get('id')) not in changed_ids:
            assert c.get('value') == old_cells[c.get('id')].get('value')
        assert not any(w in c.get('value', '').lower() for w in ['github', 'dirty-tree', 'uncommitted', 'git '])

native = OUT / (NAME + '.drawio')
E.ElementTree(mx).write(native, encoding='utf-8', xml_declaration=True)
assert signature(E.parse(native).getroot()) == signature(mx)
SCALE = 3
IMAGES = []
for number, diagram in enumerate(mx.findall('diagram'), 1):
    cells = diagram.findall('.//mxCell')
    children = {}
    for c in cells:
        children.setdefault(c.get('parent'), []).append(c)
    image = Image.new('RGB', (1400*SCALE, 980*SCALE), 'white')
    pen = ImageDraw.Draw(image)
    svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="1230" height="925" viewBox="85 46 1230 925"><rect width="1400" height="980" fill="white"/>']
    def render(c, px=0, py=0):
        if c.get('vertex') != '1':
            return
        s, g = style(c), c.find('mxGeometry')
        x, y = px+float(g.get('x', 0)), py+float(g.get('y', 0))
        w, h = float(g.get('width')), float(g.get('height'))
        if 'group' in s:
            for child in children.get(c.get('id'), []):
                render(child, x, y)
            return
        fill, stroke = s.get('fillColor', 'white'), s.get('strokeColor', '#000000')
        if 'text' not in s:
            box = (round(x*SCALE), round(y*SCALE), round((x+w)*SCALE), round((y+h)*SCALE))
            if 'ellipse' in s:
                pen.ellipse(box, fill=None if fill == 'none' else fill, outline=None if stroke == 'none' else stroke, width=SCALE)
                svg.append(f'<ellipse cx="{x+w/2}" cy="{y+h/2}" rx="{w/2}" ry="{h/2}" fill="{fill}" stroke="{stroke}"/>')
            else:
                radius = min(w, h)*float(s.get('arcSize', 20))/200 if s.get('rounded') == '1' else 0
                pen.rounded_rectangle(box, radius=radius*SCALE, fill=None if fill == 'none' else fill,
                                      outline=None if stroke == 'none' else stroke, width=SCALE)
                svg.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{radius}" fill="{fill}" stroke="{stroke}"/>')
        if c.get('value'):
            size, bold, pad = float(s.get('fontSize', 12)), int(s.get('fontStyle', '0')) & 1, float(s.get('spacing', 0))
            lines = wrap(c.get('value'), w-2*pad, size, bold)
            leading = size+6
            assert len(lines)*leading <= h-2*pad+2, ('Render overflow', number, c.get('id'), c.get('value'))
            ty = y+pad if s.get('verticalAlign', 'middle') == 'top' else y+(h-len(lines)*leading)/2
            color = s.get('fontColor', '#000000')
            for line in lines:
                tw = font(size, bold).getlength(line)
                tx = x+pad if s.get('align', 'center') == 'left' else x+w-pad-tw if s.get('align') == 'right' else x+(w-tw)/2
                pen.text((round(tx*SCALE), round(ty*SCALE)), line, font=font(size, bold, SCALE), fill=color)
                svg.append(f'<text x="{tx}" y="{ty+size}" font-family="Arial,sans-serif" font-size="{size}" font-weight="{700 if bold else 400}" fill="{color}">{html.escape(line)}</text>')
                ty += leading
    for c in children.get('1', []):
        render(c)
    svg.append('</svg>')
    (OUT / f'Sprint-{number}.svg').write_text(''.join(svg), encoding='utf-8')
    image = image.crop((85*SCALE, 46*SCALE, 1315*SCALE, 971*SCALE))
    single = E.Element('mxfile', {'host': 'app.diagrams.net', 'type': 'device'})
    single.append(copy.deepcopy(diagram))
    meta = PngImagePlugin.PngInfo()
    meta.add_text('mxfile', quote(E.tostring(single, encoding='unicode'), safe="~()*!.'"))
    image.save(OUT / f'Sprint-{number}.drawio.png', pnginfo=meta)
    image.resize((1230, 925), Image.Resampling.LANCZOS).save(OUT / f'Sprint-{number}.png')
    recovered = E.fromstring(unquote(Image.open(OUT / f'Sprint-{number}.drawio.png').info['mxfile']))
    assert signature(recovered.find('diagram')) == signature(diagram)
    IMAGES.append(image)

overview = Image.new('RGB', (1250, 1469), '#DDDDDD')
for index, im in enumerate(IMAGES):
    thumb = im.copy()
    thumb.thumbnail((615, 463))
    overview.paste(thumb, (10+(index%2)*625, 10+(index//2)*483))
overview.save(OUT / 'overview.png')
report = {'pages': 6, 'all_46_gantt_activities_mapped_once': 'PASS', 'month_windows_derived_from_gantt': 'PASS',
          'completion_and_planning_states_aligned': 'PASS', 'original_template_geometry_styles_ids': 'PASS',
          'original_titles_full_team_names_and_legend': 'PASS', 'changed_text_cells': len(CHANGES),
          'text_fit_and_focus_goal_clearance': 'PASS', 'native_xml_and_editable_pngs': 'PASS',
          'visual_review': 'PENDING', 'application_tests': 'NOT RUN - artifact-only task'}
if corrected_diagrams:
    report['diagram_creation_dates'] = 'Nine undated diagram activities use the user-authorized September W1 fallback'
    report['sprint_2_timeline'] = 'May 2026 UI prototypes; September Week 1, 2026 diagrams'
(OUT / 'verification.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
(OUT / 'sprint-to-gantt-mapping.json').write_text(json.dumps({'source_gantt': str(GANTT), 'sprints': UPDATES}, indent=2), encoding='utf-8')
(OUT / 'content-changes.json').write_text(json.dumps(CHANGES, indent=2), encoding='utf-8')
(OUT / 'source-manifest.json').write_text(json.dumps([{'path': str(p), 'sha256': hashlib.sha256(p.read_bytes()).hexdigest()} for p in [SOURCE, GANTT]], indent=2), encoding='utf-8')
(OUT / 'README.md').write_text('''# VED Sprint Planning Board — aligned to the current Gantt chart

Open the .drawio file in diagrams.net. Six original sprint pages are retained.
The template object IDs, geometry, shapes, colours, fonts, sprint titles, five
full team names and three-option status legend are unchanged. Only focus, goal,
activities, milestone, current status, timeline and update-footer text changed.

All 46 activities from the latest accepted Gantt chart are assigned once in
sprint-to-gantt-mapping.json. Sprint windows are the first/last active months
of their assigned Gantt activities; they can overlap and do not assert separate
historical sprint ceremony dates. No days or go-live date were invented.

Sprints 1–3 show Done for their completed Gantt activities. Sprint 4 retains the
planned VLM review alongside completed integration features. Sprint 5 remains
Planned for testing, checklists and November regression/acceptance. Sprint 6
distinguishes completed PDF exports and final preparation from planned reporting.
Statuses follow the supplied Gantt and are not a new runtime/deployment check.

Each .drawio.png is also editable. High-resolution previews and SVGs are included.
Source ZIP and Gantt were read only; application code and database were unchanged.
''', encoding='utf-8')
if corrected_diagrams:
    with (OUT / 'README.md').open('a', encoding='utf-8') as f:
        f.write('''
## Corrected diagram creation schedule

All nine diagram creation activities use the explicit user fallback of September
Week 1 (1–7 September 2026), because original creation dates are unconfirmed.
October export/revision timestamps are not treated as first creation. Sprint 2
now contains the Gantt chart as well as the other diagrams; its timeline shows
May for UI prototypes and September Week 1 for diagram creation. Sprint 1 retains
the research/requirements activities in January–April. The other sprint dates and
statuses follow their unchanged Gantt activities. The source design is unchanged.
''')
with ZipFile(OUT / (NAME + '.zip'), 'w', ZIP_DEFLATED) as package:
    for p in sorted(OUT.iterdir()):
        if p.is_file() and p.suffix != '.zip':
            package.write(p, p.name)
print(json.dumps({'file': str(native), 'windows': [u['timeline'] for u in UPDATES], 'verification': report}, indent=2))
