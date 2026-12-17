import hashlib
import io
import json
import tempfile
import unittest
from base64 import b64encode
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient
from itsdangerous import TimestampSigner
from PIL import Image
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.database import get_engine
from app.main import create_app
from app.models import (
    Base,
    DatasetApproverAssignment,
    LabellingPage,
    LabellingRevision,
    LabellingSet,
    Role,
    SymbolLegend,
    User,
)
from app.schemas.symbol_labelling import LabellingSuggestion
from app.services.symbol_labelling_service import (
    PageSource,
    register_set,
    suggestions_document,
    suggestions_path,
)
from tests.managed_accounts import delete_fixture_activity, delete_managed_accounts, managed_accounts


SESSION_SECRET = "symbol-labelling-test-session-secret-0001"  # >= 32 chars enables sessions
TABLES = [LabellingSet.__table__, LabellingPage.__table__, LabellingRevision.__table__]


def _png(width: int, height: int, shade: int) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), (shade, shade, shade)).save(buffer, format="PNG")
    return buffer.getvalue()


def _rotated_jpeg(width: int, height: int) -> bytes:
    """A JPEG stored sideways with EXIF orientation 6 (shown rotated 90 degrees)."""
    image = Image.new("RGB", (width, height), (90, 90, 90))
    exif = image.getexif()
    exif[274] = 6
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", exif=exif.tobytes())
    return buffer.getvalue()


class SymbolLabellingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.engine = get_engine()
        Base.metadata.create_all(bind=cls.engine, tables=[SymbolLegend.__table__, *TABLES])
        cls.temporary = tempfile.TemporaryDirectory(prefix="labelling-")
        root = Path(cls.temporary.name)
        cls.processed = root / "processed"
        cls.processed.mkdir()
        sources = root / "sources"
        sources.mkdir()
        marker = uuid4().hex
        with Session(cls.engine, expire_on_commit=False) as session:
            roles = {role.name: role for role in session.scalars(
                select(Role).where(Role.name.in_(("ADMIN", "DESIGNER"))))}
            cls.admin = User(oauth_provider=f"lab-{marker}", oauth_subject="admin", role=roles["ADMIN"])
            cls.approver = User(oauth_provider=f"lab-{marker}", oauth_subject="approver", role=roles["ADMIN"])
            cls.designer = User(oauth_provider=f"lab-{marker}", oauth_subject="designer", role=roles["DESIGNER"])
            session.add_all((cls.admin, cls.approver, cls.designer))
            session.flush()
            managed_accounts(session, cls.designer)
            cls.legend = SymbolLegend(class_id=900_000 + int(marker[:4], 16), name=f"Labelling fixture {marker}")
            session.add(cls.legend)
            session.flush()
            # The same symbol imported again from another legend sheet: an alias of cls.legend.
            cls.copy = SymbolLegend(class_id=cls.legend.class_id + 70_000,
                                    name=f"Labelling fixture {marker} [sheet-99:L01]")
            session.add(cls.copy)
            session.commit()
            cls.user_ids = (cls.admin.id, cls.approver.id, cls.designer.id)
            files = []
            for index, (kind, size) in enumerate((("layout", (120, 80)), ("legend", (60, 40)))):
                path = sources / f"page-{index}.png"
                path.write_bytes(_png(*size, 40 + index))
                files.append(PageSource(path=path, page_kind=kind, project_group="set-01",
                                        expected_sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
            admin = session.get(User, cls.admin.id)
            cls.labelling_set = register_set(session, actor=admin, processed_directory=cls.processed,
                                             name=f"Fixture set {marker}", purpose="sealed_test",
                                             sources=files)
            pages = session.scalars(select(LabellingPage).where(
                LabellingPage.set_id == cls.labelling_set.id).order_by(LabellingPage.display_order)).all()
            cls.layout_id, cls.legend_page_id = pages[0].id, pages[1].id
            cls.sources = files
        settings = Settings(
            _env_file=None, app_env="development", database_url=None, oauth_provider="synthetic",
            oauth_client_id="lab-client", oauth_client_secret="lab-secret",
            oauth_redirect_uri="http://localhost:8000/api/auth/callback",
            oauth_discovery_url="https://provider.invalid/.well-known/openid-configuration",
            oauth_scopes="openid profile email", session_secret=SESSION_SECRET,
            processed_dir=cls.processed, max_upload_size_mb=1)
        cls.client = TestClient(create_app(settings))

    @classmethod
    def tearDownClass(cls) -> None:
        cls.client.close()
        with Session(cls.engine) as session:
            set_ids = select(LabellingSet.id).where(LabellingSet.created_by_user_id.in_(cls.user_ids))
            page_ids = select(LabellingPage.id).where(LabellingPage.set_id.in_(set_ids))
            session.execute(delete(LabellingRevision).where(LabellingRevision.page_id.in_(page_ids)))
            session.execute(delete(LabellingPage).where(LabellingPage.set_id.in_(set_ids)))
            session.execute(delete(LabellingSet).where(LabellingSet.created_by_user_id.in_(cls.user_ids)))
            session.execute(delete(DatasetApproverAssignment).where(
                DatasetApproverAssignment.assignee_user_id.in_(cls.user_ids)))
            session.execute(delete(SymbolLegend).where(SymbolLegend.id.in_((cls.legend.id, cls.copy.id))))
            delete_fixture_activity(session, cls.user_ids)
            delete_managed_accounts(session, cls.user_ids)
            session.execute(delete(User).where(User.id.in_(cls.user_ids)))
            session.commit()
        cls.temporary.cleanup()

    def setUp(self) -> None:
        self.client.cookies.clear()
        with Session(self.engine) as session:
            session.execute(delete(LabellingRevision).where(LabellingRevision.page_id == self.layout_id))
            page = session.get(LabellingPage, self.layout_id)
            page.approved_revision_id = page.approved_by_user_id = page.approved_at = None
            session.execute(delete(DatasetApproverAssignment))
            session.commit()

    def _login(self, user: User) -> None:
        encoded = b64encode(json.dumps({"user_id": user.id}).encode())
        self.client.cookies.set("ved_session", TimestampSigner(SESSION_SECRET).sign(encoded).decode(),
                                domain="testserver.local")

    def _assign_approver(self, user: User) -> None:
        with Session(self.engine) as session:
            session.add(DatasetApproverAssignment(
                assignee_user_id=user.id, assigned_by_user_id=self.admin.id if user.id != self.admin.id
                else self.approver.id, qualification_category="PEE", professional_reference="TEST-REF"))
            session.commit()

    def _save(self, base: int, items: list, complete: bool = False):
        return self.client.post(f"/api/admin/symbol-labelling/pages/{self.layout_id}/revisions",
                                json={"base_revision_number": base, "items": items, "mark_complete": complete})

    def _symbol(self, item_id="a", **overrides):
        return {"id": item_id, "kind": "symbol", "x": 10, "y": 10, "width": 20, "height": 15,
                "catalog_legend_id": self.legend.id, **overrides}

    def test_designers_label_and_admins_approve(self) -> None:
        self._login(self.designer)
        # Designers draw labels; Admins approve without a licence-backed assignment.
        capabilities = self.client.get("/api/admin/symbol-labelling/capabilities").json()
        self.assertEqual(capabilities, {"can_label": True, "can_approve": False})
        self.assertEqual(self.client.get("/api/admin/symbol-labelling/sets").status_code, 200)
        self._assign_approver(self.designer)
        self.assertEqual(self.client.get("/api/admin/symbol-labelling/capabilities").json(),
                         {"can_label": True, "can_approve": True})
        self._login(self.admin)
        self.assertEqual(self.client.get("/api/admin/symbol-labelling/capabilities").json(),
                         {"can_label": True, "can_approve": True})

    def test_set_page_and_image_reads(self) -> None:
        self._login(self.admin)
        response = self.client.get(f"/api/admin/symbol-labelling/sets/{self.labelling_set.id}")
        self.assertEqual(response.status_code, 200, response.text)
        detail = response.json()
        self.assertEqual(detail["layout_page_count"], 1)
        self.assertEqual(detail["state_counts"]["unlabelled"], 1)
        page = self.client.get(f"/api/admin/symbol-labelling/pages/{self.layout_id}").json()
        self.assertEqual(page["legend_page_ids"], [self.legend_page_id])
        self.assertIsNone(page["latest_revision"])
        image = self.client.get(f"/api/admin/symbol-labelling/pages/{self.layout_id}/image")
        self.assertEqual(image.status_code, 200)
        self.assertEqual(image.content, self.sources[0].path.read_bytes())
        self.assertEqual(image.headers["cache-control"], "private, no-store")

    def test_tampered_or_escaping_image_is_refused(self) -> None:
        self._login(self.admin)
        with Session(self.engine) as session:
            page = session.get(LabellingPage, self.legend_page_id)
            original_reference = page.storage_reference
            stored = self.processed / original_reference
            original = stored.read_bytes()
            stored.write_bytes(original + b"x")
        try:
            self.assertEqual(self.client.get(
                f"/api/admin/symbol-labelling/pages/{self.legend_page_id}/image").status_code, 503)
        finally:
            stored.write_bytes(original)
        with Session(self.engine) as session:
            page = session.get(LabellingPage, self.legend_page_id)
            page.storage_reference = "../escape.png"
            session.commit()
        try:
            self.assertEqual(self.client.get(
                f"/api/admin/symbol-labelling/pages/{self.legend_page_id}/image").status_code, 503)
        finally:
            with Session(self.engine) as session:
                session.get(LabellingPage, self.legend_page_id).storage_reference = original_reference
                session.commit()

    def test_revisions_are_append_only_and_validated(self) -> None:
        self._login(self.admin)
        first = self._save(0, [self._symbol(), {"id": "b", "kind": "ignore", "x": 0, "y": 0,
                                                 "width": 5, "height": 5}])
        self.assertEqual(first.status_code, 201, first.text)
        self.assertEqual(first.json()["revision_number"], 1)
        self.assertEqual(self._save(0, []).status_code, 409)
        self.assertEqual(self._save(1, [self._symbol(x=110)]).status_code, 422)
        self.assertEqual(self._save(1, [self._symbol(catalog_legend_id=self.legend.id + 10_000_000)]).status_code, 422)
        self.assertEqual(self._save(1, [self._symbol(catalog_legend_id=None)]).status_code, 422)
        self.assertEqual(self._save(1, [self._symbol(), self._symbol()]).status_code, 422)
        outside = self._save(1, [self._symbol(catalog_legend_id=None, out_of_catalog_text="CCTV dome")])
        self.assertEqual(outside.status_code, 201, outside.text)
        legend_page = self.client.post(f"/api/admin/symbol-labelling/pages/{self.legend_page_id}/revisions",
                                       json={"base_revision_number": 0, "items": []})
        self.assertEqual(legend_page.status_code, 422)
        page = self.client.get(f"/api/admin/symbol-labelling/pages/{self.layout_id}").json()
        self.assertEqual(page["latest_revision_number"], 2)
        self.assertEqual(page["state"], "in_progress")
        with Session(self.engine) as session:
            self.assertEqual(len(session.scalars(select(LabellingRevision).where(
                LabellingRevision.page_id == self.layout_id)).all()), 2)

    def test_duplicate_catalog_entry_is_saved_as_its_canonical_symbol(self) -> None:
        self._login(self.admin)
        saved = self._save(0, [self._symbol(catalog_legend_id=self.copy.id)])
        self.assertEqual(saved.status_code, 201, saved.text)
        self.assertEqual(saved.json()["items"][0]["catalog_legend_id"], self.legend.id)

    def test_approval_rules_and_export(self) -> None:
        self._assign_approver(self.approver)
        self._login(self.admin)
        draft = self._save(0, [self._symbol()]).json()
        self._login(self.approver)
        approve = lambda revision_id: self.client.post(  # noqa: E731
            f"/api/admin/symbol-labelling/pages/{self.layout_id}/approval", json={"revision_id": revision_id})
        self.assertEqual(approve(draft["id"]).status_code, 422)
        own = self._save(1, [self._symbol()], complete=True).json()
        self.assertEqual(approve(own["id"]).status_code, 403)
        self._login(self.admin)
        complete = self._save(2, [self._symbol()], complete=True).json()
        self._login(self.approver)
        self.assertEqual(approve(own["id"]).status_code, 409)
        approved = approve(complete["id"])
        self.assertEqual(approved.status_code, 200, approved.text)
        export = self.client.get(f"/api/admin/symbol-labelling/sets/{self.labelling_set.id}/export").json()
        self.assertEqual(len(export["approved_pages"]), 1)
        item = export["approved_pages"][0]["items"][0]
        self.assertEqual(item["catalog_legend_name"], self.legend.name)
        self.assertEqual((item["canonical_legend_id"], item["canonical_legend_name"]), (self.legend.id, self.legend.name))
        self._login(self.admin)
        self.assertEqual(self._save(3, [self._symbol()], complete=True).status_code, 201)
        page = self.client.get(f"/api/admin/symbol-labelling/pages/{self.layout_id}").json()
        self.assertEqual(page["state"], "complete")
        self.assertFalse(page["approval"]["is_latest"])
        export = self.client.get(f"/api/admin/symbol-labelling/sets/{self.labelling_set.id}/export").json()
        self.assertEqual(export["approved_pages"], [])
        self.assertEqual(export["pending_pages"][0]["state"], "complete")

    def test_admin_creates_a_set_and_uploads_pages_in_the_browser(self) -> None:
        name = f"Uploaded {uuid4().hex}"
        self._login(self.designer)
        self.assertEqual(self.client.post("/api/admin/symbol-labelling/sets",
                                          json={"name": name, "purpose": "training"}).status_code, 403)
        self._login(self.admin)
        created = self.client.post("/api/admin/symbol-labelling/sets", json={"name": name, "purpose": "training"})
        self.assertEqual(created.status_code, 201, created.text)
        set_id = created.json()["id"]
        self.assertEqual(self.client.post("/api/admin/symbol-labelling/sets",
                                          json={"name": name, "purpose": "training"}).status_code, 409)
        upload = lambda content, group="set-77", kind="layout": self.client.post(  # noqa: E731
            f"/api/admin/symbol-labelling/sets/{set_id}/pages",
            files={"file": ("plan.png", content, "image/png")}, data={"page_kind": kind, "project_group": group})
        content = _png(90, 50, 77)
        page = upload(content)
        self.assertEqual(page.status_code, 201, page.text)
        self.assertEqual((page.json()["width"], page.json()["height"], page.json()["state"]), (90, 50, "unlabelled"))
        self.assertEqual(upload(content).status_code, 409)
        self.assertEqual(upload(b"not an image").status_code, 422)
        self.assertEqual(upload(_png(10, 10, 5), group="../escape").status_code, 422)
        self.assertEqual(upload(b"x" * (1024 * 1024 + 1)).status_code, 413)
        legend = upload(_png(40, 30, 9), kind="legend")
        self.assertEqual(legend.status_code, 201, legend.text)
        image = self.client.get(f"/api/admin/symbol-labelling/pages/{page.json()['id']}/image")
        self.assertEqual(image.content, content)
        detail = self.client.get(f"/api/admin/symbol-labelling/sets/{set_id}").json()
        self.assertEqual([row["page_kind"] for row in detail["pages"]], ["layout", "legend"])
        layout = self.client.get(f"/api/admin/symbol-labelling/pages/{page.json()['id']}").json()
        self.assertEqual(layout["legend_page_ids"], [legend.json()["id"]])

    def test_registration_rejects_hash_mismatch_and_leaves_nothing(self) -> None:
        bad = PageSource(path=self.sources[0].path, page_kind="layout", project_group="set-09",
                         expected_sha256="0" * 64)
        with Session(self.engine) as session:
            admin = session.get(User, self.admin.id)
            with self.assertRaises(ValueError):
                register_set(session, actor=admin, processed_directory=self.processed,
                             name=f"Rejected {uuid4().hex}", purpose="validation", sources=[bad])
            self.assertEqual(session.scalars(select(LabellingSet).where(
                LabellingSet.name.like("Rejected %"))).all(), [])

    def test_exif_rotated_upload_records_the_upright_size(self) -> None:
        self._login(self.admin)
        set_id = self.client.post("/api/admin/symbol-labelling/sets",
                                  json={"name": f"Rotated {uuid4().hex}", "purpose": "training"}).json()["id"]
        page = self.client.post(f"/api/admin/symbol-labelling/sets/{set_id}/pages",
                                files={"file": ("sideways.jpg", _rotated_jpeg(90, 50), "image/jpeg")},
                                data={"page_kind": "layout", "project_group": "set-88"})
        self.assertEqual(page.status_code, 201, page.text)
        self.assertEqual((page.json()["width"], page.json()["height"]), (50, 90))

    def test_detector_suggestions_are_offered_only_on_training_sets(self) -> None:
        self._login(self.admin)
        sealed = self.client.get(f"/api/admin/symbol-labelling/pages/{self.layout_id}/suggestions")
        self.assertEqual(sealed.status_code, 409)
        self.assertEqual(sealed.json()["detail"]["error"]["code"], "LABELLING_SUGGESTIONS_NOT_ALLOWED")
        set_id = self.client.post("/api/admin/symbol-labelling/sets",
                                  json={"name": f"Suggested {uuid4().hex}", "purpose": "training"}).json()["id"]
        upload = lambda content, kind="layout": self.client.post(  # noqa: E731
            f"/api/admin/symbol-labelling/sets/{set_id}/pages",
            files={"file": ("plan.png", content, "image/png")}, data={"page_kind": kind, "project_group": "set-89"})
        page_id = upload(_png(100, 60, 31)).json()["id"]
        legend_id = upload(_png(30, 20, 32), kind="legend").json()["id"]
        url = f"/api/admin/symbol-labelling/pages/{page_id}/suggestions"
        self.assertEqual(self.client.get(url).json(), {"page_id": page_id, "available": False,
                                                       "detector": None, "generated_at": None, "items": []})
        self.assertEqual(self.client.get(f"/api/admin/symbol-labelling/pages/{legend_id}/suggestions").status_code, 422)

        with Session(self.engine) as session:
            page = session.get(LabellingPage, page_id)
        item = LabellingSuggestion(id="s0001", x=10, y=12, width=8, height=6,
                                   catalog_legend_id=self.legend.id, score=0.72, model_class_id=3)
        path = suggestions_path(self.processed, page)
        path.parent.mkdir(parents=True, exist_ok=True)
        document = suggestions_document(page, detector={"profile": "power80"},
                                        generated_at=datetime.now(UTC), items=[item])
        path.write_text(json.dumps(document), encoding="utf-8")
        read = self.client.get(url)
        self.assertEqual(read.status_code, 200, read.text)
        self.assertTrue(read.json()["available"])
        self.assertEqual(read.json()["items"][0]["catalog_legend_id"], self.legend.id)
        self.assertEqual(read.json()["detector"], {"profile": "power80"})
        # Suggestions never become labels by themselves.
        self.assertIsNone(self.client.get(f"/api/admin/symbol-labelling/pages/{page_id}").json()["latest_revision"])

        for broken in ({**document, "page_sha256": "0" * 64},
                       {**document, "items": [{**document["items"][0], "x": 99}]},
                       {**document, "items": [{**document["items"][0], "catalog_legend_id": 9_000_000_000}]}):
            path.write_text(json.dumps(broken), encoding="utf-8")
            stale = self.client.get(url)
            self.assertEqual(stale.status_code, 409, stale.text)
            self.assertEqual(stale.json()["detail"]["error"]["code"], "LABELLING_SUGGESTIONS_STALE")
        self._login(self.designer)  # Designers label, so they also get suggestions.
        self.assertEqual(self.client.get(url).status_code, 409)
