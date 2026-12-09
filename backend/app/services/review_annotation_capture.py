"""Immutable capture of saved human corrections, separate from inference and training.

Point annotations stay points. A partly reviewed page is useful correction data,
but is never silently converted to detector boxes, empty-background truth, or a
gold/training manifest. This module performs no database writes.
"""
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
import json

from sqlalchemy import select

from app.core.config import REPOSITORY_ROOT, get_processed_directory
from app.models import FloorPlan, FloorPlanInterpretationReview, FloorPlanInterpretationRun, SymbolLegend
from app.services.demo_interpretation_service import _candidate, _review_document
from app.services.processing_artifact_service import resolve_trusted_processing_artifact


CAPTURE_ROOT = REPOSITORY_ROOT / 'storage/training/reviewed-drafts'
POSITIVE_DISPOSITIONS = {'accepted', 'corrected', 'added'}


def _json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2, allow_nan=False) + '\n').encode('utf-8')


def capture_review_annotations(session, *, floor_plan_id, review_id=None):
    query = (select(FloorPlanInterpretationReview)
             .join(FloorPlanInterpretationRun)
             .where(FloorPlanInterpretationRun.floor_plan_id == floor_plan_id))
    if review_id is not None:
        query = query.where(FloorPlanInterpretationReview.id == review_id)
    review = session.scalar(query.order_by(FloorPlanInterpretationReview.id.desc()).limit(1))
    if review is None:
        raise ValueError('No saved review exists for this floor plan.')
    run = session.get(FloorPlanInterpretationRun, review.interpretation_run_id)
    candidate, document = _candidate(run), _review_document(review)
    if document.get('candidate_run_id') != run.candidate_run_id:
        raise ValueError('Review does not belong to the recorded candidate.')
    artifact = resolve_trusted_processing_artifact(session,
        floor_plan_id=floor_plan_id, processing_job_id=run.processing_job_id,
        floor_plan_page_id=run.floor_plan_page_id, artifact_kind='normalized_image',
        processed_directory=get_processed_directory())
    provenance = candidate.provenance
    if (artifact.record.id != run.source_artifact_id
            or artifact.record.sha256 != provenance.source_artifact_sha256
            or artifact.record.pixel_width != provenance.expected_width_pixels
            or artifact.record.pixel_height != provenance.expected_height_pixels):
        raise ValueError('Review source frame does not match the registered image.')
    legend_ids = {r.get('symbol_legend_id') for r in document.get('symbols', []) if r.get('symbol_legend_id')}
    legends = {r.id: r for r in session.scalars(select(SymbolLegend).where(SymbolLegend.id.in_(legend_ids)))}
    layers = {}
    for name in ('symbols', 'walls', 'rooms', 'openings', 'observed_wiring'):
        rows = document.get(name, [])
        if not isinstance(rows, list):
            raise ValueError('Saved annotation layer must be a list.')
        positives, rejected, unresolved = [], [], []
        for row in rows:
            # Preserve authored geometry/attributes verbatim, including source
            # units. An icon's visual dimensions are NOT a labeled device box.
            item = dict(row)
            if name == 'symbols' and row.get('disposition') in POSITIVE_DISPOSITIONS:
                legend = legends.get(row.get('symbol_legend_id'))
                if legend is None or row.get('class_id') != legend.class_id or row.get('class_name') != legend.name:
                    raise ValueError('Authored device has no exact catalog legend identity.')
                item['annotation_geometry'] = 'point' if not row.get('bounds') else 'authored_bounds'
                item['model_class_id'] = None  # Catalog IDs are not checkpoint indices.
            target = (rejected if row.get('disposition') == 'rejected' else positives
                      if row.get('disposition') in POSITIVE_DISPOSITIONS else unresolved)
            target.append(item)
        layers[name] = dict(annotations=positives, rejected_observations=rejected, unresolved=unresolved)
    if not any(layer['annotations'] for layer in layers.values()):
        raise ValueError('The saved review contains no positive annotations.')
    plan = session.get(FloorPlan, floor_plan_id)
    capture_id = f'plan-{floor_plan_id}-review-{review.id}-{review.review_sha256[:16]}'
    files = {
        'source.png': artifact.content,
        'source-review.json': review.review_json.encode('utf-8'),
        'source-candidate.json': run.candidate_json.encode('utf-8'),
        'legend-registry.json': _json_bytes([dict(id=r.id, catalog_class_id=r.class_id,
            name=r.name, active_at_capture=r.is_active) for r in sorted(legends.values(), key=lambda r: r.id)]),
        'annotations.json': _json_bytes(dict(schema='ved-saved-review-annotations-v1',
            coordinate_space='source_pixel_top_left', layers=layers,
            generated_wiring_excluded=len(document.get('generated_wiring', [])),
            unknown_area_policy='unlabeled_not_negative',
            rejected_observation_policy='not_background_truth')),
    }
    manifest = dict(schema='ved-review-correction-capture-v1', capture_id=capture_id,
        captured_at=datetime.now(timezone.utc).isoformat(),
        floor_plan_id=floor_plan_id, project_id=plan.project_floor.project_id,
        project_floor_id=plan.project_floor_id, processing_job_id=run.processing_job_id,
        interpretation_run_id=run.id, candidate_run_id=run.candidate_run_id,
        review_id=review.id, review_revision=review.revision_number,
        reviewed_by_user_id=review.reviewed_by_user_id, review_sha256=review.review_sha256,
        candidate_sha256=run.candidate_sha256, source_sha256=provenance.source_sha256,
        source_artifact_id=artifact.record.id, source_artifact_sha256=artifact.record.sha256,
        source_plane=candidate.payload.source_plane.model_dump(),
        # No dataset-approval flag: a designer's review document is not an approval
        # authority, so reading one from it would only mislead (PRE10).
        review_complete=review.review_complete, approved_for_layout=review.approved_for_layout,
        training_ready=False, production_approved=False, split='unassigned',
        limitations=['Correction archive only; independent dataset approval and complete page review required.',
                     'Point labels are not detector bounding boxes; no boxes inferred from icons.',
                     'Generated routing is not observed wiring truth; unreviewed regions are not negatives.'],
        counts={name: dict(positive=len(layer['annotations']), rejected=len(layer['rejected_observations']),
                           unresolved=len(layer['unresolved'])) for name, layer in layers.items()},
        symbol_dispositions=dict(Counter(row.get('disposition') for row in document.get('symbols', []))),
        files={name: dict(sha256=sha256(content).hexdigest(), bytes=len(content)) for name, content in files.items()})
    destination = CAPTURE_ROOT / capture_id
    CAPTURE_ROOT.mkdir(parents=True, exist_ok=True)
    if (destination / 'manifest.json').exists():
        existing = json.loads((destination / 'manifest.json').read_text(encoding='utf-8'))
        if existing['files'] != manifest['files'] or existing['review_sha256'] != review.review_sha256:
            raise ValueError('An immutable capture already exists with different content.')
        for name, info in existing['files'].items():
            if sha256((destination / name).read_bytes()).hexdigest() != info['sha256']:
                raise ValueError('Existing annotation capture failed integrity validation.')
        return destination, existing
    # The manifest is the completion marker. Exclusive creation prevents an
    # existing immutable revision from being overwritten; an interrupted copy
    # can resume only when its already written bytes match this exact revision.
    destination.mkdir(exist_ok=True)
    for name, content in files.items():
        path = destination / name
        if path.exists():
            if path.read_bytes() != content:
                raise ValueError('Incomplete capture has conflicting content.')
        else:
            with path.open('xb') as stream:
                stream.write(content)
    with (destination / 'manifest.json').open('xb') as stream:
        stream.write(_json_bytes(manifest))
    return destination, manifest
