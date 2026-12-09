"""Exclude unreliable development predictions without manufacturing a class."""
import json
import re

from app.ai.floor_plan_interpretation.candidate import CandidateWarning


CONFIGURATION = dict(version='annotation-dominance-exclusion-v2', minimum_markers=4,
                     maximum_marker_fraction=.60)


def source_connection_symbols(payload):
    """Only retained device candidates may seed observed wiring recovery."""
    result = []
    for symbol in payload.symbols.items:
        name = symbol.training_legend.name if symbol.training_legend else symbol.observed_label or ''
        if re.search(r'raceway conduit', name, re.I):
            continue
        if not re.search(r'home.?run|circuit.*notation', name, re.I):
            result.append(symbol)
    return result


def with_symbol_quality_gate(payload):
    symbols = payload.symbols.items
    markers = [s for s in symbols if re.search(
        r'home.?run|circuit.*notation',
        s.training_legend.name if s.training_legend else s.observed_label or '', re.I)]
    if (len(markers) < CONFIGURATION['minimum_markers']
            or len(markers) < len(symbols) * CONFIGURATION['maximum_marker_fraction']):
        return payload
    # Keep excluded observations as diagnostics, never as unclassified devices,
    # wire anchors or dataset positives. This does not relabel them as outlets.
    excluded = {f'symbol:{s.id}' for s in markers}
    scores = {}
    warnings = []
    for warning in payload.warnings:
        refs = tuple(ref for ref in warning.entity_refs if ref not in excluded)
        if warning.code == 'experimental_detector_score' and set(warning.entity_refs) & excluded:
            score = re.search(r'\bscore ([0-9.]+)', warning.message)
            for ref in warning.entity_refs:
                scores[ref] = float(score[1]) if score else None
        elif refs or not warning.entity_refs:
            warnings.append(warning.model_copy(update={'entity_refs': refs}))
    for symbol in markers:
        raw = dict(excluded_prediction=symbol.model_dump(mode='json'),
                   detector_score=scores.get(f'symbol:{symbol.id}'),
                   reason='annotation_dominated_result', training_target=False)
        warnings.append(CandidateWarning(code='excluded_symbol_prediction', severity='info',
            message=json.dumps(raw, separators=(',', ':'))))
    if len(warnings) < 256:
        warnings.append(CandidateWarning(code='unreliable_circuit_markers_excluded', severity='warning',
            message=f'{len(markers)} unreliable circuit-marker predictions were excluded from devices '
                    'and wiring recovery. Raw classes, scores and bounds remain diagnostic observations, '
                    'not training labels. No replacement device class was inferred.'))
    return type(payload).model_validate(payload.model_copy(update={
        'document_state': 'partial', 'warnings': tuple(warnings),
        'symbols': payload.symbols.model_copy(update={
            'state': 'partial', 'items': tuple(s for s in symbols if f'symbol:{s.id}' not in excluded)}),
    }).model_dump())
