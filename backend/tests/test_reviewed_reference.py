"""Reanalysis must not relabel a human reference as fresh AI/approved training."""
from copy import deepcopy
from types import SimpleNamespace as NS

from app.ai.floor_plan_interpretation.candidate import PixelPoint
from app.ai.floor_plan_interpretation.reviewed_reference import (
    has_manual_wiring_replacement, inherit_manual_reference,
)
from app.routing.draft_wiring import generate_draft_wiring


def candidate(source='a', region=(0, 0, 400, 300)):
    return NS(provenance=NS(source_sha256=source), payload=NS(
        source_plane={'width_pixels':400, 'height_pixels':300},
        regions=[NS(kind='plan_region', bounds=region)],
        walls=NS(items=[NS(id='wall-0007', start=PixelPoint(x=10,y=10),
                          end=PixelPoint(x=100,y=10))]),
        observed_routes=NS(segments=[NS(id='segment-0009', line_style='solid',
            points=[PixelPoint(x=20,y=20),PixelPoint(x=20,y=80)])])))


def reference():
    return dict(observed_wiring=[
        dict(id='segment-0001', disposition='rejected', points=[{'x':1,'y':1},{'x':2,'y':1}]),
        dict(id='manual-wiring-0001', disposition='added', completeness='partial',
             points=[{'x':20.123,'y':30.456},{'x':100.789,'y':30.456}],
             installation_method='concealed_in_ceiling', elevation_meters=None)],
        generated_wiring=[dict(id='manual-route-0001',disposition='rejected')],
        walls=[dict(id='wall-0001',disposition='rejected'),dict(id='manual-wall-0001',
            disposition='added', start={'x':10.1,'y':10.2},end={'x':10.1,'y':100.2})],
        review_complete=True, approved_for_layout=True, dataset_approval={'decision':'approved'})


def test_reanalysis_keeps_exact_manual_vectors_and_maps_only_new_candidate_tombstones():
    document=reference(); before=deepcopy(document)
    carried=inherit_manual_reference(candidate(),candidate(),document)
    assert carried['observed_wiring'][0]['id']=='segment-0009'
    assert carried['observed_wiring'][0]['disposition']=='rejected'
    assert carried['observed_wiring'][1]==document['observed_wiring'][1]
    assert carried['walls'][0]['id']=='wall-0007'
    assert carried['walls'][1]==document['walls'][1]
    assert carried['generated_wiring']==[]
    assert not {'review_complete','approved_for_layout','dataset_approval'} & carried.keys()
    carried['walls'][1]['start']['x']=12
    assert document==before


def test_changed_hash_plane_or_region_never_inherits_reference():
    assert inherit_manual_reference(candidate('b'),candidate(),reference())=={}
    altered=candidate(); altered.payload.source_plane['width_pixels']=401
    assert inherit_manual_reference(altered,candidate(),reference())=={}
    assert inherit_manual_reference(candidate(region=(0,0,200,300)),candidate(),reference())=={}


def test_partial_manual_edit_does_not_suppress_unreviewed_wiring_or_walls():
    document=reference()
    document['observed_wiring'][0]['disposition']='unresolved'
    document['walls'][0]['disposition']='accepted'
    assert not has_manual_wiring_replacement(document)
    assert inherit_manual_reference(candidate(),candidate(),document)=={}
    document=reference(); document['generated_wiring'][0]['disposition']='corrected'
    assert not has_manual_wiring_replacement(document)


def test_deleted_manual_references_do_not_reappear_and_router_does_not_reconnect_branches():
    document=reference()
    generated,notes=generate_draft_wiring(candidate(),document)
    assert generated==document['generated_wiring']
    assert 'replaces automatic' in notes[0]
    document['observed_wiring'][1]['disposition']='rejected'
    carried=inherit_manual_reference(candidate(),candidate(),document)
    assert carried['observed_wiring'][1]['disposition']=='rejected'
    assert generate_draft_wiring(candidate(),carried)[0]==[]


def test_ordinary_manual_only_drawing_keeps_automatic_routing_enabled():
    document=reference()
    document['observed_wiring']=document['observed_wiring'][1:]
    document['generated_wiring']=[]
    assert not has_manual_wiring_replacement(document)


def test_reanalysis_preserves_explicit_shared_junctions_without_crossing_approval():
    import json
    from pathlib import Path
    from app.ai.floor_plan_interpretation.candidate import FloorPlanInterpretationPayload
    from app.ai.floor_plan_interpretation.reviewed_reference import inherit_review_draft
    from app.geometry.wire_network import wire_networks
    raw=json.loads((Path(__file__).resolve().parents[2]/'fixtures/floor_plan_interpretation_candidate_v1.json').read_text())
    old=NS(provenance=NS(source_sha256='same'),payload=FloorPlanInterpretationPayload.model_validate(raw))
    document=dict(symbols=[],walls=[],rooms=[],observed_wiring=[
        dict(id='manual-wiring-0001',disposition='corrected',completeness='partial',elevation_meters=None,circuit_id='C1',
             points=[dict(x=10,y=10),dict(x=50,y=10)],junction_attachments=[dict(junction_id='junction-0001',point_index=1)]),
        dict(id='manual-wiring-0002',disposition='corrected',completeness='partial',elevation_meters=None,circuit_id='C1',
             points=[dict(x=50,y=10),dict(x=50,y=80)],junction_attachments=[dict(junction_id='junction-0001',point_index=0)])])
    before=deepcopy(document)
    carried=inherit_review_draft(old,old,document)
    wires=[w for w in carried['observed_wiring'] if w.get('junction_attachments')]
    assert wires==document['observed_wiring']
    assert len(set(wire_networks(wires).values()))==1
    assert 'approved_for_layout' not in carried and 'dataset_approval' not in carried
    assert document==before


def test_reanalysis_keeps_doors_and_windows_with_their_wall():
    import json
    from pathlib import Path
    from app.ai.floor_plan_interpretation.candidate import FloorPlanInterpretationPayload
    from app.ai.floor_plan_interpretation.reviewed_reference import inherit_review_draft
    raw=json.loads((Path(__file__).resolve().parents[2]/'fixtures/floor_plan_interpretation_candidate_v1.json').read_text())
    def scan(payload): return NS(provenance=NS(source_sha256='same'),payload=FloorPlanInterpretationPayload.model_validate(payload))
    old=scan(raw); found=raw['openings']['items'][0]; wall=raw['walls']['items'][0]
    ends=[wall['start'],wall['end']]
    row=dict(kind='door',points=ends,swing='end_left')
    document=dict(symbols=[],rooms=[],observed_wiring=[],
        walls=[dict(id=wall['id'],disposition='accepted',start=wall['start'],end=wall['end'])],openings=[
        dict(id='manual-opening-0004',disposition='added',**row),
        dict(id=found['id'],disposition='corrected',**row)])
    same=inherit_review_draft(old,old,document)
    assert same['openings']==document['openings']
    assert next(w for w in same['walls'] if w['id']==wall['id'])['disposition']=='accepted'
    # The next scan does not find that door: the answer of the designer stays, as one drawn by hand.
    new=json.loads(json.dumps(raw)); new['openings']={**raw['openings'],'state':'empty','items':[]}
    carried=inherit_review_draft(scan(new),old,document)['openings']
    assert [o['id'] for o in carried]==['manual-opening-0004','manual-opening-0005']
    # A suggestion without an answer comes from the new scan, not from the old draft.
    document['openings'][1]['disposition']='unresolved'
    assert len(inherit_review_draft(old,old,document)['openings'])==1
    assert 'openings' not in inherit_review_draft(old,old,{**document,'openings':[]})


def test_reanalysis_keeps_furniture_where_it_stands():
    import json
    from pathlib import Path
    from app.ai.floor_plan_interpretation.candidate import FloorPlanInterpretationPayload
    from app.ai.floor_plan_interpretation.reviewed_reference import inherit_review_draft
    raw=json.loads((Path(__file__).resolve().parents[2]/'fixtures/floor_plan_interpretation_candidate_v1.json').read_text())
    def scan(source='same'): return NS(provenance=NS(source_sha256=source),payload=FloorPlanInterpretationPayload.model_validate(raw))
    placed=[dict(id='furniture-0001',kind='sofa',center=dict(x=30.5,y=40),turn_degrees=90,source='manual'),
        dict(id='furniture-0004',kind='rug',center=dict(x=60,y=40),turn_degrees=0,size_meters=[3,2,.015],source='detected')]
    document=dict(walls=[],rooms=[],symbols=[],observed_wiring=[],furniture=placed)
    carried=inherit_review_draft(scan(),scan(),document)['furniture']
    assert carried==placed and carried[0] is not placed[0]
    assert 'furniture' not in inherit_review_draft(scan(),scan(),{**document,'furniture':[]})
    assert inherit_review_draft(scan('another drawing'),scan(),document)=={}


def test_reanalysis_keeps_suggested_devices_under_numbers_of_their_own():
    import json
    from pathlib import Path
    from app.ai.floor_plan_interpretation.candidate import FloorPlanInterpretationPayload
    from app.ai.floor_plan_interpretation.reviewed_reference import inherit_review_draft
    raw=json.loads((Path(__file__).resolve().parents[2]/'fixtures/floor_plan_interpretation_candidate_v1.json').read_text())
    old=NS(provenance=NS(source_sha256='same'),payload=FloorPlanInterpretationPayload.model_validate(raw))
    found=raw['symbols']['items'][0]
    def suggested(number): return dict(id=f'manual-symbol-{number:04d}',disposition='unresolved',center=dict(x=30,y=40),
        symbol_legend_id=3,rule=dict(version=1,id='made-up',description='Made up',source='Test',status='reference'))
    document=dict(walls=[],rooms=[],observed_wiring=[],proposed_symbols=[suggested(3),suggested(5)],symbols=[
        dict(id='manual-symbol-0002',disposition='added',center=dict(x=20,y=20),symbol_legend_id=3),
        # The new scan shows nothing where this one was moved to, so it gets the next number of the manual ones.
        dict(id=found['id'],disposition='corrected',center=dict(x=1,y=1),symbol_legend_id=3)])
    new=NS(provenance=NS(source_sha256='same'),payload=NS(**{**old.payload.__dict__,'symbols':NS(items=[
        item for item in old.payload.symbols.items if item.id!=found['id']])}))
    carried=inherit_review_draft(new,old,document)
    ids=[row['id'] for row in carried['symbols']+carried['proposed_symbols']]
    assert len(ids)==len(set(ids)) and 'manual-symbol-0003' in {row['id'] for row in carried['symbols']}
    assert [{**row,'id':None} for row in carried['proposed_symbols']]==[{**row,'id':None} for row in document['proposed_symbols']]
