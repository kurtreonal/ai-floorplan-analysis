from __future__ import annotations

import hashlib
import json

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import InterpretationPageOutcome, ProcessingJob


BASELINE_PROVIDER = "demo_cv_baseline"


class InterpretationConfigurationError(RuntimeError):
    def __init__(self, code: str):
        self.code = code
        super().__init__(code)


def requested_configuration(settings) -> tuple[str, str, str]:
    provider = BASELINE_PROVIDER
    release = BASELINE_PROVIDER
    from app.ai.floor_plan_interpretation.pdf_evidence import VERSION as pdf_version
    from app.ai.floor_plan_interpretation.pdf_views import VERSION as view_version
    from app.ai.floor_plan_interpretation.pdf_wall_evidence import VERSION as wall_version
    from app.ai.floor_plan_interpretation.pdf_wall_recognition import VERSION as native_wall_version
    from app.ai.floor_plan_interpretation.pdf_observed_wiring import VERSION as native_wiring_version
    from app.ai.floor_plan_interpretation.scoped_analysis import VERSION as pipeline_version, raster_configuration_versions
    values = {"provider": provider, "release": release,
              "raster_pipeline": raster_configuration_versions(),
              "pdf_pipeline": {"source_evidence":pdf_version,"view_scopes":view_version,"wall_evidence":wall_version,
                               "wall_recognition":native_wall_version,"wiring_recognition":native_wiring_version,"orchestration":pipeline_version}}
    digest = hashlib.sha256(
        json.dumps(values, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    return provider, release, digest


def pin_job_configuration(
    session: Session, *, processing_job: ProcessingJob, settings
) -> InterpretationPageOutcome:
    current = session.scalar(
        select(InterpretationPageOutcome)
        .where(InterpretationPageOutcome.processing_job_id == processing_job.id)
        .order_by(InterpretationPageOutcome.page_number.asc())
        .with_for_update()
    )
    if current is None:
        raise InterpretationConfigurationError("PROCESSING_PAGES_NOT_FOUND")
    from app.ai.floor_plan_interpretation import multiclass_symbol_detector as multiclass
    if current.provider == multiclass.PROVIDER:
        if getattr(settings, "app_env", None) != "development":
            raise InterpretationConfigurationError("EXPERIMENTAL_LOCATOR_DISABLED")
        try:
            multiclass.verify_artifacts()
        except ValueError as error:
            raise InterpretationConfigurationError(str(error)) from None
        if current.configuration_sha256 != multiclass.configuration_sha256():
            raise InterpretationConfigurationError("PROCESSING_CONFIGURATION_CONFLICT")
        return current
    from app.ai.floor_plan_interpretation.experimental_pull_station import (
        ExperimentalLocatorUnavailable, LOCAL_SOURCE, PROVIDER as TEMPLATE_PROVIDER,
        configuration_sha256, source_digest,
    )
    if current.provider == TEMPLATE_PROVIDER:
        if getattr(settings, "app_env", None) != "development":
            raise InterpretationConfigurationError("EXPERIMENTAL_LOCATOR_DISABLED")
        try:
            source_digest(LOCAL_SOURCE)
        except ExperimentalLocatorUnavailable as error:
            raise InterpretationConfigurationError(str(error)) from None
        if current.configuration_sha256 != configuration_sha256():
            raise InterpretationConfigurationError("PROCESSING_CONFIGURATION_CONFLICT")
        return current
    from app.ai.floor_plan_interpretation.experimental_symbol_detector import (
        LINKED_PROVIDER, PROVIDER as TRAINED_PROVIDER,
        configuration_sha256 as trained_configuration_sha256,
        linked_configuration_sha256, verify_artifacts, verify_linked_artifacts,
    )
    if current.provider in (TRAINED_PROVIDER, LINKED_PROVIDER):
        if getattr(settings, "app_env", None) != "development":
            raise InterpretationConfigurationError("EXPERIMENTAL_LOCATOR_DISABLED")
        try:
            (verify_linked_artifacts if current.provider == LINKED_PROVIDER else verify_artifacts)()
        except ValueError as error:
            raise InterpretationConfigurationError(str(error)) from None
        expected = (linked_configuration_sha256() if current.provider == LINKED_PROVIDER
                    else trained_configuration_sha256())
        if current.configuration_sha256 != expected:
            raise InterpretationConfigurationError("PROCESSING_CONFIGURATION_CONFLICT")
        return current
    provider, release, digest = requested_configuration(settings)
    if current is not None:
        if current.configuration_sha256 is not None and current.configuration_sha256 != digest:
            raise InterpretationConfigurationError(
                "PROCESSING_CONFIGURATION_CONFLICT"
            )
        if current.configuration_sha256 is None:
            outcomes = session.scalars(
                select(InterpretationPageOutcome)
                .where(InterpretationPageOutcome.processing_job_id == processing_job.id)
                .with_for_update()
            ).all()
            for outcome in outcomes:
                outcome.provider = provider
                outcome.model_release_id = release
                outcome.configuration_sha256 = digest
    session.flush()
    return current
