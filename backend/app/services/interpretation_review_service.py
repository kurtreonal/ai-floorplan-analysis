"""Checks a Designer's review of a plan and saves it as a new revision."""
from __future__ import annotations

import json
from hashlib import sha256
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.models import FloorPlan, FloorPlanInterpretationReview, FloorPlanInterpretationRun, ProjectFloor, SymbolLegend, User
from app.repositories import review_working_copy_repository
from app.repositories.floor_plan_interpretation_repository import add_review, find_latest_review, next_review_revision
from app.schemas.plan_interpretation import PlanReviewRequest
from app.services.wiring_legend_service import annotate_wiring
from app.routing.endpoint_connections import connect_touching_endpoints
from app.geometry.device_mounting import mounting_document
from app.services.interpretation_records import (
    PlanInterpretationError, PlanInterpretationRecord, _routing_context, _fail, _candidate, _review_document,
    _authorized_run,
)


def _unique_ids(values: list[object], label: str) -> None:
    identifiers = [value.id for value in values]
    if len(identifiers) != len(set(identifiers)):
        _fail(f"DUPLICATE_{label}_IDENTITY")


def _validate_bounds(point, *, width: int, height: int) -> None:
    if not (0 <= float(point.x) <= width and 0 <= float(point.y) <= height):
        _fail("REVIEW_COORDINATE_OUT_OF_BOUNDS")


def append_interpretation_review(
    session: Session,
    *,
    current_user: User,
    floor_plan_id: int,
    payload: PlanReviewRequest,
) -> PlanInterpretationRecord:
    try:
        run = _authorized_run(
            session,
            current_user=current_user,
            floor_plan_id=floor_plan_id,
            write=True,
        )
        candidate = _candidate(run)
        if payload.candidate_run_id != run.candidate_run_id:
            _fail("STALE_INTERPRETATION_RUN")
        latest = find_latest_review(session, interpretation_run_id=run.id)
        latest_revision = None if latest is None else latest.revision_number
        if payload.expected_revision_number != latest_revision:
            _fail("STALE_REVIEW_REVISION")

        _unique_ids(payload.walls, "WALL")
        _unique_ids(payload.rooms, "ROOM")
        _unique_ids([*payload.symbols, *payload.proposed_symbols], "SYMBOL")
        _unique_ids(payload.openings, "OPENING")
        _unique_ids(payload.furniture, "FURNITURE")
        _unique_ids(payload.observed_wiring, "WIRING")
        _unique_ids(payload.generated_wiring, "GENERATED_WIRING")
        if {w.id for w in payload.observed_wiring} & {w.id for w in payload.generated_wiring}:
            _fail("DUPLICATE_WIRING_IDENTITY")
        expected = {
            "walls": {item.id for item in candidate.payload.walls.items},
            "rooms": {item.id for item in candidate.payload.rooms.items},
            "symbols": {item.id for item in candidate.payload.symbols.items},
            "wiring": {item.id for item in candidate.payload.observed_routes.segments},
        }
        supplied = {
            "walls": {item.id for item in payload.walls if not item.id.startswith("manual-")},
            "rooms": {item.id for item in payload.rooms if not item.id.startswith("manual-")},
            "symbols": {item.id for item in payload.symbols if not item.id.startswith("manual-")},
            "wiring": {item.id for item in payload.observed_wiring if not item.id.startswith("manual-")},
        }
        if any(not values.issubset(expected[name]) for name, values in supplied.items()):
            _fail("UNKNOWN_CANDIDATE_IDENTITY")
        # Doors and windows are optional, so a review can be complete without an answer for each.
        if not ({item.id for item in payload.openings if not item.id.startswith("manual-")}
                <= {item.id for item in candidate.payload.openings.items}):
            _fail("UNKNOWN_CANDIDATE_IDENTITY")
        if payload.review_complete and supplied != expected:
            _fail("REVIEW_INCOMPLETE")

        width = candidate.payload.source_plane.width_pixels
        height = candidate.payload.source_plane.height_pixels
        for wall in payload.walls:
            _validate_bounds(wall.start, width=width, height=height)
            _validate_bounds(wall.end, width=width, height=height)
        for opening in payload.openings:
            for point in opening.points:
                _validate_bounds(point, width=width, height=height)
        for room in payload.rooms:
            for point in room.boundary:
                _validate_bounds(point, width=width, height=height)
        for piece in payload.furniture:
            _validate_bounds(piece.center, width=width, height=height)
        for symbol in [*payload.symbols, *payload.proposed_symbols]:
            _validate_bounds(symbol.center, width=width, height=height)
            if getattr(symbol, 'homerun_other_floor', None):
                _validate_bounds(symbol.homerun_other_floor.center, width=width, height=height)
        for wire in payload.observed_wiring:
            for point in wire.points:
                _validate_bounds(point, width=width, height=height)
            if payload.approved_for_layout and wire.disposition in ("accepted", "corrected", "added"):
                if wire.completeness != "complete":
                    _fail("OBSERVED_WIRING_INCOMPLETE")
                # A height above the floor is enough here: the layout save adds
                # the floor elevation, as it does for its own check (A-03).
                if wire.elevation_meters is None and wire.height_above_floor_meters is None:
                    _fail("OBSERVED_WIRING_ELEVATION_REQUIRED")

        # Generated drafts never enter observed wiring, canonical quantities or
        # dataset completeness. Their anchors must belong to this saved draft.
        symbol_ids = {s.id for s in payload.symbols}
        active_symbols = {s.id: s for s in payload.symbols if s.disposition != 'rejected'}
        active_wall_ids = {w.id for w in payload.walls if w.disposition != 'rejected'}
        if any(s.mounting_wall_id is not None and s.mounting_wall_id not in active_wall_ids for s in active_symbols.values()):
            _fail('INVALID_DEVICE_ATTACHMENT')
        for wire in [*payload.observed_wiring, *payload.generated_wiring]:
            if wire.disposition == 'rejected':
                continue  # A historical tombstone is not an active connection.
            for attachment in wire.device_attachments:
                symbol = active_symbols.get(attachment.symbol_id)
                if symbol is None or wire.points[attachment.point_index] != symbol.center:
                    _fail('INVALID_DEVICE_ATTACHMENT')
                if attachment.provenance == 'source_supported_proposal':
                    evidence_run = session.scalar(select(FloorPlanInterpretationRun).where(
                        FloorPlanInterpretationRun.floor_plan_id == run.floor_plan_id,
                        FloorPlanInterpretationRun.candidate_run_id == attachment.source_candidate_run_id))
                    evidence_candidate = _candidate(evidence_run) if evidence_run else None
                    contact = next((c for c in evidence_candidate.payload.observed_routes.connections
                        if c.id == attachment.source_connection_id),None) if evidence_candidate else None
                    if (contact is None or contact.ambiguity != 'unambiguous'
                        or contact.evidence_kind != attachment.evidence_kind
                        or contact.path_anchor.model_dump() != attachment.observed_anchor.model_dump()
                        or evidence_candidate.provenance.source_sha256 != candidate.provenance.source_sha256):
                        _fail('INVALID_DEVICE_ATTACHMENT')
                    if attachment.terminal_id is not None:
                        from app.routing.endpoint_connections import source_terminal_id
                        if attachment.terminal_id != source_terminal_id(contact): _fail('INVALID_DEVICE_ATTACHMENT')
            for attachment in wire.junction_attachments:
                if attachment.source_candidate_run_id is None:continue
                evidence_run=session.scalar(select(FloorPlanInterpretationRun).where(
                    FloorPlanInterpretationRun.floor_plan_id==run.floor_plan_id,
                    FloorPlanInterpretationRun.floor_plan_page_id==run.floor_plan_page_id,
                    FloorPlanInterpretationRun.candidate_run_id==attachment.source_candidate_run_id))
                evidence_candidate=_candidate(evidence_run) if evidence_run else None
                junction=next((j for j in evidence_candidate.payload.observed_routes.junctions
                    if j.id==attachment.source_junction_id),None) if evidence_candidate else None
                if junction is None or evidence_candidate.provenance.source_sha256!=candidate.provenance.source_sha256:
                    _fail('INVALID_DEVICE_ATTACHMENT')
                member=junction.members[0]
                source_route=next(r for r in evidence_candidate.payload.observed_routes.segments if r.id==member.segment_id)
                if source_route.points[member.point_index].model_dump()!=attachment.observed_anchor.model_dump():
                    _fail('INVALID_DEVICE_ATTACHMENT')
        trace_ids = {w.id for w in payload.observed_wiring}
        for wire in payload.generated_wiring:
            if wire.source_device_id not in symbol_ids or wire.target_id not in (
                    trace_ids if wire.target_kind == "visible_trace" else symbol_ids):
                _fail("UNKNOWN_CANDIDATE_IDENTITY")
            for point in wire.points:
                _validate_bounds(point, width=width, height=height)

        legend_ids = {
            symbol.symbol_legend_id
            for symbol in payload.symbols
            if symbol.disposition != "rejected"
            and symbol.symbol_legend_id is not None
        }
        legends = {
            legend.id: legend
            for legend in session.scalars(
                select(SymbolLegend).where(
                    SymbolLegend.id.in_(legend_ids),
                    SymbolLegend.is_active.is_(True),
                )
            )
        }
        accepted_symbols = [
            symbol for symbol in payload.symbols if symbol.disposition in ("accepted", "corrected", "added")
        ]
        from app.services.pdf_legend_catalog import is_wiring_legend
        if any(symbol.disposition != "rejected" and symbol.symbol_legend_id in legends
               and is_wiring_legend(legends[symbol.symbol_legend_id].name)
               for symbol in payload.symbols):
            _fail("SYMBOL_MAPPING_REQUIRED")
        if payload.review_complete:
            provisional_defaults={s.id for s in candidate.payload.symbols.items if s.gang_count_proposal
                and s.gang_count_proposal.basis=='user_requested_default'}
            if any(s.id in provisional_defaults and not s.gang_count_confirmed for s in accepted_symbols):
                _fail('PROVISIONAL_SWITCH_COUNT_REQUIRES_CORRECTION')
            if payload.checklist is not None and not payload.checklist.complete:
                _fail("CHECKLIST_PENDING")
            all_items = (
                list(payload.walls)
                + list(payload.rooms)
                + list(payload.symbols)
                + list(payload.proposed_symbols)
                + list(payload.openings)
                + list(payload.panels)
                + list(payload.scale_evidence)
                + list(payload.observed_wiring)
            )
            if any(item.disposition == "unresolved" for item in all_items):
                _fail("REVIEW_HAS_UNRESOLVED_TARGETS")
            if any(
                symbol.symbol_legend_id not in legends for symbol in accepted_symbols
            ):
                _fail("SYMBOL_MAPPING_REQUIRED")

        accepted_walls = [
            wall for wall in payload.walls if wall.disposition in ("accepted", "corrected", "added")
        ]
        if payload.approved_for_layout and (
            not accepted_walls and not accepted_symbols
        ):
            _fail("APPROVED_GEOMETRY_EMPTY")

        document = payload.model_dump(mode="json")
        document["symbols"] = [
            {
                **symbol.model_dump(mode="json"),
                "class_id": (
                    legends[symbol.symbol_legend_id].class_id
                    if symbol.symbol_legend_id in legends
                    else None
                ),
                "class_name": (
                    legends[symbol.symbol_legend_id].name
                    if symbol.symbol_legend_id in legends
                    else None
                ),
            }
            for symbol in payload.symbols
        ]
        from app.services.application_defaults_service import mounting_defaults
        document=mounting_document(document,legends,mounting_defaults(session))
        document.pop("expected_revision_number")
        if not document["furniture"]:  # A plan without furniture is stored as it was before there was any.
            document.pop("furniture")
        if document.pop("proposed_symbols"):
            from app.services.placement_proposals import checked
            document["proposed_symbols"] = checked(session, payload.proposed_symbols)
        if document.get("openings"):
            # The usual sizes this version was drawn with. A later change of the shared defaults keeps it as it was.
            from app.services.application_defaults_service import opening_defaults
            document["opening_defaults"] = opening_defaults(session)
        # Compatibility: older clients detach by removing an attachment. Persist
        # that intent as an endpoint opt-out instead of immediately reattaching.
        previous_document = _review_document(latest) if latest else {}
        previous_wires = {w['id']: w for key in ('observed_wiring','generated_wiring')
                          for w in previous_document.get(key, [])}
        for key in ('observed_wiring','generated_wiring'):
            for wire in document.get(key, []):
                occupied = {a['point_index'] for a in wire.get('device_attachments', [])}
                removed = {a['point_index'] for a in previous_wires.get(wire['id'], {}).get('device_attachments', [])} - occupied
                endpoints = set(range(len(wire['points'])))
                wire['auto_connect_disabled_endpoints'] = sorted((set(wire.get('auto_connect_disabled_endpoints', [])) | removed) & endpoints - occupied)
        drawing_name=session.get(FloorPlan,run.floor_plan_id).original_filename
        document = annotate_wiring(session,candidate,document,drawing_name=drawing_name)
        from app.routing.draft_wiring import generate_draft_wiring
        document = connect_touching_endpoints(candidate, document)
        generated, limitations = generate_draft_wiring(candidate, document)
        document["generated_wiring"] = generated
        document=annotate_wiring(session,candidate,document,drawing_name=drawing_name)
        document = connect_touching_endpoints(candidate, document)
        generated = document['generated_wiring']
        # The wires-per-conduit numbers this version was counted with, so that its amounts stay when VED changes them.
        from app.services.application_defaults_service import effective
        from app.services.shared_conduits import rules_to_keep
        from app.services.homerun_fittings import style_to_keep
        shared_defaults = effective(session)
        kept_rules = rules_to_keep(document, shared_defaults['wire_conduit_pairs'])
        if kept_rules:
            document['conduit_fill'] = kept_rules
        style = style_to_keep(document, shared_defaults['emt_fitting_style'])
        if style:
            document['homerun_fittings'] = style
        from app.services.other_floor_wiring import ways_to_keep
        floor = session.get(ProjectFloor, session.get(FloorPlan, run.floor_plan_id).project_floor_id)
        other_ways = ways_to_keep(session, project_id=floor.project_id, floor_id=floor.id, document=document)
        if other_ways:
            document['other_floor_ways'] = other_ways
        from app.geometry.wire_network import wire_networks
        try:
            wire_networks(document.get('observed_wiring', []) + [dict(w,origin='generated') for w in generated])
        except ValueError:
            _fail('INVALID_WIRING_JUNCTION')
        serialized = json.dumps(document, sort_keys=True, separators=(",", ":"))
        review = add_review(
            session,
            FloorPlanInterpretationReview(
                interpretation_run_id=run.id,
                revision_number=next_review_revision(
                    session,
                    interpretation_run_id=run.id,
                ),
                reviewed_by_user_id=current_user.id,
                review_complete=payload.review_complete,
                approved_for_layout=payload.approved_for_layout,
                review_sha256=sha256(serialized.encode("utf-8")).hexdigest(),
                review_json=serialized,
            ),
        )
        from app.services.activity_log import record as log_activity
        from app.services.plan_naming_service import shown_name
        log_activity(session,current_user,'DRAFT_SAVED','review',review.id,
            f'Saved {shown_name(session, session.get(FloorPlan, floor_plan_id))}, review revision {review.revision_number}.')
        # The changes are a version now, so the auto saved copy of them is no longer needed.
        review_working_copy_repository.remove(session, run_id=run.id, user_id=current_user.id)
        session.commit()
        session.refresh(review)
        return PlanInterpretationRecord(
            run=run,
            candidate=candidate,
            review=review,
            review_document=document,
            generated_wiring=generated,
            draft_wiring_limitations=limitations,
            observed_wiring=document.get("observed_wiring",[]),
            routing_context=_routing_context(session, run),
        )
    except PlanInterpretationError:
        session.rollback()
        raise
    except IntegrityError:
        session.rollback()
        _fail("STALE_REVIEW_REVISION")
    except SQLAlchemyError:
        session.rollback()
        _fail("REVIEW_SAVE_FAILED")
