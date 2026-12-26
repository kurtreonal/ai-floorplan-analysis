from copy import deepcopy
import cv2
import numpy as np
import pytest
from tests.test_automatic_wiring import example
from app.ai.floor_plan_interpretation.wiring_recovery import recover_wiring, RecoveryLimits


def curved():
    image,payload=example();image[:]=255
    cv2.polylines(image,[np.array([(68,100),(100,100),(120,120),(120,150),(200,150),(220,130),(220,100),(252,100)])],False,(0,0,0),2)
    return image,payload


def test_local_source_curve_recovers_unique_devices_without_replacing_original_geometry():
    image,payload=curved();before=deepcopy(payload.model_dump())
    result=recover_wiring(payload,image)
    assert result.observed_routes.segments
    assert {d.state for d in result.observed_routes.recovery.devices}=={'observed_recovered'}
    assert result.observed_routes.recovery.passes[0].added_contacts==2
    assert result.observed_routes.recovery.stop_reason=='converged'
    assert payload.model_dump()==before
    assert not result.generated_routes if hasattr(result,'generated_routes') else True
    assert result.walls==payload.walls and result.symbols==payload.symbols


def test_blank_floor_is_not_declared_proof_of_absent_wiring_and_nearby_device_not_connected():
    image,payload=example();image[:]=255
    blank=recover_wiring(payload,image)
    assert not blank.observed_routes.segments
    assert {d.state for d in blank.observed_routes.recovery.devices}=={'no_usable_observed_path'}
    cv2.line(image,(68,100),(230,100),(0,0,0),2)
    result=recover_wiring(payload,image)
    assert not result.observed_routes.connections
    assert result.observed_routes.recovery.stop_reason=='methods_exhausted'


def test_cancellation_retains_window_checkpoint_and_resume_does_not_duplicate_paths():
    image,payload=curved();states=[];calls=0
    def cancel():
        nonlocal calls
        calls+=1
        if calls==4: raise InterruptedError('cancel')
    with pytest.raises(InterruptedError): recover_wiring(payload,image,check=cancel,checkpoint=lambda s:states.append(deepcopy(s)))
    resumed=recover_wiring(payload,image,resume=states[-1])
    completed=recover_wiring(payload,image)
    assert resumed.observed_routes.segments==completed.observed_routes.segments
    assert resumed.observed_routes.connections==completed.observed_routes.connections
    again=recover_wiring(completed,image)
    assert again.observed_routes.segments==completed.observed_routes.segments


def test_resource_limit_is_visible_and_does_not_turn_into_generated_wiring():
    image,payload=example();image[:]=255
    result=recover_wiring(payload,image,limits=RecoveryLimits(maximum_windows=1))
    assert result.observed_routes.recovery.stop_reason=='resource_limit'
    assert all(d.reason=='resource_limit' for d in result.observed_routes.recovery.devices)
    assert not result.observed_routes.segments


def test_failed_alternative_keeps_existing_source_and_reports_failure(monkeypatch):
    from app.ai.floor_plan_interpretation import wiring_recovery
    image,payload=curved()
    def exhausted(*args):raise MemoryError()
    monkeypatch.setattr(wiring_recovery,'local_paths',exhausted)
    result=recover_wiring(payload,image)
    assert not result.observed_routes.segments
    assert sum(p.failed_windows for p in result.observed_routes.recovery.passes)==4


def test_automatic_attachment_rejects_unmarked_crossing_but_keeps_supported_t_and_parallel_gap():
    from app.ai.floor_plan_interpretation.wiring_recovery import _source_attachment
    from app.ai.floor_plan_interpretation.candidate import PixelPoint,ObservedRouteSegment
    image=np.full((200,200,3),255,np.uint8)
    cv2.line(image,(20,100),(180,100),(0,0,0),3)
    cv2.line(image,(100,20),(100,180),(0,0,0),3)
    route=ObservedRouteSegment(id='segment-0001',points=(PixelPoint(x=20,y=100),PixelPoint(x=180,y=100)),
        evidence_refs=('region:region-0001',),ambiguity='ambiguous')
    branch=(PixelPoint(x=100,y=20),PixelPoint(x=100,y=100))
    assert _source_attachment(branch,[route],image) is None
    image[103:]=255
    assert _source_attachment(branch,[route],image) is not None
    separated=(PixelPoint(x=20,y=95),PixelPoint(x=180,y=95))
    assert _source_attachment(separated,[route],image) is None


def test_native_band_duplicates_are_rejected_without_merging_separate_parallel_wires():
    from app.ai.floor_plan_interpretation.wiring_recovery import _duplicate
    from app.ai.floor_plan_interpretation.candidate import PixelPoint,ObservedRouteSegment
    image=np.full((100,160,3),255,np.uint8)
    cv2.line(image,(20,50),(140,50),(0,0,0),1)
    old=ObservedRouteSegment(id='segment-0001',points=(PixelPoint(x=20,y=52),PixelPoint(x=140,y=52)),
        evidence_refs=('region:region-0001',),ambiguity='ambiguous')
    points=(PixelPoint(x=20,y=50),PixelPoint(x=140,y=50))
    assert _duplicate(points,[old],image)  # Unsupported nearby axis is NOT a second conductor.
    cv2.line(image,(20,52),(140,52),(0,0,0),1)
    assert not _duplicate(points,[old],image)  # Distinct dark strokes with a visible white separation.


def joined_trial(t):
    """A path with device contacts on both sides of the place where a new path joins it."""
    from app.ai.floor_plan_interpretation.candidate import ObservedRouteConnection,ObservedRouteSegment,PixelPoint
    from app.ai.floor_plan_interpretation.wiring_recovery import _join_source_trial
    _,payload=example()
    refs=(f'region:{payload.regions[0].id}',);symbol=payload.symbols.items[0]
    point=lambda x,y:PixelPoint(x=x,y=y)
    target=ObservedRouteSegment(id='segment-0001',points=(point(20,40),point(120,40),point(120,80)),evidence_refs=refs,ambiguity='ambiguous')
    contact=lambda n,edge,at:ObservedRouteConnection(id=f'connection-{n:04d}',from_ref='segment:segment-0001',to_ref=f'symbol:{symbol.id}',
        source_edge_index=edge,path_anchor=at,device_anchor=symbol.center,evidence_kind='inline_device',evidence_refs=refs,ambiguity='unambiguous')
    routes=payload.observed_routes.model_copy(update={'state':'partial','failure_reason':None,'segments':(target,),'junctions':(),
        'connections':(contact(1,0,point(30,40)),contact(2,0,point(110,40)),contact(3,1,point(120,70)))})
    branch=ObservedRouteSegment(id='segment-0002',points=(point(70,90),point(70,41)),evidence_refs=refs,ambiguity='ambiguous')
    where=point(20+100*t,40)
    return payload,_join_source_trial(payload.model_copy(update={'observed_routes':routes}),branch,('segment-0001',1,0,t,where))


def test_a_joined_path_keeps_each_device_contact_on_the_part_that_carries_it():
    payload,trial=joined_trial(.5)
    assert len(trial.observed_routes.segments[0].points)==4
    assert [c.source_edge_index for c in trial.observed_routes.connections]==[0,1,2]
    type(payload).model_validate(trial.model_dump())  # This refused the whole scan before.
    # A join at an existing corner adds no vertex, so nothing moves.
    _,trial=joined_trial(0.)
    assert [c.source_edge_index for c in trial.observed_routes.connections]==[0,0,1]


def test_one_path_that_does_not_fit_is_left_out_instead_of_failing_the_scan(monkeypatch):
    from app.ai.floor_plan_interpretation import wiring_recovery
    image,payload=curved();original=wiring_recovery.with_device_contact_evidence
    def refuse(trial,pixels):
        if trial.observed_routes.segments:raise ValueError('synthetic failure')
        return original(trial,pixels)
    monkeypatch.setattr(wiring_recovery,'with_device_contact_evidence',refuse)
    result=recover_wiring(payload,image)
    assert not result.observed_routes.segments and result.symbols==payload.symbols
    assert any(p.failed_windows for p in result.observed_routes.recovery.passes)
