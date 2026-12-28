from copy import deepcopy
from uuid import uuid4
import json
from pathlib import Path
import pytest
from sqlalchemy.orm import Session
from app.geometry.device_mounting import resolved_mounting,connection_height
from app.geometry.observed_connections import observed_connection_routes
from app.geometry.route_measurement import measure_metric_network
from app.services.draft_takeoff import document_takeoff


@pytest.mark.parametrize('name,height',[('Convenience outlet',.3),('Wall switch',1.2)])
def test_ved_center_defaults_drop_height_and_terminal_offset(name,height):
    original=dict(id='symbol-0001',class_name=name,class_id=1,disposition='accepted')
    symbol=resolved_mounting(original)
    assert symbol['mounting_reference']=='device_center'
    assert connection_height(symbol)==height
    wire=dict(id='segment-0001',disposition='accepted',elevation_meters=3,points=[dict(x=0,y=0),dict(x=100,y=0)],
        device_attachments=[dict(symbol_id=symbol['id'],point_index=0)])
    source=dict(symbols=[symbol],observed_wiring=[wire])
    row=document_takeoff(source,scale=10,floor_elevation=0)[1]
    assert row['vertical_meters']==pytest.approx(3-height)
    assert float(row['quantity'])==pytest.approx(10+3-height)
    symbol['terminal_offset_meters']=.1
    offset=document_takeoff(source,scale=10,floor_elevation=0)[1]
    assert offset['vertical_meters']==pytest.approx(3-height-.1)
    routes,_,_=observed_connection_routes([wire],{symbol['id']:symbol},{symbol['id']:'manual:1'},floor_id=1,floor_elevation=0,scale=10,provenance='synthetic')
    edges=[dict(start=dict(floor_id=1,**{k:a[k] for k in ('x','y','elevation_meters')}),end=dict(floor_id=1,**{k:b[k] for k in ('x','y','elevation_meters')})) for r in routes for a,b in zip(r['points'],r['points'][1:])]
    assert measure_metric_network(edges).physical_meters==pytest.approx(float(offset['quantity']))
    assert original==dict(id='symbol-0001',class_name=name,class_id=1,disposition='accepted')


def test_existing_heights_and_references_are_not_silently_reinterpreted():
    saved=dict(class_name='Outlet',class_id=1,mounting_height_meters=.3,mounting_reference='device_center',mounting_height_source='ved_default')
    assert resolved_mounting(saved,defaults={'outlet':.4,'switch':1.3})==saved
    assert resolved_mounting(dict(class_name='Outlet',class_id=1),defaults={'outlet':.4,'switch':1.3})['mounting_height_meters']==.4
    for reference in (None,'box_bottom','connection_terminal','legacy_unspecified'):
        symbol=dict(class_name='Outlet',mounting_height_meters=.75,mounting_reference=reference)
        assert resolved_mounting(symbol)==symbol
    assert 'mounting_height_meters' not in resolved_mounting(dict(class_name='Data outlet'))
    assert 'mounting_height_meters' not in resolved_mounting(dict(class_name='Distribution panel'))
    assert 'mounting_height_meters' not in resolved_mounting(dict(class_name='Outlet',disposition='rejected'))


def test_shared_v7_reference_fixture_round_trips_and_rejects_inconsistent_offset():
    from app.geometry.canonical import canonical_geometry_from_dict,CanonicalGeometryError
    from app.geometry.canonical_extension import canonical_extension_from_dict
    root=Path(__file__).resolve().parents[2]/'fixtures'
    base=canonical_geometry_from_dict(json.loads((root/'canonical_geometry_v1.json').read_text()))
    document=json.loads((root/'canonical_extension_v7_mounting.json').read_text())
    assert canonical_extension_from_dict(document,base).to_dict()==document
    bad=deepcopy(document);bad['symbol_details'][0]['installation']['elevation_meters']+=.1
    with pytest.raises(CanonicalGeometryError):canonical_extension_from_dict(bad,base)
    bad=deepcopy(document);bad['extension_schema_version']=6
    with pytest.raises(CanonicalGeometryError):canonical_extension_from_dict(bad,base)


@pytest.mark.parametrize('override',[None,.8])
def test_default_reference_and_offset_survive_review_canonical_save_reload(override):
    import tests.test_plan_interpretation_api as fixtures
    from app.models import SymbolLegend
    fixture=fixtures.PlanInterpretationApiTests
    fixture.setUpClass()
    try:
        case=fixture();case.setUp();case._login()
        with Session(fixture.engine) as db:
            db.get(SymbolLegend,fixture.ids['legend']).name='Synthetic testing only convenience outlet'
            db.commit()
        payload=case._review_payload()
        symbol=payload['symbols'][0]
        if override is not None:symbol['mounting_height_meters']=override
        symbol['terminal_offset_meters']=.1
        anchor=deepcopy(symbol['center'])
        payload['observed_wiring']=[dict(id='manual-wiring-0001',disposition='added',completeness='complete',elevation_meters=3,
            points=[anchor,dict(x=anchor['x']+30,y=anchor['y'])],device_attachments=[dict(symbol_id=symbol['id'],point_index=0)])]
        root=f'/api/floor-plans/{fixture.ids["floor_plan"]}/interpretation'
        saved=fixture.client.post(root+'/reviews',json=payload)
        assert saved.status_code==201,saved.text
        reviewed=saved.json()['review']['symbols'][0]
        height=.3 if override is None else override
        reference='device_center' if override is None else 'legacy_unspecified'
        assert reviewed['mounting_height_meters']==height
        assert reviewed.get('mounting_reference')==('device_center' if override is None else None)
        assert fixture.client.get(root).json()['review']['symbols'][0]==reviewed
        layoutroot=f'/api/projects/{fixture.ids["project"]}/floors/{fixture.ids["floor"]}'
        canonical=fixture.client.post(layoutroot+f'/floor-plans/{fixture.ids["floor_plan"]}/interpretation/layout',json=dict(
            candidate_run_id=fixture.candidate.provenance.candidate_run_id,review_revision_number=1,expected_layout_version_number=None,idempotency_key=str(uuid4())))
        assert canonical.status_code==201,canonical.text
        result=canonical.json()
        assert result['extension']['extension_schema_version']==7
        installation=result['extension']['symbol_details'][0]['installation']
        assert installation==dict(elevation_meters=round(height+.1,9),wall_id=None,mounting_reference=reference,mounting_elevation_meters=height,terminal_offset_meters=.1)
        reloaded=fixture.client.get(layoutroot+'/layouts').json()
        assert reloaded['geometry']==result['geometry'] and reloaded['extension']==result['extension']
    finally:
        fixture.tearDownClass()


def test_a_panel_without_a_typed_height_uses_the_admin_setting_as_an_estimate():
    panel=dict(id='panel-1',class_name='Lighting panelboard',class_id=1,disposition='accepted')
    wire=dict(id='segment-0001',disposition='accepted',height_above_floor_meters=3,points=[dict(x=0,y=0),dict(x=100,y=0)],
        device_attachments=[dict(symbol_id='panel-1',point_index=0)])
    counted=lambda heights=None,**typed:document_takeoff(dict(symbols=[dict(panel,**typed)],observed_wiring=[wire]),scale=10,mounting_defaults=heights)[1]
    row=counted(dict(panel=1.5))
    assert (row['vertical_meters'],row['panel_height_assumed'],row['estimated'])==(1.5,True,True)
    # The height that a Designer typed wins, and is no estimate.
    row=counted(dict(panel=1.5),mounting_height_meters=2,mounting_height_source='designer')
    assert (row['vertical_meters'],row['panel_height_assumed'],row['estimated'])==(1,False,False)
    # A saved version without a height stays as it was counted: the rise is still missing.
    row=counted(dict(outlet=.3,switch=1.2))
    assert row['vertical_meters']==0 and row['missing_vertical_inputs'] and not row['estimated']
    for name in ('Homerun direct to panelboard','Fire alarm panelboard','Data panelboard'):
        assert 'mounting_height_meters' not in resolved_mounting(dict(class_name=name,class_id=1),defaults=dict(panel=1.5))


def test_the_budget_estimate_uses_the_same_panel_height():
    route=dict(id='manual-route-0001',disposition='accepted',assignment_state='unresolved',source_device_id='mark',target_id='panel-1',target_kind='device',
        points=[dict(x=0,y=0),dict(x=100,y=0)],installation_method='concealed_in_ceiling')
    plan=dict(symbols=[dict(id='mark',class_name='Homerun direct to panelboard'),dict(id='panel-1',class_name='Panelboard')],observed_wiring=[],generated_wiring=[route])
    counted=lambda heights:next(r for r in document_takeoff(plan,scale=10,service_height_above_floor=3,mounting_defaults=heights,assume_connections=True) if r['kind']=='path')
    assert counted(dict(panel=1.5))['vertical_meters']==pytest.approx(1.5)
    # Saved versions from before the setting were counted with 1.8 m.
    assert counted(dict(outlet=.3))['vertical_meters']==pytest.approx(1.2)


def test_an_assumed_place_is_marked_and_ends_with_an_answer():
    from app.schemas.plan_interpretation import PlanGeneratedWiringReview
    from app.services.bom_display import grouped_rows
    wire=dict(id='manual-route-0001',disposition='accepted',algorithm='astar',source_device_id='manual-symbol-0002',target_id='manual-symbol-0001',
        target_kind='device',points=[dict(x=0,y=0),dict(x=100,y=0)],completeness='partial',installation_method='concealed_in_ceiling')
    shape=lambda **change:PlanGeneratedWiringReview.model_validate(dict(wire,**change)).model_dump()
    assert shape(place_assumed=True)['place_assumed'] is True
    assert 'place_assumed' not in shape() and 'place_assumed' not in shape(place_assumed=True,installation_method='concealed_under_floor')
    row=lambda **change:document_takeoff(dict(symbols=[],generated_wiring=[shape(**change)]),scale=10)[0]
    assert (row(place_assumed=True)['place_assumed'],row(place_assumed=True)['estimated'],row()['estimated'])==(True,True,False)
    sure,guess=(dict(r,estimated=True,material_kind='wire',line_total=None) for r in (row(),row(place_assumed=True)))
    [group]=grouped_rows([sure,dict(guess,path_id='other',path_ids=['other'])])
    assert group['components'][0]['place_assumed'] is True


def test_saving_writes_the_panel_height_and_an_older_version_keeps_its_amounts(monkeypatch):
    import tests.test_plan_interpretation_api as fixtures
    from app.models import SymbolLegend
    from app.models import FloorPlanInterpretationReview,User
    from app.services import draft_bom_service,shared_conduits
    from app.services.approved_bom_publication import capture_plan
    kept={'1':[dict(nominal_inches=.5,max_wires=3)]}
    monkeypatch.setattr(shared_conduits,'rules_to_keep',lambda document,pairs:kept)
    fixture=fixtures.PlanInterpretationApiTests
    fixture.setUpClass()
    try:
        case=fixture();case.setUp();case._login()
        with Session(fixture.engine) as db:
            db.get(SymbolLegend,fixture.ids['legend']).name='Synthetic testing only panelboard'
            db.commit()
        payload=case._review_payload()
        root=f'/api/floor-plans/{fixture.ids["floor_plan"]}/interpretation'
        saved=fixture.client.post(root+'/reviews',json=payload)
        assert saved.status_code==201,saved.text
        symbol=saved.json()['review']['symbols'][0]
        assert (symbol['mounting_height_meters'],symbol['mounting_height_source'])==(1.8,'ved_default')
        assert saved.json()['routing_context']['mounting_defaults']['panel']==1.8
        tables=[];share=shared_conduits.share_conduits
        monkeypatch.setattr(shared_conduits,'share_conduits',lambda rows,pairs,catalog,table:tables.append(table(fixture.ids['floor_plan'])) or share(rows,pairs,catalog,table))
        seen=[];count=draft_bom_service.document_takeoff
        monkeypatch.setattr(draft_bom_service,'document_takeoff',lambda *a,**k:seen.append(k['mounting_defaults']) or count(*a,**k))
        bom=f'/api/projects/{fixture.ids["project"]}/bom'
        assert fixture.client.get(bom).status_code==200
        preview=fixture.client.post(bom+f'/preview?floor_plan_id={fixture.ids["floor_plan"]}&processing_job_id={saved.json()["processing_job_id"]}',json=dict(payload,expected_revision_number=1,review_complete=False,approved_for_layout=False,dataset_approval=None))
        assert preview.status_code==200,preview.text
        # The Admin approves the saved version, so the Client's cost is counted like that version, not like a new one.
        with Session(fixture.engine) as db:
            review=db.query(FloorPlanInterpretationReview).order_by(FloorPlanInterpretationReview.id.desc()).first()
            assert json.loads(review.review_json)['conduit_fill']==kept
            capture_plan(db,db.get(User,fixture.ids['admin']),fixture.ids['project'],review.id)
        assert ['panel' in heights for heights in seen]==[False,True,False]
        assert tables==[kept,{},kept]
    finally:
        fixture.tearDownClass()
