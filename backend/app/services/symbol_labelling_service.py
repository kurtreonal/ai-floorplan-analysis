"""Admin symbol labelling: answer keys for detector evaluation and training.

Admins draw and save append-only revisions. Only the assigned VED AI Dataset
Approver may approve a complete revision, and never one they authored. Page
images are private verbatim copies, served only after a hash check.
"""
from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.models import LabellingPage, LabellingRevision, LabellingSet, User
from app.repositories import symbol_labelling_repository as repository
from app.schemas.symbol_labelling import LabelItem, LabellingRevisionWrite, LabellingSuggestion
from app.services import activity_log
from app.services.dataset_approver_assignment_service import (
    DatasetApproverAssignmentServiceError,
    retrieve_current_dataset_approver,
)


STORAGE_FOLDER = "symbol-labelling"
MEDIA_TYPES = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png"}
MAXIMUM_PAGE_BYTES = 60 * 1024 * 1024
MAXIMUM_PAGE_PIXELS = 100_000_000
PROJECT_GROUP = re.compile(r"[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}")
BOUNDS_TOLERANCE = 0.5
EXIF_ORIENTATION = 274
SWAPPED_ORIENTATIONS = {5, 6, 7, 8}  # quarter turns: upright width and height swap
ERROR_MESSAGES = {
    "LABELLING_FORBIDDEN": "You are not authorized for this labelling action.",
    "LABELLING_SET_NOT_FOUND": "The labelling set was not found.",
    "LABELLING_PAGE_NOT_FOUND": "The labelling page was not found.",
    "LABELLING_REVISION_NOT_FOUND": "The labelling revision was not found.",
    "LABELLING_REVISION_CONFLICT": "The page changed since it was opened. Reload it before saving.",
    "LABELLING_LABEL_OUT_OF_BOUNDS": "A label lies outside the page image.",
    "LABELLING_UNKNOWN_LEGEND": "A label refers to a catalog entry that does not exist.",
    "LABELLING_LEGEND_PAGE_NOT_LABELLABLE": "Legend sheets are references and are not labelled.",
    "LABELLING_APPROVAL_NOT_LATEST": "Only the latest revision can be approved.",
    "LABELLING_APPROVAL_INCOMPLETE": "Only a revision marked complete can be approved.",
    "LABELLING_APPROVAL_SELF_AUTHORED": "The Dataset Approver cannot approve their own revision.",
    "LABELLING_IMAGE_UNAVAILABLE": "The page image could not be retrieved.",
    "LABELLING_UPLOAD_INVALID": "Upload a readable JPEG or PNG image and a drawing-set name (letters, numbers, spaces, . _ -).",
    "LABELLING_UPLOAD_TOO_LARGE": "The image is larger than the allowed upload size.",
    "LABELLING_PAGE_DUPLICATE": "This exact image is already in the labelling set.",
    "LABELLING_SET_NAME_CONFLICT": "A labelling set with this name already exists.",
    "LABELLING_UNAVAILABLE": "The labelling records could not be processed.",
    "LABELLING_SUGGESTIONS_NOT_ALLOWED": ("Detector suggestions are offered only for training sets. "
                                          "Test and validation pages are labelled from scratch."),
    "LABELLING_SUGGESTIONS_STALE": ("The detector suggestions for this page are out of date or damaged. "
                                    "Regenerate them with scripts/suggest_labelling_labels.py."),
}
SUGGESTIONS_SCHEMA = "ved-labelling-suggestions-v1"
SUGGESTIONS_FOLDER = "suggestions"
MAXIMUM_SUGGESTION_BYTES = 8 * 1024 * 1024


class SymbolLabellingServiceError(RuntimeError):
    def __init__(self, code: str) -> None:
        self.code = code
        self.message = ERROR_MESSAGES[code]
        super().__init__(self.message)


@dataclass(frozen=True)
class Capabilities:
    can_label: bool
    can_approve: bool


@dataclass(frozen=True)
class PageImage:
    content: bytes
    media_type: str


def capabilities(session: Session, user: User) -> Capabilities:
    # Owner decisions (16 December 2026): Designers and Admins draw labels; an Admin is
    # qualified to approve them without a licence-backed assignment. Nobody approves
    # labels they drew themselves (checked in approve_revision).
    role = user.role.name if user.role is not None else None
    if role == "ADMIN":
        return Capabilities(can_label=True, can_approve=True)
    try:
        approver = retrieve_current_dataset_approver(session)
    except DatasetApproverAssignmentServiceError:
        raise SymbolLabellingServiceError("LABELLING_UNAVAILABLE") from None
    return Capabilities(can_label=role == "DESIGNER",
                        can_approve=approver is not None and approver.assignee_user_id == user.id)


def _require_reader(session: Session, user: User) -> Capabilities:
    granted = capabilities(session, user)
    if not (granted.can_label or granted.can_approve):
        raise SymbolLabellingServiceError("LABELLING_FORBIDDEN")
    return granted


def _state(page: LabellingPage, latest: LabellingRevision | None) -> str:
    if latest is None:
        return "unlabelled"
    if page.approved_revision_id == latest.id:
        return "approved"
    return "complete" if latest.marked_complete else "in_progress"


def _page_summary(page: LabellingPage, latest: LabellingRevision | None) -> dict:
    return {
        "id": page.id, "page_kind": page.page_kind, "project_group": page.project_group,
        "width": page.width, "height": page.height, "display_order": page.display_order,
        "state": _state(page, latest),
        "latest_revision_number": latest.revision_number if latest else 0,
        "annotation_count": latest.annotation_count if latest else 0,
    }


def _set_summary(labelling_set: LabellingSet, pages: list[LabellingPage],
                 latest: dict[int, LabellingRevision]) -> dict:
    counts = {"unlabelled": 0, "in_progress": 0, "complete": 0, "approved": 0}
    layouts = [page for page in pages if page.page_kind == "layout"]
    for page in layouts:
        counts[_state(page, latest.get(page.id))] += 1
    return {
        "id": labelling_set.id, "name": labelling_set.name, "purpose": labelling_set.purpose,
        "created_at": labelling_set.created_at, "page_count": len(pages),
        "layout_page_count": len(layouts), "state_counts": counts,
    }


def list_sets(session: Session, *, current_user: User) -> list[dict]:
    _require_reader(session, current_user)
    try:
        result = []
        for labelling_set in repository.list_sets(session):
            pages = repository.list_pages(session, labelling_set.id)
            latest = repository.latest_revisions(session, [page.id for page in pages])
            result.append(_set_summary(labelling_set, pages, latest))
        return result
    except SQLAlchemyError:
        session.rollback()
        raise SymbolLabellingServiceError("LABELLING_UNAVAILABLE") from None


def get_set(session: Session, *, current_user: User, set_id: int) -> dict:
    _require_reader(session, current_user)
    try:
        labelling_set = repository.get_set(session, set_id)
        if labelling_set is None:
            raise SymbolLabellingServiceError("LABELLING_SET_NOT_FOUND")
        pages = repository.list_pages(session, set_id)
        latest = repository.latest_revisions(session, [page.id for page in pages])
        return {**_set_summary(labelling_set, pages, latest),
                "pages": [_page_summary(page, latest.get(page.id)) for page in pages]}
    except SQLAlchemyError:
        session.rollback()
        raise SymbolLabellingServiceError("LABELLING_UNAVAILABLE") from None


def _revision_read(revision: LabellingRevision) -> dict:
    return {
        "id": revision.id, "revision_number": revision.revision_number,
        "author_user_id": revision.author_user_id, "marked_complete": revision.marked_complete,
        "annotation_count": revision.annotation_count, "payload_sha256": revision.payload_sha256,
        "created_at": revision.created_at, "items": json.loads(revision.annotations_json),
    }


def get_page(session: Session, *, current_user: User, page_id: int) -> dict:
    _require_reader(session, current_user)
    try:
        page = repository.get_page(session, page_id)
        if page is None:
            raise SymbolLabellingServiceError("LABELLING_PAGE_NOT_FOUND")
        labelling_set = repository.get_set(session, page.set_id)
        latest = repository.latest_revisions(session, [page.id]).get(page.id)
        legend_ids = [other.id for other in repository.list_pages(session, page.set_id)
                      if other.page_kind == "legend" and other.project_group == page.project_group]
        approval = None
        if page.approved_revision_id is not None:
            approval = {"revision_id": page.approved_revision_id,
                        "approved_by_user_id": page.approved_by_user_id,
                        "approved_at": page.approved_at,
                        "is_latest": latest is not None and latest.id == page.approved_revision_id}
        return {**_page_summary(page, latest), "set_id": labelling_set.id,
                "set_name": labelling_set.name, "set_purpose": labelling_set.purpose,
                "legend_page_ids": legend_ids,
                "latest_revision": _revision_read(latest) if latest else None,
                "approval": approval}
    except SQLAlchemyError:
        session.rollback()
        raise SymbolLabellingServiceError("LABELLING_UNAVAILABLE") from None


def _canonical_items(items: list[LabelItem]) -> str:
    rows = [item.model_dump(exclude_none=True) for item in sorted(items, key=lambda value: value.id)]
    return json.dumps(rows, sort_keys=True, separators=(",", ":"))


def save_revision(session: Session, *, current_user: User, page_id: int,
                  data: LabellingRevisionWrite) -> dict:
    if not capabilities(session, current_user).can_label:
        raise SymbolLabellingServiceError("LABELLING_FORBIDDEN")
    try:
        page = repository.get_page(session, page_id, for_update=True)
        if page is None:
            raise SymbolLabellingServiceError("LABELLING_PAGE_NOT_FOUND")
        if page.page_kind != "layout":
            raise SymbolLabellingServiceError("LABELLING_LEGEND_PAGE_NOT_LABELLABLE")
        latest = repository.latest_revisions(session, [page.id]).get(page.id)
        latest_number = latest.revision_number if latest else 0
        if data.base_revision_number != latest_number:
            raise SymbolLabellingServiceError("LABELLING_REVISION_CONFLICT")
        for item in data.items:
            if (item.x + item.width > page.width + BOUNDS_TOLERANCE
                    or item.y + item.height > page.height + BOUNDS_TOLERANCE):
                raise SymbolLabellingServiceError("LABELLING_LABEL_OUT_OF_BOUNDS")
        legend_ids = {item.catalog_legend_id for item in data.items if item.catalog_legend_id}
        if repository.existing_legend_ids(session, legend_ids) != legend_ids:
            raise SymbolLabellingServiceError("LABELLING_UNKNOWN_LEGEND")
        # A duplicate catalog entry (same name, another legend sheet) is stored as its canonical
        # entry, so every symbol has one id in the labels and in training exports.
        canonical = repository.canonical_legend_ids(session) if legend_ids else {}
        items = [item.model_copy(update={"catalog_legend_id": canonical[item.catalog_legend_id]})
                 if item.catalog_legend_id else item for item in data.items]
        payload = _canonical_items(items)
        revision = repository.add_and_flush(session, LabellingRevision(
            page_id=page.id, revision_number=latest_number + 1, author_user_id=current_user.id,
            marked_complete=data.mark_complete, annotation_count=len(data.items),
            payload_sha256=hashlib.sha256(payload.encode()).hexdigest(), annotations_json=payload))
        activity_log.record(session, current_user, "SYMBOL_LABELS_SAVED", "labelling_page", page.id,
                            f"Revision {revision.revision_number}: {len(data.items)} labels"
                            + (", marked complete" if data.mark_complete else ""))
        session.commit()
        session.refresh(revision)
        return _revision_read(revision)
    except SymbolLabellingServiceError:
        session.rollback()
        raise
    except IntegrityError:
        session.rollback()
        raise SymbolLabellingServiceError("LABELLING_REVISION_CONFLICT") from None
    except SQLAlchemyError:
        session.rollback()
        raise SymbolLabellingServiceError("LABELLING_UNAVAILABLE") from None


def approve_revision(session: Session, *, current_user: User, page_id: int, revision_id: int) -> dict:
    if not capabilities(session, current_user).can_approve:
        raise SymbolLabellingServiceError("LABELLING_FORBIDDEN")
    try:
        page = repository.get_page(session, page_id, for_update=True)
        if page is None:
            raise SymbolLabellingServiceError("LABELLING_PAGE_NOT_FOUND")
        revision = repository.get_revision(session, revision_id)
        if revision is None or revision.page_id != page.id:
            raise SymbolLabellingServiceError("LABELLING_REVISION_NOT_FOUND")
        latest = repository.latest_revisions(session, [page.id]).get(page.id)
        if latest is None or latest.id != revision.id:
            raise SymbolLabellingServiceError("LABELLING_APPROVAL_NOT_LATEST")
        if not revision.marked_complete:
            raise SymbolLabellingServiceError("LABELLING_APPROVAL_INCOMPLETE")
        if revision.author_user_id == current_user.id:
            raise SymbolLabellingServiceError("LABELLING_APPROVAL_SELF_AUTHORED")
        page.approved_revision_id = revision.id
        page.approved_by_user_id = current_user.id
        page.approved_at = datetime.now().replace(microsecond=0)  # local time, like every date the app shows
        activity_log.record(session, current_user, "SYMBOL_LABELS_APPROVED", "labelling_page", page.id,
                            f"Approved revision {revision.revision_number} ({revision.annotation_count} labels)")
        session.commit()
        return {"revision_id": revision.id, "approved_by_user_id": current_user.id,
                "approved_at": page.approved_at, "is_latest": True}
    except SymbolLabellingServiceError:
        session.rollback()
        raise
    except SQLAlchemyError:
        session.rollback()
        raise SymbolLabellingServiceError("LABELLING_UNAVAILABLE") from None


def _stored_path(processed_directory: Path, page: LabellingPage) -> Path:
    root = processed_directory.resolve(strict=False)
    path = (root / page.storage_reference).resolve(strict=False)
    if not path.is_relative_to(root / STORAGE_FOLDER):
        raise SymbolLabellingServiceError("LABELLING_IMAGE_UNAVAILABLE")
    return path


def get_page_image(session: Session, *, current_user: User, processed_directory: Path,
                   page_id: int) -> PageImage:
    _require_reader(session, current_user)
    try:
        page = repository.get_page(session, page_id)
    except SQLAlchemyError:
        session.rollback()
        raise SymbolLabellingServiceError("LABELLING_UNAVAILABLE") from None
    if page is None:
        raise SymbolLabellingServiceError("LABELLING_PAGE_NOT_FOUND")
    path = _stored_path(processed_directory, page)
    try:
        if not path.is_file() or path.stat().st_size > MAXIMUM_PAGE_BYTES:
            raise SymbolLabellingServiceError("LABELLING_IMAGE_UNAVAILABLE")
        content = path.read_bytes()
    except OSError:
        raise SymbolLabellingServiceError("LABELLING_IMAGE_UNAVAILABLE") from None
    if hashlib.sha256(content).hexdigest() != page.source_sha256:
        raise SymbolLabellingServiceError("LABELLING_IMAGE_UNAVAILABLE")
    return PageImage(content=content, media_type=page.media_type)


# Detector suggestions (SD6 pre-labelling). Generated offline by
# scripts/suggest_labelling_labels.py into private storage beside the page
# images. Offered only on training sets, so test and validation answer keys
# are never anchored to the model. A suggestion is never a label: it enters a
# revision only when a labeller accepts it, and still needs approval.
def suggestions_path(processed_directory: Path, page: LabellingPage) -> Path:
    root = processed_directory.resolve(strict=False)
    return root / STORAGE_FOLDER / str(page.set_id) / SUGGESTIONS_FOLDER / f"{page.id}.json"


def suggestions_document(page: LabellingPage, *, detector: dict[str, str], generated_at: datetime,
                         items: list[LabellingSuggestion]) -> dict:
    return {"schema": SUGGESTIONS_SCHEMA, "page_id": page.id, "page_sha256": page.source_sha256,
            "width": page.width, "height": page.height, "detector": detector,
            "generated_at": generated_at.isoformat(), "items": [item.model_dump() for item in items]}


def get_page_suggestions(session: Session, *, current_user: User, processed_directory: Path,
                         page_id: int) -> dict:
    _require_reader(session, current_user)
    try:
        page = repository.get_page(session, page_id)
        if page is None:
            raise SymbolLabellingServiceError("LABELLING_PAGE_NOT_FOUND")
        if page.page_kind != "layout":
            raise SymbolLabellingServiceError("LABELLING_LEGEND_PAGE_NOT_LABELLABLE")
        if repository.get_set(session, page.set_id).purpose != "training":
            raise SymbolLabellingServiceError("LABELLING_SUGGESTIONS_NOT_ALLOWED")
        path = suggestions_path(processed_directory, page)
        try:
            if not path.is_file():
                return {"page_id": page.id, "available": False, "items": []}
            if path.stat().st_size > MAXIMUM_SUGGESTION_BYTES:
                raise SymbolLabellingServiceError("LABELLING_SUGGESTIONS_STALE")
            document = json.loads(path.read_text(encoding="utf-8"))
            if (not isinstance(document, dict) or document.get("schema") != SUGGESTIONS_SCHEMA
                    or document.get("page_id") != page.id or document.get("page_sha256") != page.source_sha256
                    or (document.get("width"), document.get("height")) != (page.width, page.height)):
                raise SymbolLabellingServiceError("LABELLING_SUGGESTIONS_STALE")
            items = [LabellingSuggestion.model_validate(row) for row in document["items"]]
            detector = {str(key): str(value) for key, value in dict(document["detector"]).items()}
            generated_at = datetime.fromisoformat(document["generated_at"])
        except SymbolLabellingServiceError:
            raise
        except (OSError, ValueError, TypeError, KeyError):
            raise SymbolLabellingServiceError("LABELLING_SUGGESTIONS_STALE") from None
        if (len({item.id for item in items}) != len(items)
                or any(item.x + item.width > page.width + BOUNDS_TOLERANCE
                       or item.y + item.height > page.height + BOUNDS_TOLERANCE for item in items)):
            raise SymbolLabellingServiceError("LABELLING_SUGGESTIONS_STALE")
        legend_ids = {item.catalog_legend_id for item in items}
        if repository.existing_legend_ids(session, legend_ids) != legend_ids:
            raise SymbolLabellingServiceError("LABELLING_SUGGESTIONS_STALE")
        canonical = repository.canonical_legend_ids(session) if legend_ids else {}
        items = [item.model_copy(update={"catalog_legend_id": canonical[item.catalog_legend_id]}) for item in items]
        return {"page_id": page.id, "available": True, "detector": detector,
                "generated_at": generated_at, "items": items}
    except SQLAlchemyError:
        session.rollback()
        raise SymbolLabellingServiceError("LABELLING_UNAVAILABLE") from None


def export_set(session: Session, *, current_user: User, set_id: int) -> dict:
    """Approved, current revisions only; everything else is listed as pending."""
    _require_reader(session, current_user)
    try:
        labelling_set = repository.get_set(session, set_id)
        if labelling_set is None:
            raise SymbolLabellingServiceError("LABELLING_SET_NOT_FOUND")
        pages = repository.list_pages(session, set_id)
        latest = repository.latest_revisions(session, [page.id for page in pages])
        canonical = repository.canonical_legend_ids(session)
        approved, pending = [], []
        for page in pages:
            if page.page_kind != "layout":
                continue
            revision = latest.get(page.id)
            if revision is None or page.approved_revision_id != revision.id:
                pending.append({"page_id": page.id, "source_sha256": page.source_sha256,
                                "state": _state(page, revision)})
                continue
            items = json.loads(revision.annotations_json)
            legend_ids = {item["catalog_legend_id"] for item in items if "catalog_legend_id" in item}
            legends = repository.legends_by_id(session, legend_ids | {canonical.get(i, i) for i in legend_ids})
            for item in items:
                legend = legends.get(item.get("catalog_legend_id"))
                if legend is not None:
                    item["catalog_legend_name"] = legend.name
                    item["catalog_class_id"] = legend.class_id
                    # Older revisions may hold a duplicate entry; name its canonical symbol too.
                    main = legends[canonical.get(legend.id, legend.id)]
                    item["canonical_legend_id"] = main.id
                    item["canonical_legend_name"] = main.name
            approved.append({
                "page_id": page.id, "project_group": page.project_group,
                "source_sha256": page.source_sha256, "width": page.width, "height": page.height,
                "revision_id": revision.id, "revision_number": revision.revision_number,
                "payload_sha256": revision.payload_sha256, "author_user_id": revision.author_user_id,
                "approved_by_user_id": page.approved_by_user_id,
                "approved_at": page.approved_at.isoformat() if page.approved_at else None,
                "items": items})
        return {"format": "ved-symbol-labelling-export-v1",
                "set": {"id": labelling_set.id, "name": labelling_set.name,
                        "purpose": labelling_set.purpose,
                        "split_record_sha256": labelling_set.split_record_sha256},
                "approved_pages": approved, "pending_pages": pending}
    except SQLAlchemyError:
        session.rollback()
        raise SymbolLabellingServiceError("LABELLING_UNAVAILABLE") from None


@dataclass(frozen=True)
class PageSource:
    path: Path
    page_kind: str
    project_group: str
    expected_sha256: str


def _inspect_image(content: bytes) -> tuple[str, int, int]:
    """Decode-check an upload: JPEG or PNG only, bounded pixel count."""
    import io
    import warnings

    from PIL import Image, UnidentifiedImageError

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(content)) as image:
                image_format, (width, height) = image.format, image.size
                if width * height > MAXIMUM_PAGE_PIXELS:
                    raise SymbolLabellingServiceError("LABELLING_UPLOAD_INVALID")
                image.verify()
            # Browsers draw JPEGs upright from their EXIF orientation, so labels
            # live in that upright frame (as the app's normalization does).
            # verify() must be the first call, so the orientation needs a reopen.
            with Image.open(io.BytesIO(content)) as image:
                if image.getexif().get(EXIF_ORIENTATION) in SWAPPED_ORIENTATIONS:
                    width, height = height, width
    except SymbolLabellingServiceError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError,
            Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise SymbolLabellingServiceError("LABELLING_UPLOAD_INVALID") from None
    extension = {"JPEG": ".jpg", "PNG": ".png"}.get(image_format)
    if extension is None or width <= 0 or height <= 0:
        raise SymbolLabellingServiceError("LABELLING_UPLOAD_INVALID")
    return extension, width, height


def _store_page(session: Session, *, labelling_set: LabellingSet, processed_directory: Path,
                content: bytes, page_kind: str, project_group: str, display_order: int,
                written: list[Path]) -> LabellingPage:
    """Store one verified page verbatim in private storage and record it."""
    if page_kind not in ("layout", "legend") or not PROJECT_GROUP.fullmatch(project_group):
        raise SymbolLabellingServiceError("LABELLING_UPLOAD_INVALID")
    extension, width, height = _inspect_image(content)
    digest = hashlib.sha256(content).hexdigest()
    if repository.find_page_by_source(session, labelling_set.id, digest) is not None:
        raise SymbolLabellingServiceError("LABELLING_PAGE_DUPLICATE")
    root = processed_directory.resolve(strict=False)
    target = root / STORAGE_FOLDER / str(labelling_set.id) / f"{digest}{extension}"
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.exists():
        target.write_bytes(content)
        written.append(target)
    return repository.add_and_flush(session, LabellingPage(
        set_id=labelling_set.id, page_kind=page_kind, project_group=project_group,
        source_sha256=digest, storage_reference=target.relative_to(root).as_posix(),
        media_type=MEDIA_TYPES[extension], width=width, height=height, display_order=display_order))


def _discard(written: list[Path]) -> None:
    for path in written:
        path.unlink(missing_ok=True)
        if path.parent.is_dir() and not any(path.parent.iterdir()):
            path.parent.rmdir()


def _require_set_manager(user: User) -> None:
    """Sets and their pages define the frozen test/training split, so only Admin manages them."""
    if user.role is None or user.role.name != "ADMIN":
        raise SymbolLabellingServiceError("LABELLING_FORBIDDEN")


def create_set(session: Session, *, current_user: User, name: str, purpose: str) -> dict:
    _require_set_manager(current_user)
    try:
        if repository.find_set_by_name(session, name) is not None:
            raise SymbolLabellingServiceError("LABELLING_SET_NAME_CONFLICT")
        labelling_set = repository.add_and_flush(session, LabellingSet(
            name=name, purpose=purpose, created_by_user_id=current_user.id))
        activity_log.record(session, current_user, "LABELLING_SET_CREATED", "labelling_set",
                            labelling_set.id, f"{name} ({purpose})")
        session.commit()
        session.refresh(labelling_set)
        return _set_summary(labelling_set, [], {})
    except SymbolLabellingServiceError:
        session.rollback()
        raise
    except IntegrityError:
        session.rollback()
        raise SymbolLabellingServiceError("LABELLING_SET_NAME_CONFLICT") from None
    except SQLAlchemyError:
        session.rollback()
        raise SymbolLabellingServiceError("LABELLING_UNAVAILABLE") from None


def add_uploaded_page(session: Session, *, current_user: User, processed_directory: Path,
                      set_id: int, content: bytes, page_kind: str, project_group: str) -> dict:
    """Admin browser upload: the file is decode-checked and stored verbatim."""
    _require_set_manager(current_user)
    written: list[Path] = []
    try:
        labelling_set = repository.get_set(session, set_id)
        if labelling_set is None:
            raise SymbolLabellingServiceError("LABELLING_SET_NOT_FOUND")
        order = repository.next_display_order(session, set_id)
        page = _store_page(session, labelling_set=labelling_set, processed_directory=processed_directory,
                           content=content, page_kind=page_kind, project_group=project_group,
                           display_order=order, written=written)
        activity_log.record(session, current_user, "LABELLING_PAGE_UPLOADED", "labelling_set",
                            labelling_set.id, f"{page_kind} page for {project_group} ({page.width}x{page.height})")
        session.commit()
        session.refresh(page)
        return _page_summary(page, None)
    except SymbolLabellingServiceError:
        session.rollback()
        _discard(written)
        raise
    except IntegrityError:
        session.rollback()
        _discard(written)
        raise SymbolLabellingServiceError("LABELLING_PAGE_DUPLICATE") from None
    except (SQLAlchemyError, OSError):
        session.rollback()
        _discard(written)
        raise SymbolLabellingServiceError("LABELLING_UNAVAILABLE") from None


def register_set(session: Session, *, actor: User, processed_directory: Path, name: str,
                 purpose: str, sources: list[PageSource],
                 split_record_sha256: str | None = None) -> LabellingSet:
    """Offline registration (CLI). Copies each hash-verified source verbatim into
    private processed storage; the source files are never modified."""
    if actor.role is None or actor.role.name != "ADMIN":
        raise SymbolLabellingServiceError("LABELLING_FORBIDDEN")
    if repository.find_set_by_name(session, name) is not None:
        raise ValueError("A labelling set with this name already exists.")
    written: list[Path] = []
    try:
        labelling_set = repository.add_and_flush(session, LabellingSet(
            name=name, purpose=purpose, split_record_sha256=split_record_sha256,
            created_by_user_id=actor.id))
        for order, source in enumerate(sources, start=1):
            content = source.path.read_bytes()
            if hashlib.sha256(content).hexdigest() != source.expected_sha256:
                raise ValueError(f"Source hash mismatch for page {order}.")
            _store_page(session, labelling_set=labelling_set, processed_directory=processed_directory,
                        content=content, page_kind=source.page_kind, project_group=source.project_group,
                        display_order=order, written=written)
        activity_log.record(session, actor, "LABELLING_SET_REGISTERED", "labelling_set",
                            labelling_set.id, f"{name}: {len(sources)} pages ({purpose})")
        session.commit()
        return labelling_set
    except BaseException:
        session.rollback()
        _discard(written)
        raise
