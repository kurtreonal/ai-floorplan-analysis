import copy
import json
from pathlib import Path
import unittest
from uuid import uuid4

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.database import get_engine
from app.geometry import (
    CanonicalExtensionV2,
    CanonicalGeometryError,
    canonical_extension_from_dict,
    canonical_geometry_from_dict,
    compose_canonical_view,
)
from app.models import (
    Base,
    FloorPlan,
    LayoutSaveRequest,
    LayoutVersion,
    Project,
    ProjectFloor,
    Role,
    SymbolLegend,
    User,
)
from app.services.canonical_extension_storage import (
    delete_canonical_extension,
    retrieve_canonical_extension,
    save_canonical_extension,
)
from app.services.layout_version_service import (
    retrieve_current_layout_version,
    save_layout_snapshot_conditionally,
)

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "fixtures"
BASE_FIXTURE_PATH = FIXTURES_DIR / "canonical_geometry_v1.json"
EXT_V2_PATH = FIXTURES_DIR / "canonical_extension_v2.json"
EMPTY_PATH = FIXTURES_DIR / "canonical_extension_v2_empty.json"
PARTIAL_PATH = FIXTURES_DIR / "canonical_extension_v2_partial.json"
MALFORMED_PATH = FIXTURES_DIR / "canonical_extension_v2_malformed.json"
UNSUPPORTED_PATH = FIXTURES_DIR / "canonical_extension_v2_unsupported.json"


class CanonicalExtensionTests(unittest.TestCase):
    def test_version_four_device_anchors_preserve_old_snapshots_and_validate_links(self):
        base=json.loads(BASE_FIXTURE_PATH.read_text(encoding='utf-8'))
        symbol=base['symbols'][0];point=base['routes'][0]['points'][-1]
        value=json.loads(EXT_V2_PATH.read_text(encoding='utf-8'))
        value['extension_schema_version']=4
        value['symbol_details'][0]['installation']={'elevation_meters':0,'wall_id':None}
        for detail in value['route_details']:
            detail['device_connections']=[dict(symbol_id=symbol['id'],point_index=1,
                anchor={k:point[k] for k in ('x','y','elevation_meters')})]
        document=canonical_geometry_from_dict(base)
        self.assertEqual(canonical_extension_from_dict(value,document).to_dict(),value)
        bad=copy.deepcopy(value);bad['route_details'][0]['device_connections'][0]['symbol_id']='detected:999999'
        with self.assertRaises(CanonicalGeometryError):canonical_extension_from_dict(bad,document)
        bad=copy.deepcopy(value);bad['route_details'][0]['device_connections'][0]['anchor']['elevation_meters']=.1
        with self.assertRaises(CanonicalGeometryError):canonical_extension_from_dict(bad,document)

    def test_explicit_installation_requires_version_three_and_valid_wall_identity(self):
        base=json.loads(BASE_FIXTURE_PATH.read_text(encoding='utf-8'))
        document=canonical_geometry_from_dict(base)
        value=json.loads(EXT_V2_PATH.read_text(encoding='utf-8'))
        value['symbol_details'][0]['installation']={'elevation_meters':1.2,'wall_id':base['walls'][0]['id']}
        with self.assertRaises(CanonicalGeometryError):
            canonical_extension_from_dict(value,document)
        value['extension_schema_version']=3
        self.assertEqual(canonical_extension_from_dict(value,document).to_dict(),value)
        value['symbol_details'][0]['installation']['wall_id']=999999
        with self.assertRaises(CanonicalGeometryError):
            canonical_extension_from_dict(value,document)

    def setUp(self):
        self.base_payload = json.loads(BASE_FIXTURE_PATH.read_text(encoding="utf-8"))
        self.base_doc = canonical_geometry_from_dict(self.base_payload)
        self.ext_v2_payload = json.loads(EXT_V2_PATH.read_text(encoding="utf-8"))
        self.empty_payload = json.loads(EMPTY_PATH.read_text(encoding="utf-8"))
        self.partial_payload = json.loads(PARTIAL_PATH.read_text(encoding="utf-8"))
        self.malformed_payload = json.loads(MALFORMED_PATH.read_text(encoding="utf-8"))
        self.unsupported_payload = json.loads(UNSUPPORTED_PATH.read_text(encoding="utf-8"))

    def test_database_table_count_includes_u14_release_control(self):
        self.assertIn("interpretation_releases", Base.metadata.tables)

    def test_accepts_representative_v2_fixture(self):
        extension = canonical_extension_from_dict(self.ext_v2_payload, self.base_doc)
        self.assertIsInstance(extension, CanonicalExtensionV2)
        self.assertEqual(extension.extension_schema_version, 2)
        self.assertEqual(extension.base_schema_version, 1)
        self.assertEqual(len(extension.openings), 1)
        self.assertEqual(len(extension.panels), 1)
        self.assertEqual(len(extension.symbol_details), 2)
        self.assertEqual(len(extension.route_details), 1)
        self.assertEqual(extension.to_dict(), self.ext_v2_payload)

    def test_opening_heights_and_swing_are_optional_and_checked(self):
        opening = self.ext_v2_payload["openings"][0]
        opening.update(opening_type="door", sill_height_meters=0, top_height_meters=2.1, swing="end_left")
        self.assertEqual(canonical_extension_from_dict(self.ext_v2_payload, self.base_doc).to_dict(), self.ext_v2_payload)
        for wrong in ({"top_height_meters": 0}, {"sill_height_meters": 2.1}, {"sill_height_meters": -1},
                      {"swing": "up"}, {"swing": None}, {"opening_type": "window"}, {"color": "red"}):
            with self.subTest(wrong=wrong), self.assertRaises(CanonicalGeometryError):
                canonical_extension_from_dict({**self.ext_v2_payload, "openings": [{**opening, **wrong}]}, self.base_doc)

    def test_accepts_empty_extension_fixture(self):
        extension = canonical_extension_from_dict(self.empty_payload, self.base_doc)
        self.assertEqual(len(extension.openings), 0)
        self.assertEqual(len(extension.panels), 0)
        self.assertEqual(len(extension.symbol_details), 0)
        self.assertEqual(len(extension.route_details), 0)

    def test_accepts_partial_extension_fixture(self):
        extension = canonical_extension_from_dict(self.partial_payload, self.base_doc)
        self.assertEqual(len(extension.openings), 1)
        self.assertEqual(extension.openings[0].opening_type, "unknown")

    def test_rejects_malformed_extension_fixture(self):
        with self.assertRaises(CanonicalGeometryError) as cm:
            canonical_extension_from_dict(self.malformed_payload, self.base_doc)
        self.assertEqual(cm.exception.code, "INVALID_SOURCE_PLANE_REFERENCE")

    def test_rejects_unsupported_extension_version(self):
        with self.assertRaises(CanonicalGeometryError) as cm:
            canonical_extension_from_dict(self.unsupported_payload, self.base_doc)
        self.assertEqual(cm.exception.code, "UNSUPPORTED_EXTENSION_VERSION")

    def test_rejects_symbol_detail_referencing_nonexistent_base_symbol(self):
        payload = copy.deepcopy(self.ext_v2_payload)
        payload["symbol_details"].append({
            "symbol_id": "detected:99999",
            "orientation_degrees": None,
            "bounds": None,
            "provenance": None,
        })
        with self.assertRaises(CanonicalGeometryError) as cm:
            canonical_extension_from_dict(payload, self.base_doc)
        self.assertEqual(cm.exception.code, "EXTENSION_CROSS_REFERENCE_FAILED")

    def test_rejects_route_detail_referencing_nonexistent_base_route(self):
        payload = copy.deepcopy(self.ext_v2_payload)
        payload["route_details"].append({
            "route_id": 99999,
            "route_kind": "observed",
            "provenance_ref": None,
        })
        with self.assertRaises(CanonicalGeometryError) as cm:
            canonical_extension_from_dict(payload, self.base_doc)
        self.assertEqual(cm.exception.code, "EXTENSION_CROSS_REFERENCE_FAILED")

    def test_rejects_opening_referencing_nonexistent_base_wall(self):
        payload = copy.deepcopy(self.ext_v2_payload)
        payload["openings"][0]["associated_wall_id"] = 99999
        with self.assertRaises(CanonicalGeometryError) as cm:
            canonical_extension_from_dict(payload, self.base_doc)
        self.assertEqual(cm.exception.code, "EXTENSION_CROSS_REFERENCE_FAILED")

    def test_rejects_dimension_mismatch_with_base_coordinate_system(self):
        payload = copy.deepcopy(self.ext_v2_payload)
        payload["source_plane_reference"]["width_pixels"] = 1000
        with self.assertRaises(CanonicalGeometryError) as cm:
            canonical_extension_from_dict(payload, self.base_doc)
        self.assertEqual(cm.exception.code, "INVALID_SOURCE_PLANE_REFERENCE")

    def test_rejects_duplicate_opening_ids(self):
        payload = copy.deepcopy(self.ext_v2_payload)
        payload["openings"].append(payload["openings"][0])
        with self.assertRaises(CanonicalGeometryError) as cm:
            canonical_extension_from_dict(payload, self.base_doc)
        self.assertEqual(cm.exception.code, "INVALID_OPENING")

    def test_compose_canonical_view(self):
        extension = canonical_extension_from_dict(self.ext_v2_payload, self.base_doc)
        view = compose_canonical_view(self.base_doc, extension)
        self.assertEqual(view["schema_version"], 1)
        self.assertIn("extension", view)
        self.assertEqual(view["extension"]["extension_schema_version"], 2)

        view_none = compose_canonical_view(self.base_doc, None)
        self.assertIsNone(view_none["extension"])

    def test_extension_storage_lifecycle(self):
        extension = canonical_extension_from_dict(self.ext_v2_payload, self.base_doc)
        test_layout_version_id = 999998
        try:
            path, sha = save_canonical_extension(test_layout_version_id, extension)
            self.assertTrue(path.is_file())
            self.assertEqual(len(sha), 64)

            retrieved = retrieve_canonical_extension(test_layout_version_id, self.base_doc)
            self.assertIsNotNone(retrieved)
            self.assertEqual(retrieved.to_dict(), extension.to_dict())

            deleted = delete_canonical_extension(test_layout_version_id)
            self.assertTrue(deleted)
            self.assertFalse(path.is_file())
            self.assertIsNone(retrieve_canonical_extension(test_layout_version_id))
        finally:
            delete_canonical_extension(test_layout_version_id)


class AdaptationAndPersistenceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = get_engine()
        cls.marker = f"u11-{uuid4().hex[:12]}"
        with Session(cls.engine) as session:
            role = session.scalar(select(Role).where(Role.name == "DESIGNER"))
            if role is None:
                raise unittest.SkipTest("DESIGNER role required")
            cls.user = User(
                oauth_provider=cls.marker,
                oauth_subject="designer",
                role=role,
            )
            cls.project = Project(owner=cls.user, name=f"U11 Project {cls.marker}")
            cls.floor = ProjectFloor(project=cls.project, name="Ground Floor", sort_order=0)
            cls.plan = FloorPlan(
                project_floor=cls.floor,
                original_filename="u11-plan.png",
                storage_path="originals/u11-plan.png",
                mime_type="image/png",
                file_size=500,
                processing_status="processed",
            )
            cls.legend = SymbolLegend(
                class_id=1234,
                name="Duplex Receptacle",
                is_active=True,
            )
            session.add_all((cls.user, cls.project, cls.floor, cls.plan, cls.legend))
            session.commit()
            cls.user_id = cls.user.id
            cls.project_id = cls.project.id
            cls.floor_id = cls.floor.id
            cls.plan_id = cls.plan.id
            cls.legend_id = cls.legend.id

    @classmethod
    def tearDownClass(cls):
        with Session(cls.engine) as session:
            session.execute(delete(LayoutSaveRequest).where(LayoutSaveRequest.project_floor_id == cls.floor_id))
            session.execute(delete(LayoutVersion).where(LayoutVersion.project_floor_id == cls.floor_id))
            session.execute(delete(FloorPlan).where(FloorPlan.id == cls.plan_id))
            session.execute(delete(ProjectFloor).where(ProjectFloor.id == cls.floor_id))
            session.execute(delete(Project).where(Project.id == cls.project_id))
            session.execute(delete(SymbolLegend).where(SymbolLegend.id == cls.legend_id))
            session.execute(delete(User).where(User.id == cls.user_id))
            session.commit()

    def test_save_and_retrieve_layout_snapshot_with_extension(self):
        # Build the snapshot from the shared fixtures, scoped to this test's project rows.
        payload = json.loads(BASE_FIXTURE_PATH.read_text(encoding="utf-8"))
        payload.update(project_id=self.project_id, floor_plan_id=self.plan_id)
        payload["floor"].update(project_floor_id=self.floor_id, name="Ground Floor", sort_order=0)
        base = canonical_geometry_from_dict(payload)
        extension = canonical_extension_from_dict(
            json.loads(EXT_V2_PATH.read_text(encoding="utf-8")), base)

        idempotency_key = str(uuid4())
        with Session(self.engine) as session:
            record = save_layout_snapshot_conditionally(
                session,
                document=base,
                expected_version_number=None,
                idempotency_key=idempotency_key,
                created_by_user_id=self.user_id,
                extension=extension,
            )

            self.assertIsNotNone(record)
            self.assertEqual(record.schema_version, 1)
            self.assertIsNotNone(record.extension)
            self.assertEqual(record.extension.extension_schema_version, 2)
            self.assertEqual(len(record.extension.openings), len(extension.openings))

            # Retrieve current version
            current = retrieve_current_layout_version(
                session,
                project_id=self.project_id,
                project_floor_id=self.floor_id,
            )
            self.assertEqual(current.id, record.id)
            self.assertIsNotNone(current.extension)
            self.assertEqual(current.extension.extension_schema_version, 2)

            # Idempotent retry returns exact same record
            retry = save_layout_snapshot_conditionally(
                session,
                document=base,
                expected_version_number=None,
                idempotency_key=idempotency_key,
                created_by_user_id=self.user_id,
                extension=extension,
            )
            self.assertEqual(retry.id, record.id)
            self.assertIsNotNone(retry.extension)
