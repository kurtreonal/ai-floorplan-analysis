"""Reads walls, rooms, symbols and wires from one page or one marked area."""
from __future__ import annotations

from io import BytesIO
import cv2
import numpy as np
from PIL import Image

from app.ai.floor_plan_interpretation.baseline_cv import interpret_floor_plan_baseline
from app.ai.floor_plan_interpretation.baseline_cv import BaselineCVError, with_final_wall_rooms
from app.ai.floor_plan_interpretation.chromatic_walls import with_chromatic_wall_evidence
from app.ai.floor_plan_interpretation.switch_semantics import with_switch_gang_proposals
from app.ai.floor_plan_interpretation.automatic_wiring import with_automatic_wiring, with_fixture_wall_conflicts
from app.ai.floor_plan_interpretation import multiclass_symbol_detector as multiclass
from app.ai.floor_plan_interpretation.experimental_pull_station import (
    ExperimentalLocatorUnavailable, LOCAL_SOURCE, locate, with_pull_station_proposals,
)
from app.ai.floor_plan_interpretation.experimental_symbol_detector import (
    ExperimentalDetectorUnavailable, locate as locate_trained_symbols, with_trained_symbol_proposals,
)
from app.ai.floor_plan_interpretation.drawing_region import interpret_drawing_region, restore_region_predictions
from app.ai.floor_plan_interpretation.pdf_wall_evidence import with_pdf_wall_evidence
from app.ai.floor_plan_interpretation.pdf_wall_recognition import with_pdf_wall_recognition
from app.ai.floor_plan_interpretation.pdf_observed_wiring import with_pdf_observed_wiring
from app.ai.floor_plan_interpretation.scoped_analysis import failed_geometry_payload, failed_wiring_payload
from app.services.interpretation_job_storage import InterpretationProcessingError


def _interpret_cv_scope(rgb, *, region, experimental, trained, general, linked, pdf_index=None):
    """Run ALL evidence stages under one view identity before any merging."""
    def geometry(image,**kwargs):
        try:return interpret_floor_plan_baseline(image,**kwargs)
        except BaselineCVError as error:
            if error.code!='INFERENCE_FAILED':raise
            return failed_geometry_payload(image.shape[1],image.shape[0])
    payload = (interpret_drawing_region(rgb, region=region,
               interpreter=lambda image: geometry(image,selected_drawing=True))
               if region is not None else geometry(rgb))
    if experimental:
        try:
            payload = with_pull_station_proposals(payload, locate(rgb, LOCAL_SOURCE))
        except ExperimentalLocatorUnavailable as error:
            raise InterpretationProcessingError(str(error)) from None
    if trained:
        try:
            if general:
                detector_rgb = (rgb[region.y:region.y + region.height, region.x:region.x + region.width].copy()
                                if region is not None else rgb)
                proposals, truncated = multiclass.locate(detector_rgb)
                if region is not None:
                    proposals = restore_region_predictions(proposals, region=region,source_plane=payload.source_plane)
                payload = multiclass.with_proposals(payload, proposals, truncated)
            else:
                proposals, truncated = locate_trained_symbols(rgb, linked=True) if linked else locate_trained_symbols(rgb)
                payload = with_trained_symbol_proposals(payload, proposals, truncated, linked=True) if linked else with_trained_symbol_proposals(payload, proposals, truncated)
        except ExperimentalDetectorUnavailable as error:
            raise InterpretationProcessingError(str(error)) from None
    if region is not None:
        # Trained score/overview evidence stays intact; retain the view identity too.
        plan_refs=tuple(f'region:{r.id}' for r in payload.regions if r.kind=='plan_region')
        symbols=tuple(s.model_copy(update={'evidence_refs':tuple(sorted(set(s.evidence_refs+plan_refs)))})
                      for s in payload.symbols.items)
        payload=type(payload).model_validate(payload.model_copy(update={
            'symbols':payload.symbols.model_copy(update={'items':symbols})}).model_dump())
    payload = with_switch_gang_proposals(payload)
    payload = with_chromatic_wall_evidence(payload, rgb)
    payload = with_fixture_wall_conflicts(payload)
    if pdf_index is not None:
        payload=with_pdf_wall_evidence(payload,rgb,pdf_index)
        payload=with_pdf_wall_recognition(payload,rgb,pdf_index)
    payload = with_final_wall_rooms(payload)
    try:payload=with_automatic_wiring(payload, rgb)
    except (ValueError,RuntimeError,cv2.error):payload=failed_wiring_payload(payload)
    payload=with_pdf_observed_wiring(payload,rgb,pdf_index) if pdf_index is not None else payload
    from app.ai.ocr.dimensions import with_dimension_ocr
    try:return with_dimension_ocr(payload,rgb,region=region)
    except (ValueError,cv2.error):return payload


def _decode_rgb(content: bytes) -> np.ndarray:
    try:
        with Image.open(BytesIO(content)) as image:
            if image.format != "PNG":
                raise ValueError
            rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
            # Preserve pre-annotation pixels for every evidence provider. Any
            # provider needing an editable raster must explicitly make a copy;
            # rendered detection/review overlays must never feed wiring CV.
            rgb.setflags(write=False)
    except Exception:
        raise InterpretationProcessingError("NORMALIZED_IMAGE_INVALID") from None
    return rgb
