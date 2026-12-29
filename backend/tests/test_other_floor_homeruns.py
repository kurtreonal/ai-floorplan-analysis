"""A homerun whose panel is on another floor. The numbers and prices here are made up."""
from contextlib import contextmanager
from decimal import Decimal
import json
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.schemas.plan_interpretation import FloorHeightRequest, PlanSymbolReview
from app.services.approved_draft_presentation import geometry_document, passages
from app.services.draft_takeoff import document_takeoff
from app.services.other_floor_wiring import between_floors
from tests.test_homerun_fittings import fittings
from tests.test_shared_conduits import SCALE, WORKED, plan

# On the panel's floor the way is 4 m long and turns once, 1 m before the panel. This floor is 3 m higher.
THERE = dict(state='ok', horizontal_meters=4.0, turns=[(1.0, 90.0)], ceiling_meters=3.0, panel_meters=1.5, difference_meters=3.0,
    panel_height_assumed=False, key=(7, 8, 'symbol-0001', 5, 5))


def beyond(document):
    """The same plan, but the wires go through to the panel's floor where the panel was."""
    document = dict(document, symbols=[item for item in document['symbols'] if item['id'] != 'panel'])
    for wire in document['generated_wiring']:
        wire.update(target_kind='other_floor', target_id=wire['source_device_id'], device_attachments=wire['device_attachments'][:1])
    return document


def takeoff(document, there=THERE, scale=SCALE, **more):
    return [row for row in document_takeoff(document, **dict(dict(scale=scale, service_height_above_floor=3, automatic_heights=True,
        other_floors=there and {wire['source_device_id']: there for wire in document['generated_wiring']}), **more)) if row['kind'] == 'path']


def bill(document, monkeypatch, there=THERE):
    import tests.test_homerun_fittings as worked
    monkeypatch.setattr(worked, 'document_takeoff', lambda plan, scale, **_: takeoff(plan, there, scale))
    return worked.bill(document)[0]


def test_the_whole_way_is_measured_and_the_height_between_the_floors_counts_once():
    row, = takeoff(beyond(plan(a=WORKED['a'])))
    # 9 m here and 4 m there; 3 m between the floors and 1.5 m down to the panel.
    assert (row['horizontal_meters'], row['vertical_meters'], row['quantity']) == (13, 4.5, Decimal('17.5'))
    assert row['path_measurements'][0]['total_meters'] == 17.5 and row['place_assumed'] and not row['panel_height_assumed']
    # Under this floor the wire starts 3 m lower, at the ceiling of the floor below it.
    row, = takeoff(beyond(plan(a=(WORKED['a'][0], dict(installation_method='concealed_under_floor')))))
    assert row['vertical_meters'] == 1.5


def test_wires_that_come_through_at_the_panel_go_straight_to_it():
    at_panel = dict(THERE, horizontal_meters=0.0, turns=[])
    assert between_floors(at_panel, 3) == (4.5, 0)
    # A panel upstairs, 1.5 m above its floor: up from this ceiling to it, not to the ceiling above and back.
    assert between_floors(dict(at_panel, difference_meters=-3), 2.5) == (2.0, 0)
    assert between_floors(dict(THERE, difference_meters=-3), 2.5) == (3.5, 1.5)


@pytest.mark.parametrize('there', [None, dict(state='height'), dict(state='panel'), dict(state='way'), dict(state='scale')])
def test_without_everything_it_needs_there_is_no_length_and_no_price(there):
    row, = takeoff(beyond(plan(a=WORKED['a'])), there)
    assert row['unit'] == 'source pixel' and row['horizontal_meters'] is None and 'homerun' not in row
    assert [issue['kind'] for issue in row['measurement_issues']] == ['other-floor']


def test_the_fittings_follow_the_way_over_both_floors(monkeypatch):
    rows = bill(beyond(plan(a=WORKED['a'])), monkeypatch)
    # Elbows: one here, two between the floors, one there and one down to the panel. Only the 6 m part needs a joint.
    assert {name: number for name, (number, _) in fittings(rows).items()} == {'Test PVC 90-degree elbow 20 mm (1/2")': 5,
        'Test PVC socket / coupling 20 mm (1/2")': 1, 'Test PVC male threaded adaptor 20 mm (1/2")': 1}
    conduit = next(row for row in rows if row['material_kind'] == 'conduit')
    assert conduit['quantity'] == 6  # 17.5 m in pieces of 3 m.


def test_homeruns_through_one_place_share_the_conduit_on_the_other_floor(monkeypatch):
    rows = bill(beyond(plan(**WORKED)), monkeypatch)
    metres = {tuple(row['path_ids']): float(row['measured_meters']) for row in rows if row['material_kind'] == 'conduit'}
    assert metres == {('a',): 7.0, ('a', 'b'): 10.5}  # 2 m here, 3 m between the floors, 4 m there and 1.5 m down.
    assert sum(float(row['measured_meters']) for row in rows if row['material_kind'] == 'wire') == 3*(17.5+10.5)
    # Two places are two conduits, also to the same panel.
    apart = beyond(plan(a=WORKED['a'], b=([(9, 2), (9, 0)], {})))
    assert all(len(row['path_ids']) == 1 for row in bill(apart, monkeypatch) if row['material_kind'] == 'conduit')
    # Two that meet only where they go through share from there.
    meet = beyond(plan(a=WORKED['a'], b=([(-5, 0), (0, 0)], {})))
    metres = {tuple(row['path_ids']): float(row['measured_meters']) for row in bill(meet, monkeypatch) if row['material_kind'] == 'conduit'}
    assert metres == {('a',): 9.0, ('b',): 5.0, ('a', 'b'): 8.5}


def test_only_real_floors_and_complete_links_are_accepted():
    for wrong in (0, .05, 2000, float('nan')):
        with pytest.raises(ValidationError):
            FloorHeightRequest(other_floor_plan_id=1, difference_meters=wrong)
    mark = dict(id='symbol-0001', disposition='accepted', center=dict(x=1, y=1))
    assert 'homerun_other_floor' not in PlanSymbolReview(**mark).model_dump(mode='json')
    with pytest.raises(ValidationError):
        PlanSymbolReview(**mark, homerun_other_floor=dict(center=dict(x=1, y=1), floor_plan_id=2, panel_id='symbol-0002'))


@contextmanager
def second_floor(fixture, panel_legend):
    """Another floor of the test project with the same drawing, where the scan's first device is a panelboard."""
    from app.models import (FloorElevationSetting, FloorPlan, FloorPlanInterpretationReview as Review, FloorPlanInterpretationRun as Run,
        FloorPlanPage, FloorPlanSource, PageScaleSetting, PlanMeasurementSetting, ProcessingArtifact, ProcessingJob, ProjectFloor)
    from hashlib import sha256
    made = {}
    with Session(fixture.engine) as db:
        first = db.get(Run, fixture.ids['run'])
        floor = ProjectFloor(project_id=fixture.ids['project'], name='Basement', sort_order=1); db.add(floor); db.flush()
        drawing = FloorPlan(project_floor_id=floor.id, original_filename='below.png', storage_path=f'originals/{uuid4().hex}.png', mime_type='image/png', file_size=128, processing_status='uploaded')
        db.add(drawing); db.flush()
        source = FloorPlanSource(floor_plan_id=drawing.id, original_sha256='3'*64); db.add(source); db.flush()
        page, job = FloorPlanPage(floor_plan_source_id=source.id, page_number=1), ProcessingJob(floor_plan_id=drawing.id, job_type='floor_plan_analysis', status='completed', progress=100)
        db.add_all([page, job]); db.flush()
        picture = ProcessingArtifact(processing_job_id=job.id, floor_plan_page_id=page.id, artifact_kind='normalized_image', relative_path=f'normalized/{uuid4().hex}.png',
            mime_type='image/png', byte_size=128, sha256='4'*64, pixel_width=400, pixel_height=300)
        db.add(picture); db.flush()
        document, marker = json.loads(first.candidate_json), uuid4().hex
        document['provenance'].update(candidate_run_id=marker, processing_job_id=job.id, floor_plan_source_id=source.id, floor_plan_page_id=page.id, source_artifact_id=picture.id)
        text = json.dumps(document)
        run = Run(candidate_run_id=marker, processing_job_id=job.id, floor_plan_id=drawing.id, floor_plan_page_id=page.id, source_artifact_id=picture.id,
            provider=first.provider, candidate_sha256=sha256(text.encode()).hexdigest(), candidate_json=text)
        db.add_all([run, PageScaleSetting(floor_plan_page_id=page.id, pixels_per_meter=20, reference_width_pixels=400, reference_height_pixels=300,
            evidence_notes='Synthetic scale.', reviewed_by_user_id=fixture.ids['designer'])]); db.flush()
        text = json.dumps(dict(candidate_run_id=marker, walls=[], rooms=[], observed_wiring=[], generated_wiring=[],
            symbols=[dict(id='manual-symbol-0001', disposition='added', symbol_legend_id=panel_legend, center=dict(x=300, y=200), panel_name='LP')]))
        db.add(Review(interpretation_run_id=run.id, revision_number=1, reviewed_by_user_id=fixture.ids['designer'], review_complete=False, approved_for_layout=False,
            review_sha256=sha256(text.encode()).hexdigest(), review_json=text))
        made = dict(floor=floor.id, plan=drawing.id, page=page.id, job=job.id, run=run.id, source=source.id, picture=picture.id)
        db.commit()
    try:
        yield made
    finally:
        with Session(fixture.engine) as db:
            for model, field, key in ((Review, 'interpretation_run_id', 'run'), (Run, 'id', 'run'), (PlanMeasurementSetting, 'floor_plan_id', 'plan'), (PageScaleSetting, 'floor_plan_page_id', 'page'), (FloorElevationSetting, 'project_floor_id', 'floor'),
                    (ProcessingArtifact, 'id', 'picture'), (ProcessingJob, 'id', 'job'), (FloorPlanPage, 'id', 'page'), (FloorPlanSource, 'id', 'source'), (FloorPlan, 'id', 'plan'), (ProjectFloor, 'id', 'floor')):
                db.execute(delete(model).where(getattr(model, field) == made[key]))
            db.commit()


def test_a_homerun_to_another_floor_from_choosing_the_panel_to_the_saved_plan():
    import tests.test_plan_interpretation_api as fixtures
    from app.models import FloorElevationSetting, FloorPlanInterpretationReview as Review, PageScaleSetting, PlanMeasurementSetting, SymbolLegend
    fixture = fixtures.PlanInterpretationApiTests
    fixture.setUpClass()
    legends = []
    try:
        with Session(fixture.engine) as db:
            rows = [SymbolLegend(class_id=number, name=name, is_active=True) for number, name in ((910, 'Panelboard'), (911, 'Homerun direct to panelboard'))]
            db.add_all(rows); db.flush(); legends = [row.id for row in rows]
            db.execute(update(PageScaleSetting).where(PageScaleSetting.floor_plan_page_id == fixture.ids['page']).values(pixels_per_meter=20))
            db.execute(delete(FloorElevationSetting).where(FloorElevationSetting.project_floor_id == fixture.ids['floor'])); db.commit()
        with second_floor(fixture, legends[0]) as below:
            case = fixture(); case.setUp()
            root = f'/api/floor-plans/{fixture.ids["floor_plan"]}/interpretation'
            case._login('other')
            assert fixture.client.get(f'{root}/other-floors').status_code == 404
            assert fixture.client.put(f'{root}/floor-height', json=dict(other_floor_plan_id=below['plan'], difference_meters=3)).status_code == 404
            case._login()
            found = fixture.client.get(f'{root}/other-floors').json()
            other, = found['plans']
            assert other['floor_name'] == 'Basement' and other['height_difference_meters'] is None
            assert other['panels'] == [dict(id='manual-symbol-0001', name='LP', center=dict(x=300, y=200))]
            link = dict(center=dict(x=40, y=100), floor_plan_id=other['floor_plan_id'], floor_plan_page_id=other['floor_plan_page_id'], panel_id='manual-symbol-0001', other_center=dict(x=100, y=200))
            payload = case._review_payload(complete=False, approved=False)
            mark = dict(id='manual-symbol-0002', disposition='added', symbol_legend_id=legends[1], center=dict(x=200, y=100))
            payload.update(walls=[], rooms=[], symbols=[dict(symbol, disposition='rejected') for symbol in payload['symbols']]+[dict(mark, homerun_other_floor=link)])
            answer = fixture.client.post(f'{root}/homerun-routes', json={key: payload[key] for key in ('candidate_run_id', 'walls', 'rooms', 'symbols')})
            assert answer.status_code == 200, answer.text
            route, = answer.json()['routes']
            assert (route['target_kind'], route['target_id']) == ('other_floor', mark['id']) and route['points'][-1] == link['center']
            clean = {key: value for key, value in route.items() if value is not None}
            done = dict(clean, disposition='accepted', installation_method='concealed_in_ceiling', place_assumed=True)
            done.pop('assignment_state')

            def planning(wire, symbols=payload['symbols']):
                reply = fixture.client.post(f'/api/projects/{fixture.ids["project"]}/bom/preview?floor_plan_id={fixture.ids["floor_plan"]}&processing_job_id={fixture.ids["job"]}',
                    json=dict(payload, symbols=symbols, generated_wiring=[wire]))
                assert reply.status_code == 200, reply.text
                return reply.json()['planning']
            conduit = lambda result: next(row for row in result['items'] if row.get('material_kind') == 'conduit')
            # Nobody typed the height between the floors: it asks, and there is no price.
            assert planning(done)['other_floors'][0]['state'] == 'ceiling'  # Neither plan has a ceiling height yet.
            with Session(fixture.engine) as db:
                for plan_id in (below['plan'], fixture.ids['floor_plan']):
                    db.add(PlanMeasurementSetting(floor_plan_id=plan_id, revision=1, request_id=str(uuid4()), actor_user_id=fixture.ids['designer'],
                        document=dict(settings=dict(height_mode='automatic', floor_to_ceiling_height_meters=3))))
                db.commit()
            before = planning(done)
            assert before['other_floors'][0]['state'] == 'height' and before['other_floors'][0]['panel_name'] == 'LP'
            assert conduit(before)['unit'] == 'source pixel' and conduit(before)['line_total'] is None
            assert planning(clean)['waiting_homeruns']['incomplete']
            assert fixture.client.put(f'{root}/floor-height', json=dict(other_floor_plan_id=below['plan'], difference_meters=3.2)).status_code == 204
            assert fixture.client.get(f'{root}/other-floors').json()['plans'][0]['height_difference_meters'] == pytest.approx(3.2)
            with Session(fixture.engine) as db:
                heights = {row.project_floor_id: float(row.elevation_meters) for row in db.scalars(select(FloorElevationSetting))}
                assert (heights[below['floor']], heights[fixture.ids['floor']]) == (0, 3.2)
            after = planning(done)
            shown, = after['other_floors']
            assert (shown['state'], shown['floor_id'], shown['processing_job_id']) == ('ok', below['floor'], below['job'])
            assert shown['there_meters'] > 10 and shown['between_meters']+shown['there_meters']+8 == pytest.approx(float(conduit(after)['horizontal_meters']+conduit(after)['vertical_meters']))
            # Not accepted yet: the card can already say it, and the end of a wire moved elsewhere counts for nothing.
            assert planning(clean)['other_floors'] == after['other_floors']
            astray = planning(dict(done, disposition='corrected', points=[*done['points'][:-1], dict(x=60, y=100)]))
            assert astray['other_floors'][0]['state'] == 'end' and conduit(astray)['unit'] == 'source pixel'
            # 160 px here and 200 px there at 20 px to the metre; the floors are 3.2 m apart, and the panel hangs below its ceiling.
            row = conduit(after)
            assert row['horizontal_meters'] == pytest.approx(18) and row['vertical_meters'] > 3.2 and row['unit'] != 'source pixel'
            gone = [*payload['symbols'][:-1], dict(mark, homerun_other_floor=dict(link, panel_id='manual-symbol-0009'))]
            assert planning(done, gone)['other_floors'][0]['state'] == 'panel'
            foreign = [*payload['symbols'][:-1], dict(mark, homerun_other_floor=dict(link, floor_plan_id=fixture.ids['floor_plan'], floor_plan_page_id=fixture.ids['page']))]
            assert planning(done, foreign)['other_floors'][0]['state'] == 'panel'  # Its own floor is not another floor.
            # A place outside the page is refused. The saved plan keeps the way as it was.
            outside = [*payload['symbols'][:-1], dict(mark, homerun_other_floor=dict(link, center=dict(x=9000, y=1)))]
            assert fixture.client.post(f'{root}/reviews', json=dict(payload, symbols=outside)).status_code == 422
            saved = fixture.client.post(f'{root}/reviews', json=dict(payload, generated_wiring=[done]))
            assert saved.status_code == 201, saved.text
            assert saved.json()['review']['symbols'][-1]['homerun_other_floor'] == link
            with Session(fixture.engine) as db:
                review = db.scalars(select(Review).where(Review.interpretation_run_id == fixture.ids['run']).order_by(Review.revision_number.desc())).first()
                way, = json.loads(review.review_json)['other_floor_ways']
                assert way['points'] == [dict(x=100, y=200), dict(x=300, y=200)] and way['panel']['panel_name'] == 'LP'
                # The Admin and the Client see where the wires leave this floor, and only the name of the other one.
                kept, project_id = json.loads(review.review_json), fixture.ids['project']
                assert passages(db, kept, project_id) == [dict(x=40, y=100, floor_name='Basement')]
                assert 'homerun_other_floor' not in json.dumps(geometry_document(kept))
                assert passages(db, kept, project_id+1)[0]['floor_name'] is None  # Never a name from another project.
                assert passages(db, dict(kept, generated_wiring=[dict(done, disposition='rejected')]), project_id) == []
                db.execute(delete(Review).where(Review.interpretation_run_id == below['run'])); db.commit()
            bom = f'/api/projects/{fixture.ids["project"]}/bom?floor_plan_id={fixture.ids["floor_plan"]}&processing_job_id={fixture.ids["job"]}'
            assert conduit(fixture.client.get(bom).json()['planning'])['quantity'] == row['quantity']
            # The plan with the panel does not count this wire as well.
            there = fixture.client.get(f'/api/projects/{fixture.ids["project"]}/bom?floor_plan_id={below["plan"]}&processing_job_id={below["job"]}').json()['planning']
            assert not any(item.get('kind') == 'path' and item.get('origin') == 'generated' for item in there['items'])
    finally:
        with fixture.engine.begin() as connection:
            connection.exec_driver_sql('DELETE FROM plan_measurement_settings WHERE floor_plan_id=%s', (fixture.ids['floor_plan'],))
        fixture().setUp()
        with fixture.engine.begin() as connection:
            for identity in legends:
                connection.exec_driver_sql('DELETE FROM symbol_legends WHERE id=%s', (identity,))
        fixture.tearDownClass()
