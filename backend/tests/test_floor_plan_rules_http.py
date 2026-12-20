"""T2.4a (panel items S16, S17): Client upload rules and the "All" upload of three files.

"All" sends lighting, power and data files for one floor; they are saved together or not
at all. Runs over HTTP inside the rolled-back verification transaction of
``test_role_flow_http``. Storage is the isolated runner's temporary UPLOAD_DIR.
"""
import io
import os
from pathlib import Path
from uuid import uuid4

from PIL import Image

from tests.test_role_flow_http import PASSWORDS, account, flow, ok, sign_in  # noqa: F401  (flow is a fixture)


def _png(shade):
    buffer = io.BytesIO()
    Image.new('RGB', (64, 48), (shade, shade, shade)).save(buffer, format='PNG')
    return buffer.getvalue()


def _originals():
    folder = Path(os.environ['UPLOAD_DIR']) / 'originals'
    return set(folder.iterdir()) if folder.exists() else set()


def _setup(flow):
    marker = flow['marker']
    admin, client = flow['browser'](), flow['browser']()
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    ok(admin.post('/api/admin/accounts', json=account('CLIENT', marker)), 201)
    sign_in(client, f'client-{marker}', PASSWORDS['CLIENT'], 'CLIENT')

    def project(scopes):
        return ok(client.post('/api/client/projects', json=dict(
            name=f'Upload rules {marker} {uuid4().hex[:6]}', location='Quezon City', contact_number='0917 555 0101',
            blueprint_availability='available_now', allocated_budget='90000', service_category='renovation',
            service_scopes=scopes, request_id=str(uuid4()))), 201)['id']
    return client, project


def _all(client, project_id, files, request_id=None):
    form = {'request_id': request_id or str(uuid4())}
    return client.post(f'/api/client/projects/{project_id}/floor-plans/all', data=form,
                       files={f'{layout}_file': (f'{layout}.png', content, 'image/png') for layout, content in files.items()})


def test_all_upload_saves_three_layout_files_on_one_floor(flow):
    client, project = _setup(flow)
    full = project(['electrical', 'data'])
    request_id = str(uuid4())
    files = {'lighting': _png(10), 'power': _png(20), 'data': _png(30)}
    saved = ok(_all(client, full, files, request_id), 201)
    assert [plan['layout_type'] for plan in saved['plans']] == ['lighting', 'power', 'data']
    [floor] = ok(client.get(f'/api/client/projects/{full}/files'))
    assert sorted(plan['name'] for plan in floor['plans']) == sorted(
        f"{floor['name']} \u2013 {label} layout" for label in ('Lighting', 'Power', 'Data'))
    # A retry of the same request returns the same plans; changed files are refused.
    assert ok(_all(client, full, files, request_id), 201) == saved
    assert _all(client, full, dict(files, data=_png(31)), request_id).status_code == 409


def test_upload_rules_refuse_without_leaving_a_partial_floor(flow, monkeypatch):
    client, project = _setup(flow)
    lighting_only = project(['electrical'])
    full = project(['electrical', 'data'])
    before = _originals()

    # A layout outside the project's service scope is refused, single file or "All".
    single = client.post(f'/api/client/projects/{lighting_only}/floor-plans',
                         data={'request_id': str(uuid4()), 'layout_types': ['data']}, files={'file': ('d.png', _png(5), 'image/png')})
    assert single.status_code == 422
    assert _all(client, lighting_only, {'lighting': _png(1), 'power': _png(2), 'data': _png(3)}).status_code == 422
    # "All" needs exactly the three layout files.
    assert _all(client, full, {'lighting': _png(1), 'power': _png(2)}).status_code == 422
    # One bad file refuses all three.
    assert _all(client, full, {'lighting': _png(1), 'power': _png(2), 'data': b'not an image'}).status_code == 422
    # A failure after the files are written removes them and the new floor.
    from app.services import plan_material_setup
    real = plan_material_setup.initialize_plan

    def fail_on_data(db, actor, project_id, plan, layouts):
        if layouts == ['data']:
            raise RuntimeError('synthetic failure after storage')
        return real(db, actor, project_id, plan, layouts)
    monkeypatch.setattr(plan_material_setup, 'initialize_plan', fail_on_data)
    assert _all(client, full, {'lighting': _png(1), 'power': _png(2), 'data': _png(3)}).status_code == 503

    for project_id in (lighting_only, full):
        assert ok(client.get(f'/api/client/projects/{project_id}/files')) == []
    assert _originals() == before


def test_clients_read_only_the_extra_charge_percent(flow):
    """T2.4b (S16): the upload notice shows Clients the extra-charge percentage, and no other bid rate."""
    from decimal import Decimal
    marker = flow['marker']
    admin, client, designer = flow['browser'](), flow['browser'](), flow['browser']()
    sign_in(admin, flow['admin_username'], PASSWORDS['ADMIN'], 'ADMIN')
    for role, http in (('CLIENT', client), ('DESIGNER', designer)):
        ok(admin.post('/api/admin/accounts', json=account(role, marker)), 201)
        sign_in(http, f'{role.lower()}-{marker}', PASSWORDS[role], role)

    current = ok(admin.get('/api/application-defaults'))
    ok(admin.put('/api/admin/application-defaults', json={
        **current['settings'], 'labor_rate_per_square_meter': '450', 'extra_charge_percent': '7.5',
        'markup_percent': '12', 'expected_revision': current['revision']}))
    rules = ok(client.get('/api/client/upload-rules'))
    assert set(rules) == {'extra_charge_percent'}
    assert Decimal(rules['extra_charge_percent']) == Decimal('7.5')
    # The full defaults, with labor rate and markup, stay closed to Clients.
    assert client.get('/api/application-defaults').status_code == 403
    assert designer.get('/api/client/upload-rules').status_code == 403
