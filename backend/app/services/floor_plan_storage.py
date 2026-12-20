from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from uuid import uuid4

from sqlalchemy.orm import Session

from app.models import FloorPlan
from app.repositories.floor_plan_repository import add_floor_plan
from app.services.upload_validation import validate_floor_plan_upload
from app.services.source_identity import persist_source_identity, verified_source_identity


ORIGINALS_DIRECTORY_NAME = "originals"
MAX_STORAGE_NAME_ATTEMPTS = 5

ERROR_MESSAGES = {
    "UPLOAD_DIRECTORY_UNAVAILABLE": "The upload directory is unavailable.",
    "ORIGINAL_FILENAME_INVALID": "The original floor-plan filename is invalid.",
    "ORIGINAL_FILENAME_TOO_LONG": "The original floor-plan filename is too long.",
    "STORAGE_PATH_INVALID": "The floor-plan storage path is invalid.",
    "STORAGE_NAME_ALLOCATION_FAILED": (
        "A unique floor-plan storage name could not be allocated."
    ),
    "ORIGINAL_FILE_WRITE_FAILED": "The original floor-plan file could not be stored.",
    "FLOOR_PLAN_RECORD_FAILED": "The floor-plan record could not be saved.",
    "STORED_FILE_CLEANUP_FAILED": (
        "A failed floor-plan operation could not be cleaned up safely."
    ),
}


@dataclass(frozen=True)
class StoredOriginalFloorPlan:
    absolute_path: Path
    storage_reference: str
    stored_filename: str
    file_size: int


class FloorPlanStorageError(RuntimeError):
    def __init__(
        self,
        code: str,
        message: str,
        details: dict[str, object] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = dict(details or {})


def _storage_error(
    code: str,
    *,
    details: dict[str, object] | None = None,
) -> FloorPlanStorageError:
    return FloorPlanStorageError(code, ERROR_MESSAGES[code], details)


def _safe_original_basename(filename: str) -> str:
    if "\x00" in filename:
        raise _storage_error("ORIGINAL_FILENAME_INVALID")

    basename = filename.replace("\\", "/").rsplit("/", 1)[-1].strip()
    if not basename or basename in {".", ".."}:
        raise _storage_error("ORIGINAL_FILENAME_INVALID")
    if len(basename) > 255:
        raise _storage_error("ORIGINAL_FILENAME_TOO_LONG")
    return basename


def _prepare_originals_directory(upload_directory: Path) -> Path:
    try:
        upload_root = Path(upload_directory).resolve(strict=False)
    except (OSError, RuntimeError, TypeError, ValueError):
        raise _storage_error("STORAGE_PATH_INVALID") from None

    originals_candidate = upload_root / ORIGINALS_DIRECTORY_NAME
    try:
        upload_root.mkdir(parents=True, exist_ok=True)
        originals_candidate.mkdir(exist_ok=True)
        originals_directory = originals_candidate.resolve(strict=True)
    except (OSError, RuntimeError):
        raise _storage_error("UPLOAD_DIRECTORY_UNAVAILABLE") from None

    if (
        not originals_directory.is_dir()
        or originals_directory.parent != upload_root
    ):
        raise _storage_error("STORAGE_PATH_INVALID")
    return originals_directory


def _remove_stored_file(path: Path) -> None:
    try:
        path.unlink(missing_ok=True)
    except OSError:
        raise _storage_error("STORED_FILE_CLEANUP_FAILED") from None


def _write_original(
    originals_directory: Path,
    *,
    extension: str,
    content: bytes,
) -> StoredOriginalFloorPlan:
    for _ in range(MAX_STORAGE_NAME_ATTEMPTS):
        stored_filename = f"{uuid4().hex}{extension}"
        destination = originals_directory / stored_filename

        if destination.parent != originals_directory:
            raise _storage_error("STORAGE_PATH_INVALID")

        try:
            destination_file = destination.open("xb")
        except FileExistsError:
            continue
        except OSError:
            _remove_stored_file(destination)
            raise _storage_error("ORIGINAL_FILE_WRITE_FAILED") from None

        try:
            with destination_file:
                bytes_written = destination_file.write(content)
                if bytes_written != len(content):
                    raise OSError("incomplete write")
        except Exception:
            _remove_stored_file(destination)
            raise _storage_error("ORIGINAL_FILE_WRITE_FAILED") from None

        return StoredOriginalFloorPlan(
            absolute_path=destination,
            storage_reference=PurePosixPath(
                ORIGINALS_DIRECTORY_NAME,
                stored_filename,
            ).as_posix(),
            stored_filename=stored_filename,
            file_size=len(content),
        )

    raise _storage_error("STORAGE_NAME_ALLOCATION_FAILED")


def store_floor_plan_upload(
    database_session: Session,
    *,
    project_floor_id: int,
    filename: str,
    declared_mime_type: str,
    content: bytes,
    upload_directory: Path,
    max_file_size_bytes: int,
    measurement_settings=None,
    actor_user_id: int | None = None,
    on_stored=None,
) -> FloorPlan:
    """Store an original and own its database commit/rollback boundary."""
    [floor_plan] = store_floor_plan_uploads(
        database_session,
        project_floor_id=project_floor_id,
        files=[(filename, declared_mime_type, content)],
        upload_directory=upload_directory,
        max_file_size_bytes=max_file_size_bytes,
        measurement_settings=measurement_settings,
        actor_user_id=actor_user_id,
        on_stored=(lambda plans: on_stored(plans[0])) if on_stored is not None else None,
    )
    return floor_plan


def store_floor_plan_uploads(
    database_session: Session,
    *,
    project_floor_id: int,
    files: list[tuple[str, str, bytes]],
    upload_directory: Path,
    max_file_size_bytes: int,
    measurement_settings=None,
    actor_user_id: int | None = None,
    on_stored=None,
) -> list[FloorPlan]:
    """Store originals together: one commit, or none and no files left (T2.4 "All" upload).

    files: (filename, declared MIME type, content) per original. Every file and name is
    validated before any is written. A failure while writing removes the originals already
    written; a failure while recording rolls back the session and removes them all. A
    validation or write failure leaves the session to the caller, as for one file.
    """
    validated = [validate_floor_plan_upload(filename=filename, declared_mime_type=mime,
                                            content=content, max_file_size_bytes=max_file_size_bytes)
                 for filename, mime, content in files]
    safe_names = [_safe_original_basename(filename) for filename, _mime, _content in files]
    originals_directory = _prepare_originals_directory(upload_directory)
    written = []
    try:
        for (_filename, _mime, content), checked in zip(files, validated):
            written.append(_write_original(originals_directory, extension=checked.extension, content=content))
    except Exception:
        for stored in written:
            _remove_stored_file(stored.absolute_path)
        raise

    try:
        # Every authenticated upload snapshots the same Admin planning defaults,
        # including Client submissions without a measurement_settings form field.
        if measurement_settings is None and actor_user_id is not None:
            from app.schemas.plan_measurement import PlanMeasurementInput
            measurement_settings = PlanMeasurementInput()
        if measurement_settings is not None and measurement_settings.floor_elevation_meters is not None:
            from app.repositories.plan_measurement_repository import lock_floor
            # Acquire the parent write lock before the new plan's FK insert.
            # Avoid two uploads upgrading shared FK locks on the same floor.
            lock_floor(database_session,project_floor_id)
        persisted = []
        for (_filename, _mime, content), checked, stored, safe_name in zip(files, validated, written, safe_names):
            floor_plan = FloorPlan(
                project_floor_id=project_floor_id,
                original_filename=safe_name,
                storage_path=stored.storage_reference,
                mime_type=checked.mime_type,
                file_size=checked.file_size,
                processing_status="uploaded",
            )
            persisted_floor_plan = add_floor_plan(database_session, floor_plan)
            persist_source_identity(
                database_session,
                floor_plan=persisted_floor_plan,
                identity=verified_source_identity(content=content, validated=checked),
            )
            if measurement_settings is not None:
                from app.services.plan_measurement_service import initial
                initial(database_session,persisted_floor_plan,actor_user_id,measurement_settings,content)
            persisted.append(persisted_floor_plan)
        if on_stored is not None:
            on_stored(persisted)
        database_session.commit()
    except Exception:
        try:
            database_session.rollback()
        except Exception:
            pass
        for stored in written:
            _remove_stored_file(stored.absolute_path)
        raise _storage_error("FLOOR_PLAN_RECORD_FAILED") from None

    return persisted
