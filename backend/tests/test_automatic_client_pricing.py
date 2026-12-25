"""Client-owned prices apply in one request without catalog registration or review."""
from copy import deepcopy
from decimal import Decimal
from uuid import uuid4
import pytest
from sqlalchemy import select,func
from app.models import Material,MaterialPrice,ProjectPriceVersion,ItemPriceAssignment
from app.services.automatic_client_pricing import parse,compatible
from tests.test_item_pricing import item_schema
from tests.test_project_pricing import project_price_schema,source_schema,estimate_context
from tests.test_routing_api import context


def assumed_conductor_extra(items):
    """Cost added by the assumed 'Conductors per route' default on single-conductor wire.

    The client workbook prices each route once; THHN now takes the default count
    (user decision, 10 Dec 2026), so expected totals add the extra conductors.
    """
    return sum(((Decimal(r['quantity'])-Decimal(r['route_meters']))*Decimal(r['unit_price'])
                for r in items if r.get('conductor_count_assumed')), Decimal(0))
from tests.synthetic_pricing import prepare


def client_file():
    return ('Code,Description,Unit,Unit price,Currency,Units per purchase,Quantity\n'
        'CLIENT-A,ClientBrand duplex outlet 16 A,piece,90,PHP,1,999\n'
        'CLIENT-B,ClientBrand switch 1 gang,piece,60,PHP,1,999\n'
        'CLIENT-C,ClientBrand THHN wire 3.5 mm2,roll,1200,PHP,100,999\n'
        'CLIENT-D,ClientBrand PVC conduit 20 mm,stock,75,PHP,3,999\n').encode()


def upload(client,root,data=None,request_id=None,name='client.csv',**extra):
    return client.post(root+'/client-pricing/automatic',
        files={'file':(name,client_file() if data is None else data,'application/octet-stream')},
        data=dict(request_id=str(request_id or uuid4()),**extra))


@pytest.mark.parametrize('file_format',['csv','xlsx'])
def test_upload_applies_off_catalog_products_without_review_and_reloads_exact_totals(context,file_format):
    import csv
    from tests.test_material_import import workbook
    prepare(context)
    client,_,_,session,layout,*_=context
    root=f'/api/projects/{layout.project_id}'
    # No active VED products at all; the import must stand on its own.
    for material in session.scalars(select(Material)):
        material.is_active=False
    session.commit()
    geometry=deepcopy(layout.geometry_document)
    catalog_prices=[p.unit_price for p in session.scalars(select(MaterialPrice))]
    before_materials=session.scalar(select(func.count()).select_from(Material))
    request_id=uuid4()
    data=client_file() if file_format=='csv' else workbook(list(csv.reader(client_file().decode().splitlines())))
    response=upload(client,root,data,request_id=request_id,name='client.'+file_format)
    assert response.status_code==200,response.text
    assert response.json()['applied']==7 and response.json()['skipped']==[]
    assert upload(client,root,data,request_id=request_id,name='client.'+file_format).json()==response.json()
    assert session.scalar(select(func.count()).select_from(ProjectPriceVersion))==1
    assert session.scalar(select(func.count()).select_from(ItemPriceAssignment))==1
    actual=client.get(root+'/bom').json()['planning']
    assert actual['unpriced_items']==0
    expected=980+assumed_conductor_extra(actual['items'])
    assert expected>980 and Decimal(actual['priced_subtotals']['PHP'])==expected
    groups=actual['display_groups']
    assert sum((Decimal(group['costs'].get('PHP','0')) for group in groups),Decimal(0))==expected
    assert sum(len(group['members']) for group in groups if group['kind']=='device')==3
    assert client.get(root+'/bom').json()['planning']['display_groups']==groups
    assert all(r['price_source']=='client_upload' and r['material_id'] is None for r in actual['items'])
    assert all('ClientBrand' in r['client_product_name'] for r in actual['items'])
    assert all(Decimal(r['quantity'])!=999 for r in actual['items'])
    assert client.get(root+'/bom').json()['planning']['items']==actual['items']
    exported=client.get(root+'/bom.csv')
    assert exported.status_code==200 and 'ClientBrand PVC conduit 20 mm' in exported.text
    assert layout.geometry_document==geometry
    assert session.scalar(select(func.count()).select_from(Material))==before_materials
    assert [p.unit_price for p in session.scalars(select(MaterialPrice))]==catalog_prices
    assert upload(client,root,client_file().replace(b',90,',b',91,'),request_id=request_id).status_code==409


def test_scope_access_and_ambiguous_products_are_not_silently_chosen(context):
    from app.api.dependencies import get_current_user
    prepare(context)
    client,_,_,session,layout,app,other,admin=context
    root=f'/api/projects/{layout.project_id}'
    data=client_file()+b'OTHER,OtherBrand THHN wire 3.5 mm2,meter,11,PHP,1,999\n'
    result=upload(client,root,data,floor_id=layout.project_floor_id)
    assert result.status_code==200,result.text
    assert result.json()['applied']==5  # devices + both conduit rows; no arbitrary cheapest wire.
    assert len(result.json()['skipped'])==2
    assert all('Multiple compatible' in row['reason'] for row in result.json()['skipped'])
    assert upload(client,root,floor_id=layout.project_floor_id+999999).status_code==404
    app.dependency_overrides[get_current_user]=lambda:other
    assert upload(client,root).status_code==404
    app.dependency_overrides[get_current_user]=lambda:admin
    assert upload(client,root).status_code==403


def test_duplicates_invalid_prices_and_missing_conversions_remain_explicit():
    data=client_file()+b'CLIENT-A,ClientBrand duplex outlet 16 A,piece,90,PHP,1,999\n'
    rows=parse(data,'client.csv')['rows']
    assert not rows[0]['excluded'] and rows[-1]['excluded']
    data=client_file()+b'CLIENT-A,ClientBrand duplex outlet 16 A,piece,85,PHP,1,999\n'
    rows=parse(data,'client.csv')['rows']
    assert rows[0]['excluded'] and rows[-1]['excluded']
    for broken in (client_file().replace(b',1200,',b',,').replace(b',100,999',b',,999'),
            client_file().replace(b',1200,',b',=100*12,').replace(b',100,999',b',,999')):
        assert parse(broken,'client.csv')['rows'][2]['excluded']
    assert parse(client_file().replace(b',100,999',b',1e-999999,999'),'client.csv')['rows'][2]['excluded']
    # Client quantities never drive our calculation; do not execute them or
    # reject otherwise literal unit prices merely because that reference is a formula.
    assert not any(row['excluded'] for row in parse(client_file().replace(b',999',b',=2*5'),'client.csv')['rows'])


@pytest.mark.parametrize('source,offered,expected',[
    ('Data outlet CAT6','Duplex power outlet',False),
    ('Data outlet CAT6','Client data outlet CAT5e',False),
    ('Data outlet CAT6','Client data outlet CAT6',True),
    ('Downlight 10 W','Client downlight 15 W',False),
    ('Downlight 10 W','Client downlight 10 W',True)])
def test_automatic_devices_retain_type_and_explicit_ratings(source,offered,expected):
    quote=parse(f'Description,Unit,Unit price,Currency\n{offered},piece,5,PHP\n'.encode(),'client.csv')['rows'][0]
    row=dict(kind='device',item_kind='device',class_id=1,name=source,unit='piece')
    assert compatible(row,quote) is expected


def test_known_specifications_and_missing_measurements_are_preserved(context):
    from app.services.automatic_client_pricing import apply_row
    wire=parse(client_file(),'client.csv')['rows'][2]
    row=dict(kind='path',item_kind='wire',name='THHN wire 2.0 mm2',material_kind='wire',unit='meter')
    assert not compatible(row,wire)
    row.update(name='THHN wire 3.5 mm2',unit='source pixel',quantity=100,pricing_state='scale_required',line_total=None)
    assert compatible(row,wire)
    apply_row(row,wire,dict(price_version_id=1),1)
    assert row['unit_price'] is None and row['line_total'] is None and row['unit']=='source pixel'
    assert Decimal(row['client_unit_price'])==12 and row['client_price_unit']=='meter'
    row.update(unit='meter',missing_vertical_inputs=['missing service elevation'],pricing_state='measurement_incomplete')
    apply_row(row,wire,dict(price_version_id=1),1)
    assert row['line_total']==1200 and Decimal(row['unit_price'])==12
    assert row['pricing_state']=='partial_measurement_priced' and row['missing_vertical_inputs']
    row.update(electrical_assignment_required=True,pricing_state='electrical_assignment_required')
    assert compatible(row,wire)  # A price assignment is not a circuit assignment.
    apply_row(row,wire,dict(price_version_id=1),1)
    assert row['line_total'] is None


def equal_conduit_file():
    return client_file()+b'CLIENT-EMT,OtherBrand EMT conduit 20 mm,meter,25,PHP,1,999\n'


def test_equal_conduit_rates_apply_without_selecting_a_material_and_persist(context):
    prepare(context)
    client,_,_,session,layout,*_=context
    root=f'/api/projects/{layout.project_id}'
    response=upload(client,root,equal_conduit_file())
    assert response.status_code==200,response.text
    assert response.json()['applied']==7 and response.json()['skipped']==[]
    first=client.get(root+'/bom').json()['planning']
    conduits=[r for r in first['items'] if r.get('material_kind')=='conduit']
    assert len(conduits)==2 and all(Decimal(r['unit_price'])==25 for r in conduits)
    assert all(r['client_price_only'] and r['material_id'] is None and len(r['client_product_options'])==2 for r in conduits)
    assert all(r['client_product_name']=='Client conduit rate (2 compatible products)' for r in conduits)
    assert Decimal(first['priced_subtotals']['PHP'])==980+assumed_conductor_extra(first['items'])
    assert client.get(root+'/bom').json()['planning']['items']==first['items']


def test_previously_skipped_equal_rate_conduits_recover_on_read_without_reupload_or_history_mutation(context,monkeypatch):
    from app.services import automatic_client_pricing as service
    prepare(context)
    client,_,_,session,layout,*_=context
    root=f'/api/projects/{layout.project_id}'
    actual_resolver=service.resolve_price
    with monkeypatch.context() as old:
        old.setattr(service,'resolve_price',lambda candidates:candidates[0] if len(candidates)==1 else None)
        response=upload(client,root,equal_conduit_file())
    assert response.status_code==200 and response.json()['applied']==5
    record=session.scalar(select(ProjectPriceVersion))
    batch=session.scalar(select(ItemPriceAssignment))
    old_document,old_assignments=deepcopy(record.document),deepcopy(batch.document)
    reloaded=client.get(root+'/bom').json()['planning']
    assert service.resolve_price is actual_resolver
    assert all(Decimal(r['client_unit_price'])==25 for r in reloaded['items'] if r.get('material_kind')=='conduit')
    session.expire_all()
    assert session.get(ProjectPriceVersion,record.id).document==old_document
    assert session.get(ItemPriceAssignment,batch.id).document==old_assignments
    assert session.scalar(select(func.count()).select_from(ProjectPriceVersion))==1
    assert session.scalar(select(func.count()).select_from(ItemPriceAssignment))==1
    # A route added later inherits the client's equal-rate conduit price by product
    # type (user decision, 10 Dec 2026).
    geometry=deepcopy(layout.geometry_document)
    geometry['routes'].append(dict(id=99,points=deepcopy(geometry['routes'][0]['points'])))
    layout.geometry_document=geometry;session.commit()
    latest=client.get(root+'/bom').json()['planning']
    new=[r for r in latest['items'] if r.get('path_id')=='canonical:99' and r.get('material_kind')=='conduit']
    assert new and all(Decimal(r['client_unit_price'])==25 for r in new)


def test_price_equivalence_requires_exact_rate_currency_and_compatible_specifications():
    from app.services.automatic_client_pricing import resolve_price,apply_row
    quotes=[q for q in parse(equal_conduit_file(),'client.csv')['rows'] if q['family']=='conduit']
    rate=resolve_price(quotes)
    row=dict(kind='path',item_kind='conduit',name='Conduit path',unit='source pixel',quantity=270,
        material_kind='conduit',pricing_state='measurement_incomplete',missing_vertical_inputs=['missing elevation'],line_total=None)
    apply_row(row,rate,dict(price_version_id=1),1)
    assert row['client_unit_price']=='25' and row['unit_price'] is None and row['line_total'] is None
    assert resolve_price([quotes[0],dict(quotes[1],currency='USD')]) is None
    assert resolve_price([quotes[0],dict(quotes[1],unit_price='25.0001')]) is None
    row['name']='PVC conduit 20 mm'
    matching=[q for q in quotes if compatible(row,q)]
    assert len(matching)==1 and not resolve_price(matching).get('price_only')


def test_old_equal_rate_estimate_captures_rate_and_alternatives_without_rewriting_history(estimate_context,monkeypatch):
    from app.services import automatic_client_pricing as service
    ctx,payload,materials=estimate_context
    client,_,_,session,layout,*_=ctx
    root=f'/api/projects/{layout.project_id}'
    materials[1].name='Conduit 20 mm'
    session.commit()
    old=client.post(root+'/estimates',json=payload)
    assert old.status_code==201,old.text
    data=b'Description,Unit,Unit price,Currency,Units per purchase\nClient PVC conduit 20 mm,stock,75,PHP,3\nClient EMT conduit 20 mm,meter,25,PHP,1\n'
    with monkeypatch.context() as legacy:
        legacy.setattr(service,'resolve_price',lambda candidates:candidates[0] if len(candidates)==1 else None)
        result=upload(client,root,data)
    assert result.status_code==200 and result.json()['applied']==0
    fresh=client.post(root+'/estimates',json=payload|dict(request_id=str(uuid4())))
    assert fresh.status_code==201,fresh.text
    captured=[r for r in fresh.json()['items'] if r['material_name'].startswith('Client conduit rate')]
    assert len(captured)==1 and Decimal(captured[0]['captured_unit_price'])==25
    sources=[r for r in fresh.json()['source']['price_sources'] if r.get('price_only')]
    assert len(sources)==1 and len(sources[0]['product_options'])==2
    assert client.get(root+f'/estimates/{old.json()["id"]}').json()==old.json()
    assert client.get(root+f'/estimates/{fresh.json()["id"]}').json()==fresh.json()


def test_latest_automatic_read_fallback_respects_floor_scope(context):
    from app.repositories.project_pricing_repository import latest_automatic,automatic_for_floor
    from app.models import ProjectFloor
    prepare(context)
    client,_,_,session,layout,*_=context
    root=f'/api/projects/{layout.project_id}'
    project_import=upload(client,root,equal_conduit_file()).json()['price_version_id']
    second=ProjectFloor(project_id=layout.project_id,name='Second synthetic floor',sort_order=2)
    session.add(second);session.commit()
    floor_import=upload(client,root,equal_conduit_file(),floor_id=second.id).json()['price_version_id']
    assert latest_automatic(session,layout.project_id).id==floor_import
    assert [v.id for v in automatic_for_floor(session,layout.project_id,second.id)]==[floor_import,project_import]
    assert [v.id for v in automatic_for_floor(session,layout.project_id,layout.project_floor_id)]==[project_import]


def add_outlet(session,layout,number):
    """One more duplex outlet on the saved plan, as after an edit or a new analysis."""
    geometry=deepcopy(layout.geometry_document)
    geometry['symbols'].append(dict(geometry['symbols'][0],id=f'manual:{number}',source_record_id=number,position=dict(x=3,y=2)))
    layout.geometry_document=geometry;session.commit()


def outlets(client,root):
    items=client.get(root+'/bom').json()['planning']['items']
    return [r for r in items if r['kind']=='device' and 'outlet' in r['name'].lower()]


def test_a_device_added_after_the_upload_gets_the_clients_price(context):
    prepare(context)
    client,_,_,session,layout,*_=context
    root=f'/api/projects/{layout.project_id}'
    assert upload(client,root).status_code==200
    known=len(outlets(client,root))
    add_outlet(session,layout,99)
    rows=outlets(client,root)
    assert sum(Decimal(r['quantity']) for r in rows)==known+1
    assert all(Decimal(r['unit_price'])==90 and r['price_source']=='client_upload' for r in rows)
    assert {r['client_product_name'] for r in rows}=={'ClientBrand duplex outlet 16 A'}
    # Reading writes nothing, and uploading the list again changes nothing for them.
    assert session.scalar(select(func.count()).select_from(ProjectPriceVersion))==1
    assert session.scalar(select(func.count()).select_from(ItemPriceAssignment))==1
    assert upload(client,root).status_code==200
    assert [(r['item_key'],r['unit_price'],r['line_total']) for r in outlets(client,root)]==[(r['item_key'],r['unit_price'],r['line_total']) for r in rows]


def test_a_later_device_uses_the_newest_list_that_has_it_and_never_a_guess(context):
    prepare(context)
    client,_,_,session,layout,*_=context
    root=f'/api/projects/{layout.project_id}'
    head=b'Description,Unit,Unit price,Currency\n'
    price=lambda:{Decimal(r['unit_price']) for r in outlets(client,root)}
    assert upload(client,root).status_code==200
    assert upload(client,root,head+b'Other switch 1 gang,piece,70,PHP\n').status_code==200
    add_outlet(session,layout,98)
    assert price()=={Decimal(90)}  # The newest list has no outlet, so the one before it counts.
    two=head+b'Brand A duplex outlet 16 A,piece,80,PHP\nBrand B duplex outlet 16 A,piece,85,PHP\n'
    assert upload(client,root,two).status_code==200
    add_outlet(session,layout,99)
    assert price()=={Decimal(90)}  # Two different prices are no answer, for old and new devices alike.
    assert upload(client,root,head+b'Brand C duplex outlet 16 A,piece,95,PHP\n').status_code==200
    add_outlet(session,layout,100)
    assert price()=={Decimal(95)}


def test_a_later_device_goes_back_to_ved_prices_when_the_client_list_is_removed(context):
    prepare(context)
    client,_,_,session,layout,*_=context
    root=f'/api/projects/{layout.project_id}'
    from app.core.config import get_settings
    own={Decimal(r['unit_price']) for r in outlets(client,root)}
    assert upload(client,root).status_code==200
    add_outlet(session,layout,99)
    assert {Decimal(r['unit_price']) for r in outlets(client,root)}=={Decimal(90)}!=own
    assert client.delete(root+'/client-pricing',headers={'Origin':'http://localhost:5173'}).status_code==200
    assert {Decimal(r['unit_price']) for r in outlets(client,root)}==own


def test_an_estimate_captures_the_clients_price_of_a_later_device(estimate_context):
    ctx,payload,_=estimate_context
    client,_,_,session,layout,*_=ctx
    root=f'/api/projects/{layout.project_id}'
    data=b'Description,Unit,Unit price,Currency\nClientBrand outlet,piece,5,PHP\nClientBrand wall light,piece,5,PHP\n'
    assert upload(client,root,data).json()['applied']==2
    # The list was applied before these devices were on the plan.
    batch=session.scalar(select(ItemPriceAssignment))
    batch.document=dict(batch.document,assignments={});session.commit()
    made=client.post(root+'/estimates',json=payload)
    assert made.status_code==201,made.text
    priced=[r for r in made.json()['items'] if r['material_name'].startswith('ClientBrand')]
    assert len(priced)==2 and all(Decimal(r['captured_unit_price'])==5 for r in priced)


def test_every_price_stays_when_the_same_list_is_uploaded_again(context):
    prepare(context)
    client,_,_,_,layout,*_=context
    root=f'/api/projects/{layout.project_id}'
    def prices():
        planning=client.get(root+'/bom').json()['planning']
        assert planning['unpriced_items']==0 and not [r for r in planning['items'] if r.get('item_price_warning')]
        assert {r['price_source'] for r in planning['items']}=={'client_upload'}
        return [(r['item_key'],r['unit_price'],r['line_total']) for r in planning['items']],planning['priced_subtotals']
    assert upload(client,root).json()['applied']==7
    first=prices()
    for _ in range(2):  # The conduit lost its price from the second upload on.
        again=upload(client,root)
        assert again.status_code==200 and again.json()['applied']==7
        assert prices()==first


@pytest.mark.parametrize('client_list',[False,True])
def test_a_price_set_by_hand_stays_on_every_kind_of_item(context,client_list):
    prepare(context)
    client,_,_,_,layout,*_=context
    root=f'/api/projects/{layout.project_id}'
    if client_list:
        assert upload(client,root).status_code==200
    options=client.get(root+'/client-pricing/item-assignments').json()
    rows=options['items']
    assert {r.get('material_kind') or r['kind'] for r in rows}=={'device','wire','conduit'}
    saved=client.post(root+'/client-pricing/item-assignments/prices',headers={'Origin':'http://localhost:5173'},json=dict(
        request_id=str(uuid4()),expected_version=options['assignment_version'],
        items=[dict(item_key=r['item_key'],unit_price='12.5',currency='PHP') for r in rows]))
    assert saved.status_code in (200,201),saved.text
    after=client.get(root+'/bom').json()['planning']['items']
    assert len(after)==len(rows)
    assert not [r['name'] for r in after if r.get('item_price_warning')]
    assert all(r['price_source']=='manual_override' and Decimal(r['client_unit_price'])==Decimal('12.5') for r in after)


def test_failure_rolls_back_both_quote_and_assignments(context,monkeypatch):
    from sqlalchemy.exc import OperationalError
    from app.services import automatic_client_pricing as service
    prepare(context)
    client,_,_,session,layout,*_=context
    root=f'/api/projects/{layout.project_id}'
    def fail(*args,**kwargs):
        raise OperationalError('private SQL',{},Exception('private password'))
    monkeypatch.setattr(service.assignments,'append',fail)
    result=upload(client,root)
    assert result.status_code==503 and 'private' not in result.text
    assert session.scalar(select(func.count()).select_from(ProjectPriceVersion))==0
    assert session.scalar(select(func.count()).select_from(ItemPriceAssignment))==0


def test_history_is_immutable_and_final_estimate_captures_client_prices(estimate_context):
    ctx,payload,materials=estimate_context
    client,_,_,session,layout,*_=ctx
    root=f'/api/projects/{layout.project_id}'
    materials[1].name='PVC conduit 20 mm'
    materials[2].name='THHN wire 3.5 mm2'
    session.commit()
    old=client.post(root+'/estimates',json=payload)
    assert old.status_code==201,old.text
    # Reuse source types, but quote different client brand/codes and own prices.
    data=('Description,Unit,Unit price,Currency\n'
        'ClientBrand outlet,piece,5,PHP\nClientBrand wall light,piece,5,PHP\n'+''.join(
        f'ClientBrand {m.name},{m.unit},5,PHP\n' for m in materials[1:])).encode()
    imported=upload(client,root,data)
    assert imported.status_code==200,imported.text
    assert imported.json()['applied']>0
    newer=client.post(root+'/estimates',json=payload|{'request_id':str(uuid4())})
    assert newer.status_code==201,newer.text
    assert client.get(root+f'/estimates/{old.json()["id"]}').json()==old.json()
    priced=[item for item in newer.json()['items'] if item['material_name'].startswith('ClientBrand')]
    assert priced and all(Decimal(item['captured_unit_price'])==5 for item in priced)
