"""Turns an approved review into the plan's canonical layout."""
from __future__ import annotations

import math
from hashlib import sha256
from uuid import UUID
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.geometry import canonical_geometry_from_dict
from app.models import (
    FloorPlan, FloorPlanInterpretationReview, FloorPlanInterpretationRun, ManualSymbol, ProjectFloor, SymbolLegend,
    User,
)
from app.repositories.floor_plan_interpretation_repository import find_latest_review, find_review_revision
from app.repositories.manual_symbol_repository import add_manual_symbol, find_manual_symbol_by_request
from app.services.analysis_settings_service import AnalysisSettingsError, retrieve_settings
from app.services.layout_service import LayoutServiceError, save_owned_layout
from app.geometry.device_mounting import mounting_document, connection_height
from app.services.interpretation_records import (
    PlanInterpretationError, _routing_context, _fail, _candidate, _review_document, _authorized_run,
)


def _opening_wall(points, walls):
    """The wall a door or window sits in: both ends lie inside its thickness. None when no wall fits."""
    best = None
    for wall in walls:
        a, b = wall["start"], wall["end"]
        dx, dy = b["x"] - a["x"], b["y"] - a["y"]
        length = math.hypot(dx, dy)
        if length <= 0:
            continue
        along = [((p["x"] - a["x"]) * dx + (p["y"] - a["y"]) * dy) / length for p in points]
        off = max(abs((p["x"] - a["x"]) * dy - (p["y"] - a["y"]) * dx) / length for p in points)
        if min(along) < -1e-6 or max(along) > length + 1e-6 or off > wall["thickness_meters"] / 2 + 1e-6:
            continue
        if best is None or off < best[0]:
            best = off, wall["id"]
    return best and best[1]


def _opening_details(opening, defaults):
    """Heights are captured with the layout, so a later change of the shared defaults keeps it as it was."""
    door = opening["kind"] == "door"
    sill, top = opening.get("sill_height_meters"), opening.get("top_height_meters")
    if sill is None:
        sill = 0 if door else defaults["window_sill_height_meters"]
    if top is None:
        top = defaults["door_height_meters" if door else "window_top_height_meters"]
    if top <= sill:
        _fail("OPENING_HEIGHTS_INVALID")
    return {"sill_height_meters": sill, "top_height_meters": top,
            **({"swing": opening["swing"]} if opening.get("swing") else {})}


def _numeric_identity(value: str) -> int:
    try:
        return int(value.rsplit("-", 1)[1])
    except (IndexError, TypeError, ValueError):
        _fail("REVIEW_INTEGRITY_FAILED")


def _placement_request_id(
    *,
    interpretation_run_id: int,
    review_id: int,
    symbol_id: str,
) -> str:
    """Return a deterministic UUID4-shaped key for one approved placement."""
    digest = bytearray(
        sha256(
            f"demo-review:{interpretation_run_id}:{review_id}:{symbol_id}".encode(
                "utf-8"
            )
        ).digest()[:16]
    )
    digest[6] = (digest[6] & 0x0F) | 0x40
    digest[8] = (digest[8] & 0x3F) | 0x80
    return str(UUID(bytes=bytes(digest)))


def _approved_manual_symbol(
    session: Session,
    *,
    current_user: User,
    run: FloorPlanInterpretationRun,
    review: FloorPlanInterpretationReview,
    symbol: dict[str, object],
    image_width: int,
    image_height: int,
    legend: SymbolLegend,
) -> ManualSymbol:
    request_id = _placement_request_id(
        interpretation_run_id=run.id,
        review_id=review.id,
        symbol_id=str(symbol["id"]),
    )
    expected = {
        "floor_plan_id": run.floor_plan_id,
        "processing_job_id": run.processing_job_id,
        "created_by_user_id": current_user.id,
        "symbol_legend_id": legend.id,
        "status": "manually_added",
        "class_id": legend.class_id,
        "class_name": legend.name,
        "center_x_pixels": float(symbol["center"]["x"]),
        "center_y_pixels": float(symbol["center"]["y"]),
        "image_width_pixels": image_width,
        "image_height_pixels": image_height,
    }
    existing = find_manual_symbol_by_request(
        session,
        created_by_user_id=current_user.id,
        placement_request_id=request_id,
        lock=True,
    )
    if existing is not None:
        if any(getattr(existing, key) != value for key, value in expected.items()):
            _fail("APPROVED_SYMBOL_PROVENANCE_CONFLICT")
        return existing
    record = ManualSymbol(placement_request_id=request_id, **expected)
    add_manual_symbol(session, record)
    return record


def save_approved_interpretation_layout(
    session: Session,
    *,
    current_user: User,
    project_id: int,
    project_floor_id: int,
    floor_plan_id: int,
    candidate_run_id: str,
    review_revision_number: int,
    expected_layout_version_number: int | None,
    idempotency_key: str,
):
    try:
        run = _authorized_run(
            session,
            current_user=current_user,
            floor_plan_id=floor_plan_id,
            write=True,
        )
        if run.candidate_run_id != candidate_run_id:
            _fail("STALE_INTERPRETATION_RUN")
        review = find_review_revision(
            session,
            interpretation_run_id=run.id,
            revision_number=review_revision_number,
        )
        if review is None or not review.review_complete or not review.approved_for_layout:
            _fail("LAYOUT_REVIEW_NOT_APPROVED")
        latest_review = find_latest_review(session, interpretation_run_id=run.id)
        if latest_review is None or latest_review.id != review.id:
            _fail("STALE_REVIEW_REVISION")
        document = _review_document(review)
        context = session.execute(
            select(ProjectFloor, FloorPlan)
            .join(FloorPlan, FloorPlan.project_floor_id == ProjectFloor.id)
            .where(
                ProjectFloor.id == project_floor_id,
                ProjectFloor.project_id == project_id,
                FloorPlan.id == floor_plan_id,
            )
        ).one_or_none()
        if context is None:
            _fail("INTERPRETATION_NOT_FOUND")
        floor, floor_plan = context
        settings = retrieve_settings(
            session,
            current_user=current_user,
            project_id=project_id,
            floor_id=project_floor_id,
        )
        candidate = _candidate(run)
        if any(w.code=='separate_source_views' for w in candidate.payload.warnings):
            # One project floor cannot silently accept ground/mezzanine sheet coordinates
            # as one physical floor. Unfinished reviews are still freely saveable.
            _fail('SOURCE_VIEW_ASSIGNMENT_REQUIRED')
        metric=_routing_context(session,run)
        if not metric['scale_approved'] or metric.get('estimated') or settings.elevation.state!='approved':
            raise AnalysisSettingsError('METRIC_INPUTS_UNRESOLVED')
        # The same effective source-bound reference drives draft views, takeoff
        # and new canonical snapshots. Existing snapshots are never rewritten.
        elevation,pixels_per_meter=settings.elevation.elevation_meters,metric['pixels_per_meter']
        scale = float(pixels_per_meter)

        walls = []
        wall_id_map = {}
        for index, wall in enumerate(
            (item for item in document["walls"] if item["disposition"] in ("accepted", "corrected", "added")),
            start=1,
        ):
            start = {axis: round(float(wall["start"][axis]) / scale, 9) for axis in ("x", "y")}
            wall_id_map[wall['id']] = index
            end = {axis: round(float(wall["end"][axis]) / scale, 9) for axis in ("x", "y")}
            delta_x, delta_y = end["x"] - start["x"], end["y"] - start["y"]
            walls.append({
                "id": index,
                "source_candidate_id": None if wall["id"].startswith("manual-") else _numeric_identity(wall["id"]),
                "processing_job_id": run.processing_job_id,
                "status": "verified",
                "start": start,
                "end": end,
                "length_meters": round(math.hypot(delta_x, delta_y), 9),
                "angle_degrees": round(math.degrees(math.atan2(delta_y, delta_x)) % 180, 9),
                "thickness_meters": wall.get("thickness_meters") or document["wall_thickness_meters"],
                "height_meters": wall.get("height_meters") or document["wall_height_meters"],
            })
        rooms = [
            {
                "id": index,
                "name": room["name"],
                "boundary": [
                    {axis: round(float(point[axis]) / scale, 9) for axis in ("x", "y")}
                    for point in room["boundary"]
                ],
                **({"floor_finish": room["floor_finish"]} if room.get("floor_finish") else {}),
            }
            for index, room in enumerate(
                (item for item in document["rooms"] if item["disposition"] in ("accepted", "corrected", "added")),
                start=1,
            )
        ]
        accepted_symbols = [
            item for item in document["symbols"] if item["disposition"] in ("accepted", "corrected", "added")
        ]
        legend_ids = {item["symbol_legend_id"] for item in accepted_symbols}
        legends = {
            legend.id: legend
            for legend in session.scalars(
                select(SymbolLegend).where(
                    SymbolLegend.id.in_(legend_ids),
                    SymbolLegend.is_active.is_(True),
                )
            )
        }
        from app.services.pdf_legend_catalog import is_wiring_legend
        if len(legends) != len(legend_ids) or any(
            is_wiring_legend(legend.name) for legend in legends.values()
        ) or any(
            item["class_id"] != legends[item["symbol_legend_id"]].class_id
            or item["class_name"] != legends[item["symbol_legend_id"]].name
            for item in accepted_symbols
        ):
            _fail("SYMBOL_MAPPING_REQUIRED")

        symbols = []
        from app.services.application_defaults_service import saved_mounting_defaults
        accepted_symbols=mounting_document({'symbols':accepted_symbols},legends,{**saved_mounting_defaults(session),**metric.get('mounting_defaults',{})})['symbols']
        symbol_id_map = {}
        for symbol in accepted_symbols:
            # K1 remains frozen: an accepted interpretation proposal is persisted as
            # a real human-approved manual placement. The immutable run/review retain
            # its machine provenance; it is never mislabeled as a legacy YOLO row.
            manual_record = _approved_manual_symbol(
                session,
                current_user=current_user,
                run=run,
                review=review,
                symbol=symbol,
                image_width=candidate.payload.source_plane.width_pixels,
                image_height=candidate.payload.source_plane.height_pixels,
                legend=legends[symbol["symbol_legend_id"]],
            )
            symbols.append({
                "id": f"manual:{manual_record.id}",
                "source_type": "manual",
                "source_record_id": manual_record.id,
                "processing_job_id": run.processing_job_id,
                "status": "manually_added",
                "class": {
                    "id": manual_record.class_id,
                    "name": manual_record.class_name,
                },
                "position": {
                    "x": round(float(symbol["center"]["x"]) / scale, 9),
                    "y": round(float(symbol["center"]["y"]) / scale, 9),
                },
            })
            symbol_id_map[symbol['id']] = symbols[-1]['id']
        draft_symbols = {s['id']: s for s in accepted_symbols}
        for wire in document.get("observed_wiring", []):
            if wire["disposition"] not in ("accepted", "corrected", "added"):
                continue
            if wire["completeness"] != "complete":
                _fail("OBSERVED_WIRING_INCOMPLETE")
            relative=wire.get('height_above_floor_meters')
            if relative is None and wire.get('elevation_meters') is None and (wire.get('installation_method')=='concealed_in_ceiling' if metric.get('height_mode')=='automatic' else wire.get('installation_method')!='concealed_under_floor'):
                relative=metric.get('service_height_above_floor_meters')
            if relative is not None:wire['elevation_meters']=float(elevation)+relative
            if wire.get("elevation_meters") is None:
                _fail("OBSERVED_WIRING_ELEVATION_REQUIRED")
            for attachment in wire.get('device_attachments', []):
                symbol = draft_symbols.get(attachment['symbol_id'])
                if symbol is None or symbol.get('mounting_height_meters') is None:
                    _fail('DEVICE_MOUNTING_HEIGHT_REQUIRED')
        from app.geometry.observed_connections import observed_connection_routes
        routes,route_details,connection_v4=observed_connection_routes(document.get('observed_wiring',[]),
            draft_symbols,symbol_id_map,floor_id=project_floor_id,floor_elevation=elevation,scale=scale,
            provenance=f'vlm:{candidate_run_id}:review:{review_revision_number}')
        geometry = canonical_geometry_from_dict({
            "schema_version": 1,
            "project_id": project_id,
            "floor": {
                "project_floor_id": project_floor_id,
                "name": floor.name,
                "sort_order": floor.sort_order,
                "elevation_meters": elevation,
            },
            "floor_plan_id": floor_plan.id,
            "coordinate_system": {
                "unit": "meter",
                "origin": "image_top_left",
                "x_direction": "right",
                "y_direction": "down",
                "pixels_per_meter": scale,
                "image_width_pixels": candidate.payload.source_plane.width_pixels,
                "image_height_pixels": candidate.payload.source_plane.height_pixels,
                "width_meters": round(candidate.payload.source_plane.width_pixels / scale, 9),
                "height_meters": round(candidate.payload.source_plane.height_pixels / scale, 9),
            },
            "walls": walls,
            "rooms": rooms,
            "symbols": symbols,
            "routes": routes,
        })
        openings = []
        from app.services.application_defaults_service import opening_defaults
        usual_sizes = document.get("opening_defaults") or opening_defaults(session)
        for index, op in enumerate(
            (item for item in document.get("openings", []) if item.get("disposition") in ("accepted", "corrected", "added")),
            start=1,
        ):
            pts = op.get("points", [])
            if len(pts) >= 2:
                ends = [{axis: round(float(p[axis]) / scale, 9) for axis in ("x", "y")} for p in pts[:2]]
                openings.append({
                    "id": index,
                    "source_candidate_id": op.get("id"),
                    "opening_type": op.get("kind", "unknown"),
                    "start": ends[0],
                    "end": ends[1],
                    "associated_wall_id": _opening_wall(ends, walls),
                    **_opening_details(op, usual_sizes),
                })

        panels = []
        for index, pan in enumerate(
            (item for item in document.get("panels", []) if item.get("disposition") in ("accepted", "corrected", "added")),
            start=1,
        ):
            pts = pan.get("points", [])
            if pts:
                panels.append({
                    "id": index,
                    "source_candidate_id": pan.get("id"),
                    "name": pan.get("name"),
                    "position": {axis: round(float(pts[0][axis]) / scale, 9) for axis in ("x", "y")},
                    "orientation_degrees": None,
                    "bounds": None,
                })

        installations = {symbol_id_map[s['id']]: {
            'elevation_meters': float(elevation) + connection_height(s),
            'wall_id': wall_id_map.get(s.get('mounting_wall_id')),
            **({'mounting_reference':s.get('mounting_reference') or 'legacy_unspecified',
                'mounting_elevation_meters':float(elevation)+s['mounting_height_meters'],
                **({'terminal_offset_meters':s['terminal_offset_meters']} if s.get('terminal_offset_meters') is not None else {})}
               if s.get('mounting_reference') or s.get('terminal_offset_meters') is not None else {}),
        } for s in accepted_symbols if s.get('mounting_height_meters') is not None}
        for symbol in accepted_symbols:
            wall_id = wall_id_map.get(symbol.get('mounting_wall_id'))
            if wall_id is None:
                continue
            wall = next(w for w in walls if w['id'] == wall_id)
            a, b = wall['start'], wall['end']
            x, y = symbol['center']['x']/scale, symbol['center']['y']/scale
            dx, dy = b['x']-a['x'], b['y']-a['y']
            t = max(0., min(1., ((x-a['x'])*dx+(y-a['y'])*dy)/(dx*dx+dy*dy)))
            if math.hypot(x-a['x']-t*dx, y-a['y']-t*dy) > wall['thickness_meters']/2 + 1e-8:
                _fail('DEVICE_NOT_ON_MOUNTING_WALL')
        symbol_details = [
            {
                "symbol_id": sym["id"],
                "orientation_degrees": None,
                "bounds": None,
                "provenance": f"vlm:{candidate_run_id}:symbol:{sym['id']}",
                **({'installation': installations[sym['id']]} if sym['id'] in installations else {}),
            }
            for sym in symbols
        ]

        extension = {
            "extension_schema_version": 7 if any('mounting_reference' in m for m in installations.values()) else 6 if any(d.get('route_kind') == 'manual' or d.get('vertex_ids') or d.get('network_lineage') or any(c.get('terminal_id') for c in d.get('device_connections',[])) for d in route_details) else 5 if any('junction_connections' in detail for detail in route_details) else 4 if connection_v4 else 3 if installations else 2,
            "base_schema_version": 1,
            "source_plane_reference": {
                "floor_plan_page_id": run.floor_plan_page_id,
                "source_artifact_id": run.source_artifact_id,
                "width_pixels": candidate.payload.source_plane.width_pixels,
                "height_pixels": candidate.payload.source_plane.height_pixels,
            },
            "openings": openings,
            "panels": panels,
            "symbol_details": symbol_details,
            "route_details": route_details,
        }

        return save_owned_layout(
            session,
            current_user=current_user,
            project_id=project_id,
            project_floor_id=project_floor_id,
            geometry_payload=geometry.to_dict(),
            expected_version_number=expected_layout_version_number,
            idempotency_key=idempotency_key,
            extension_payload=extension,
        )
    except PlanInterpretationError:
        session.rollback()
        raise
    except AnalysisSettingsError as error:
        session.rollback()
        _fail(error.code)
    except LayoutServiceError as error:
        session.rollback()
        _fail(error.code)
    except SQLAlchemyError:
        session.rollback()
        _fail("LAYOUT_SAVE_FAILED")
