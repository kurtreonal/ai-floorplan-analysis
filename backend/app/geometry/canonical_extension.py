from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import TYPE_CHECKING, Iterable, Literal

from app.geometry.canonical import (
    MAXIMUM_IDENTIFIER,
    MAXIMUM_NAME_LENGTH,
    CanonicalCoordinateSystem,
    CanonicalDocumentWall,
    CanonicalFloor,
    CanonicalGeometryDocument,
    CanonicalGeometryError,
    CanonicalPoint,
    CanonicalRoom,
    CanonicalRoute,
    CanonicalRoutePoint,
    CanonicalSymbol,
    _close,
    _exact_keys,
    _fail,
    _identifier,
    _integer,
    _name,
    _nullable_positive,
    _number,
    _point,
    canonical_geometry_from_dict,
)
from app.geometry.coordinates import rounded_metric

if TYPE_CHECKING:
    from app.ai.floor_plan_interpretation.candidate import FloorPlanInterpretationCandidate
    from app.models.symbol_legend import SymbolLegend

EXTENSION_SCHEMA_VERSION = 2
BASE_SCHEMA_VERSION = 1
MAXIMUM_IMAGE_EDGE = 10_000


@dataclass(frozen=True)
class SourcePlaneReference:
    floor_plan_page_id: int
    source_artifact_id: int
    width_pixels: int
    height_pixels: int

    def to_dict(self) -> dict[str, object]:
        return {
            "floor_plan_page_id": self.floor_plan_page_id,
            "source_artifact_id": self.source_artifact_id,
            "width_pixels": self.width_pixels,
            "height_pixels": self.height_pixels,
        }


OPENING_DETAILS = ("sill_height_meters", "top_height_meters", "swing")
OPENING_SWINGS = {"start_left", "start_right", "end_left", "end_right"}


@dataclass(frozen=True)
class CanonicalOpening:
    id: int
    source_candidate_id: str | None
    opening_type: str
    start: CanonicalPoint
    end: CanonicalPoint
    associated_wall_id: int | None = None
    # Absent in layouts saved before doors and windows had heights.
    sill_height_meters: float | None = None
    top_height_meters: float | None = None
    swing: str | None = None

    def to_dict(self) -> dict[str, object]:
        details = {key: getattr(self, key) for key in OPENING_DETAILS if getattr(self, key) is not None}
        return {
            **details,
            "id": self.id,
            "source_candidate_id": self.source_candidate_id,
            "opening_type": self.opening_type,
            "start": self.start.to_dict(),
            "end": self.end.to_dict(),
            "associated_wall_id": self.associated_wall_id,
        }


@dataclass(frozen=True)
class CanonicalPanelBounds:
    width_meters: float
    height_meters: float

    def to_dict(self) -> dict[str, object]:
        return {
            "width_meters": rounded_metric(self.width_meters),
            "height_meters": rounded_metric(self.height_meters),
        }


@dataclass(frozen=True)
class CanonicalPanel:
    id: int
    source_candidate_id: str | None
    name: str | None
    position: CanonicalPoint
    orientation_degrees: float | None = None
    bounds: CanonicalPanelBounds | None = None

    def to_dict(self) -> dict[str, object]:
        return {
            "id": self.id,
            "source_candidate_id": self.source_candidate_id,
            "name": self.name,
            "position": self.position.to_dict(),
            "orientation_degrees": (
                None if self.orientation_degrees is None else rounded_metric(self.orientation_degrees)
            ),
            "bounds": None if self.bounds is None else self.bounds.to_dict(),
        }


@dataclass(frozen=True)
class CanonicalSymbolBounds:
    width_meters: float
    height_meters: float

    def to_dict(self) -> dict[str, object]:
        return {
            "width_meters": rounded_metric(self.width_meters),
            "height_meters": rounded_metric(self.height_meters),
        }


@dataclass(frozen=True)
class CanonicalDeviceInstallation:
    elevation_meters: float
    wall_id: int | None = None
    mounting_reference: str | None = None
    mounting_elevation_meters: float | None = None
    terminal_offset_meters: float | None = None

    def to_dict(self):
        result={'elevation_meters': self.elevation_meters, 'wall_id': self.wall_id}
        for key in ('mounting_reference','mounting_elevation_meters','terminal_offset_meters'):
            if getattr(self,key) is not None:result[key]=getattr(self,key)
        return result


@dataclass(frozen=True)
class CanonicalSymbolDetail:
    symbol_id: str
    orientation_degrees: float | None = None
    bounds: CanonicalSymbolBounds | None = None
    provenance: str | None = None
    installation: CanonicalDeviceInstallation | None = None

    def to_dict(self) -> dict[str, object]:
        result = {
            "symbol_id": self.symbol_id,
            "orientation_degrees": (
                None if self.orientation_degrees is None else rounded_metric(self.orientation_degrees)
            ),
            "bounds": None if self.bounds is None else self.bounds.to_dict(),
            "provenance": self.provenance,
        }
        if self.installation is not None:
            result['installation'] = self.installation.to_dict()
        return result


@dataclass(frozen=True)
class CanonicalDeviceConnection:
    symbol_id: str
    point_index: int
    anchor: dict
    terminal_id: str | None = None

    def to_dict(self):
        return dict(symbol_id=self.symbol_id,point_index=self.point_index,anchor=dict(self.anchor),
            **({'terminal_id':self.terminal_id} if self.terminal_id is not None else {}))


@dataclass(frozen=True)
class CanonicalRouteDetail:
    route_id: int
    route_kind: str
    provenance_ref: str | None = None
    device_connections: tuple[CanonicalDeviceConnection, ...] | None = None
    junction_connections: tuple[dict, ...] | None = None
    circuit_id: str | None = None
    vertex_ids: tuple[str, ...] | None = None
    network_lineage: tuple[str, ...] | None = None

    def to_dict(self) -> dict[str, object]:
        result = {
            "route_id": self.route_id,
            "route_kind": self.route_kind,
            "provenance_ref": self.provenance_ref,
        }
        if self.device_connections is not None:
            result['device_connections'] = [c.to_dict() for c in self.device_connections]
        if self.junction_connections is not None:
            result.update(junction_connections=[dict(c, anchor=dict(c['anchor'])) for c in self.junction_connections], circuit_id=self.circuit_id)
        if self.vertex_ids is not None: result['vertex_ids']=list(self.vertex_ids)
        if self.network_lineage is not None: result['network_lineage']=list(self.network_lineage)
        return result


@dataclass(frozen=True)
class CanonicalExtensionV2:
    extension_schema_version: int
    base_schema_version: int
    source_plane_reference: SourcePlaneReference
    openings: tuple[CanonicalOpening, ...]
    panels: tuple[CanonicalPanel, ...]
    symbol_details: tuple[CanonicalSymbolDetail, ...]
    route_details: tuple[CanonicalRouteDetail, ...]

    def to_dict(self) -> dict[str, object]:
        return {
            "extension_schema_version": self.extension_schema_version,
            "base_schema_version": self.base_schema_version,
            "source_plane_reference": self.source_plane_reference.to_dict(),
            "openings": [opening.to_dict() for opening in self.openings],
            "panels": [panel.to_dict() for panel in self.panels],
            "symbol_details": [detail.to_dict() for detail in self.symbol_details],
            "route_details": [detail.to_dict() for detail in self.route_details],
        }


def _source_plane_reference(value: object) -> SourcePlaneReference:
    data = _exact_keys(
        value,
        {"floor_plan_page_id", "source_artifact_id", "width_pixels", "height_pixels"},
        "INVALID_SOURCE_PLANE_REFERENCE",
    )
    page_id = _identifier(data["floor_plan_page_id"], "INVALID_SOURCE_PLANE_REFERENCE")
    artifact_id = _identifier(data["source_artifact_id"], "INVALID_SOURCE_PLANE_REFERENCE")
    width = _integer(data["width_pixels"], "INVALID_SOURCE_PLANE_REFERENCE")
    height = _integer(data["height_pixels"], "INVALID_SOURCE_PLANE_REFERENCE")
    if width <= 0 or height <= 0 or width > MAXIMUM_IMAGE_EDGE or height > MAXIMUM_IMAGE_EDGE:
        _fail("INVALID_SOURCE_PLANE_REFERENCE")
    return SourcePlaneReference(page_id, artifact_id, width, height)


def _canonical_point_unbound(value: object, code: str) -> CanonicalPoint:
    data = _exact_keys(value, {"x", "y"}, code)
    x = _number(data["x"], code, nonnegative=True)
    y = _number(data["y"], code, nonnegative=True)
    return CanonicalPoint(x, y)


def _opening(
    value: object,
    coordinate_system: CanonicalCoordinateSystem | None = None,
    valid_wall_ids: set[int] | None = None,
) -> CanonicalOpening:
    data = _exact_keys(
        value,
        {"id", "source_candidate_id", "opening_type", "start", "end", "associated_wall_id"}
        | ({key for key in OPENING_DETAILS if key in value} if type(value) is dict else set()),
        "INVALID_OPENING",
    )
    opening_id = _identifier(data["id"], "INVALID_OPENING")
    source_candidate_id = data["source_candidate_id"]
    if source_candidate_id is not None:
        source_candidate_id = _name(source_candidate_id, "INVALID_OPENING", maximum=128)
    opening_type = data["opening_type"]
    if opening_type not in {"door", "window", "opening", "unknown"}:
        _fail("INVALID_OPENING")
    if coordinate_system is not None:
        start = _point(data["start"], coordinate_system, "INVALID_OPENING")
        end = _point(data["end"], coordinate_system, "INVALID_OPENING")
    else:
        start = _canonical_point_unbound(data["start"], "INVALID_OPENING")
        end = _canonical_point_unbound(data["end"], "INVALID_OPENING")
    if _close(start.x, end.x) and _close(start.y, end.y):
        _fail("INVALID_OPENING")
    associated_wall_id = data["associated_wall_id"]
    if associated_wall_id is not None:
        associated_wall_id = _identifier(associated_wall_id, "INVALID_OPENING")
        if valid_wall_ids is not None and associated_wall_id not in valid_wall_ids:
            _fail("EXTENSION_CROSS_REFERENCE_FAILED")
    sill = _number(data["sill_height_meters"], "INVALID_OPENING", nonnegative=True) if "sill_height_meters" in data else None
    top = _number(data["top_height_meters"], "INVALID_OPENING", nonnegative=True) if "top_height_meters" in data else None
    swing = data.get("swing")
    if (top is not None and top <= (sill or 0)) or ("swing" in data and (opening_type != "door" or swing not in OPENING_SWINGS)):
        _fail("INVALID_OPENING")
    return CanonicalOpening(
        id=opening_id,
        source_candidate_id=source_candidate_id,
        opening_type=opening_type,
        start=start,
        end=end,
        associated_wall_id=associated_wall_id,
        sill_height_meters=sill,
        top_height_meters=top,
        swing=swing,
    )


def _panel(
    value: object,
    coordinate_system: CanonicalCoordinateSystem | None = None,
) -> CanonicalPanel:
    data = _exact_keys(
        value,
        {"id", "source_candidate_id", "name", "position", "orientation_degrees", "bounds"},
        "INVALID_PANEL",
    )
    panel_id = _identifier(data["id"], "INVALID_PANEL")
    source_candidate_id = data["source_candidate_id"]
    if source_candidate_id is not None:
        source_candidate_id = _name(source_candidate_id, "INVALID_PANEL", maximum=128)
    panel_name = _name(data["name"], "INVALID_PANEL", nullable=True)
    if coordinate_system is not None:
        position = _point(data["position"], coordinate_system, "INVALID_PANEL")
    else:
        position = _canonical_point_unbound(data["position"], "INVALID_PANEL")
    orientation_raw = data["orientation_degrees"]
    orientation: float | None = None
    if orientation_raw is not None:
        orientation = _number(orientation_raw, "INVALID_PANEL", nonnegative=True)
        if orientation >= 360:
            _fail("INVALID_PANEL")
    bounds_raw = data["bounds"]
    bounds: CanonicalPanelBounds | None = None
    if bounds_raw is not None:
        b_data = _exact_keys(bounds_raw, {"width_meters", "height_meters"}, "INVALID_PANEL")
        width_m = _number(b_data["width_meters"], "INVALID_PANEL", positive=True)
        height_m = _number(b_data["height_meters"], "INVALID_PANEL", positive=True)
        bounds = CanonicalPanelBounds(width_m, height_m)
    return CanonicalPanel(
        id=panel_id,
        source_candidate_id=source_candidate_id,
        name=panel_name,
        position=position,
        orientation_degrees=orientation,
        bounds=bounds,
    )


def _symbol_detail(
    value: object,
    valid_symbol_ids: set[str] | None = None,
    *, version=2, valid_wall_ids=None,
) -> CanonicalSymbolDetail:
    data = _exact_keys(
        value,
        {"symbol_id", "orientation_degrees", "bounds", "provenance"} |
        ({'installation'} if version >= 3 and isinstance(value, dict) and 'installation' in value else set()),
        "INVALID_SYMBOL_DETAIL",
    )
    symbol_id = _name(data["symbol_id"], "INVALID_SYMBOL_DETAIL", maximum=128)
    if valid_symbol_ids is not None and symbol_id not in valid_symbol_ids:
        _fail("EXTENSION_CROSS_REFERENCE_FAILED")
    orientation_raw = data["orientation_degrees"]
    orientation: float | None = None
    if orientation_raw is not None:
        orientation = _number(orientation_raw, "INVALID_SYMBOL_DETAIL", nonnegative=True)
        if orientation >= 360:
            _fail("INVALID_SYMBOL_DETAIL")
    bounds_raw = data["bounds"]
    bounds: CanonicalSymbolBounds | None = None
    if bounds_raw is not None:
        b_data = _exact_keys(bounds_raw, {"width_meters", "height_meters"}, "INVALID_SYMBOL_DETAIL")
        width_m = _number(b_data["width_meters"], "INVALID_SYMBOL_DETAIL", positive=True)
        height_m = _number(b_data["height_meters"], "INVALID_SYMBOL_DETAIL", positive=True)
        bounds = CanonicalSymbolBounds(width_m, height_m)
    provenance = _name(data["provenance"], "INVALID_SYMBOL_DETAIL", nullable=True, maximum=255)
    installation = None
    if 'installation' in data:
        extra={key for key in ('mounting_reference','mounting_elevation_meters','terminal_offset_meters') if key in data['installation']} if version>=7 and isinstance(data['installation'],dict) else set()
        mount = _exact_keys(data['installation'], {'elevation_meters', 'wall_id'}|extra, 'INVALID_SYMBOL_DETAIL')
        level = _number(mount['elevation_meters'], 'INVALID_SYMBOL_DETAIL')
        wall_id = mount['wall_id']
        if wall_id is not None:
            wall_id = _identifier(wall_id, 'INVALID_SYMBOL_DETAIL')
            if valid_wall_ids is not None and wall_id not in valid_wall_ids:
                _fail('EXTENSION_CROSS_REFERENCE_FAILED')
        reference=mount.get('mounting_reference')
        mounting=mount.get('mounting_elevation_meters')
        offset=mount.get('terminal_offset_meters')
        if extra:
            if reference not in ('device_center','box_bottom','connection_terminal','legacy_unspecified') or mounting is None:
                _fail('INVALID_SYMBOL_DETAIL')
            mounting=_number(mounting,'INVALID_SYMBOL_DETAIL')
            offset=_number(offset,'INVALID_SYMBOL_DETAIL') if 'terminal_offset_meters' in mount else None
            if offset is not None and abs(offset)>10 or not _close(level,mounting+(offset or 0)):
                _fail('INVALID_SYMBOL_DETAIL')
        installation = CanonicalDeviceInstallation(level, wall_id,reference,mounting,offset)
    return CanonicalSymbolDetail(
        symbol_id=symbol_id,
        orientation_degrees=orientation,
        bounds=bounds,
        provenance=provenance,
        installation=installation,
    )


def _route_detail(
    value: object,
    valid_route_ids: set[int] | None = None, *, version=2, base_document=None,
) -> CanonicalRouteDetail:
    data = _exact_keys(
        value,
        {"route_id", "route_kind", "provenance_ref"} | ({'device_connections'} if version>=4 else set())
        | ({'junction_connections', 'circuit_id'} if version>=5 else set())
        | ({key for key in ('vertex_ids','network_lineage') if isinstance(value,dict) and key in value} if version>=6 else set()),
        "INVALID_ROUTE_DETAIL",
    )
    route_id = _identifier(data["route_id"], "INVALID_ROUTE_DETAIL")
    if valid_route_ids is not None and route_id not in valid_route_ids:
        _fail("EXTENSION_CROSS_REFERENCE_FAILED")
    route_kind = data["route_kind"]
    if route_kind not in ({"observed", "generated", "manual"} if version>=6 else {"observed", "generated"}):
        _fail("INVALID_ROUTE_DETAIL")
    provenance_ref = _name(data["provenance_ref"], "INVALID_ROUTE_DETAIL", nullable=True, maximum=255)
    connections = None
    if version >= 4:
        if type(data['device_connections']) is not list or len(data['device_connections'])>512:
            _fail('INVALID_ROUTE_DETAIL')
        connections=[];indices=set()
        for raw in data['device_connections']:
            contact=_exact_keys(raw,{'symbol_id','point_index','anchor'} | ({'terminal_id'} if version>=6 and isinstance(raw,dict) and 'terminal_id' in raw else set()),'INVALID_ROUTE_DETAIL')
            terminal=_name(contact['terminal_id'],'INVALID_ROUTE_DETAIL',maximum=128) if 'terminal_id' in contact else None
            if terminal is not None and not re.fullmatch(r'[A-Za-z0-9_.:-]{1,128}',terminal): _fail('INVALID_ROUTE_DETAIL')
            identity=_name(contact['symbol_id'],'INVALID_ROUTE_DETAIL',maximum=128)
            index=_integer(contact['point_index'],'INVALID_ROUTE_DETAIL')
            anchor=_exact_keys(contact['anchor'],{'x','y','elevation_meters'},'INVALID_ROUTE_DETAIL')
            anchor={k:_number(v,'INVALID_ROUTE_DETAIL',nonnegative=k!='elevation_meters') for k,v in anchor.items()}
            if index<0 or index>2047 or index in indices:_fail('INVALID_ROUTE_DETAIL')
            indices.add(index)
            if base_document is not None:
                route=next(r for r in base_document.routes if r.id==route_id)
                symbol=next((s for s in base_document.symbols if s.id==identity),None)
                if (symbol is None or index>=len(route.points)
                    or not _close(route.points[index].x,anchor['x']) or not _close(route.points[index].y,anchor['y'])
                    or not _close(symbol.position.x,anchor['x']) or not _close(symbol.position.y,anchor['y'])):
                    _fail('EXTENSION_CROSS_REFERENCE_FAILED')
            connections.append(CanonicalDeviceConnection(identity,index,anchor,terminal))
        connections=tuple(connections)
    junctions = None
    circuit = None
    if version >= 5:
        circuit = _name(data['circuit_id'], 'INVALID_ROUTE_DETAIL', nullable=True, maximum=80)
        if type(data['junction_connections']) is not list or len(data['junction_connections']) > 512:
            _fail('INVALID_ROUTE_DETAIL')
        junctions = []
        indices = {c.point_index for c in connections}
        for raw in data['junction_connections']:
            contact = _exact_keys(raw, {'junction_id', 'point_index', 'anchor'}, 'INVALID_ROUTE_DETAIL')
            identity = _name(contact['junction_id'], 'INVALID_ROUTE_DETAIL', maximum=64)
            if not re.fullmatch(r'junction-[0-9]{4}', identity): _fail('INVALID_ROUTE_DETAIL')
            index = _integer(contact['point_index'], 'INVALID_ROUTE_DETAIL')
            anchor = _exact_keys(contact['anchor'], {'x', 'y', 'elevation_meters'}, 'INVALID_ROUTE_DETAIL')
            anchor = {k: _number(v, 'INVALID_ROUTE_DETAIL', nonnegative=k!='elevation_meters') for k, v in anchor.items()}
            if index < 0 or index > 2047 or index in indices: _fail('INVALID_ROUTE_DETAIL')
            indices.add(index)
            if base_document:
                route = next(r for r in base_document.routes if r.id == route_id)
                if index >= len(route.points): _fail('EXTENSION_CROSS_REFERENCE_FAILED')
                point = route.points[index]
                if point.project_floor_id != base_document.floor.project_floor_id or any(not _close(getattr(point, k), v) for k, v in anchor.items()):
                    _fail('EXTENSION_CROSS_REFERENCE_FAILED')
            junctions.append(dict(junction_id=identity, point_index=index, anchor=anchor))
        junctions = tuple(junctions)
    metadata={}
    for key in ('vertex_ids','network_lineage'):
        if key not in data: continue
        values=data[key]
        if type(values) is not list or not 1<=len(values)<=2048: _fail('INVALID_ROUTE_DETAIL')
        for item in values:
            if not isinstance(item,str) or not re.fullmatch(r'[A-Za-z0-9_.:-]{1,160}',item): _fail('INVALID_ROUTE_DETAIL')
        if key=='vertex_ids' and base_document and len(values)!=len(next(r for r in base_document.routes if r.id==route_id).points): _fail('EXTENSION_CROSS_REFERENCE_FAILED')
        if key=='vertex_ids' and base_document:
            positions={}
            for identity,point in zip(values,next(r for r in base_document.routes if r.id==route_id).points):
                if identity in positions and positions[identity]!=point:_fail('EXTENSION_CROSS_REFERENCE_FAILED')
                positions[identity]=point
        metadata[key]=tuple(values)
    return CanonicalRouteDetail(
        route_id=route_id,
        route_kind=route_kind,
        provenance_ref=provenance_ref,
        device_connections=connections,
        junction_connections=junctions, circuit_id=circuit, **metadata,
    )


def canonical_extension_from_dict(
    value: object,
    base_document: CanonicalGeometryDocument | None = None,
) -> CanonicalExtensionV2:
    data = _exact_keys(
        value,
        {
            "extension_schema_version",
            "base_schema_version",
            "source_plane_reference",
            "openings",
            "panels",
            "symbol_details",
            "route_details",
        },
        "INVALID_EXTENSION_DOCUMENT",
    )
    version = data['extension_schema_version']
    if type(version) is not int or version not in (2, 3, 4, 5, 6, 7):
        _fail("UNSUPPORTED_EXTENSION_VERSION")
    if type(data["base_schema_version"]) is not int or data["base_schema_version"] != BASE_SCHEMA_VERSION:
        _fail("INVALID_EXTENSION_DOCUMENT")

    source_plane = _source_plane_reference(data["source_plane_reference"])
    cs: CanonicalCoordinateSystem | None = None
    valid_wall_ids: set[int] | None = None
    valid_symbol_ids: set[str] | None = None
    valid_route_ids: set[int] | None = None

    if base_document is not None:
        cs = base_document.coordinate_system
        if (
            source_plane.width_pixels != cs.image_width_pixels
            or source_plane.height_pixels != cs.image_height_pixels
        ):
            _fail("INVALID_SOURCE_PLANE_REFERENCE")
        valid_wall_ids = {wall.id for wall in base_document.walls}
        valid_symbol_ids = {symbol.id for symbol in base_document.symbols}
        valid_route_ids = {route.id for route in base_document.routes}

    if type(data["openings"]) is not list:
        _fail("INVALID_EXTENSION_DOCUMENT")
    openings = tuple(
        _opening(item, cs, valid_wall_ids)
        for item in data["openings"]
    )
    opening_ids = [op.id for op in openings]
    if len(opening_ids) != len(set(opening_ids)):
        _fail("INVALID_OPENING")

    if type(data["panels"]) is not list:
        _fail("INVALID_EXTENSION_DOCUMENT")
    panels = tuple(
        _panel(item, cs)
        for item in data["panels"]
    )
    panel_ids = [p.id for p in panels]
    if len(panel_ids) != len(set(panel_ids)):
        _fail("INVALID_PANEL")

    if type(data["symbol_details"]) is not list:
        _fail("INVALID_EXTENSION_DOCUMENT")
    symbol_details = tuple(
        _symbol_detail(item, valid_symbol_ids, version=version, valid_wall_ids=valid_wall_ids)
        for item in data["symbol_details"]
    )
    detail_ids = [d.symbol_id for d in symbol_details]
    if len(detail_ids) != len(set(detail_ids)):
        _fail("INVALID_SYMBOL_DETAIL")

    if type(data["route_details"]) is not list:
        _fail("INVALID_EXTENSION_DOCUMENT")
    route_details = tuple(
        _route_detail(item, valid_route_ids, version=version, base_document=base_document)
        for item in data["route_details"]
    )
    detail_route_ids = [d.route_id for d in route_details]
    if len(detail_route_ids) != len(set(detail_route_ids)):
        _fail("INVALID_ROUTE_DETAIL")
    if version>=4:
        mounts={s.symbol_id:s.installation for s in symbol_details if s.installation is not None}
        for detail in route_details:
            for contact in detail.device_connections:
                if contact.symbol_id not in mounts or not _close(contact.anchor['elevation_meters'],mounts[contact.symbol_id].elevation_meters):
                    _fail('INVALID_ROUTE_DETAIL')
    if version >= 6:
        terminals = {}
        for detail in route_details:
            for contact in detail.device_connections:
                if contact.terminal_id:
                    terminals.setdefault((contact.symbol_id,contact.terminal_id), []).append((detail,contact.anchor))
        if len(terminals)>4096 or sum(map(len,terminals.values()))>16384: _fail('INVALID_ROUTE_DETAIL')
        for contacts in terminals.values():
            first,anchor=contacts[0]
            if any(detail.circuit_id!=first.circuit_id or any(not _close(point[k],anchor[k]) for k in anchor)
                   for detail,point in contacts): _fail('INVALID_ROUTE_DETAIL')
    if version >= 5:
        junctions = {}
        for detail in route_details:
            for contact in detail.junction_connections:
                junctions.setdefault(contact['junction_id'], []).append((detail, contact['anchor']))
        if len(junctions) > 4096 or sum(map(len, junctions.values())) > 16384: _fail('INVALID_ROUTE_DETAIL')
        for contacts in junctions.values():
            first, anchor = contacts[0]
            if len({detail.route_id for detail, _ in contacts}) < 2: _fail('INVALID_ROUTE_DETAIL')
            if any(detail.circuit_id != first.circuit_id or any(not _close(point[k], anchor[k]) for k in anchor)
                   for detail, point in contacts): _fail('INVALID_ROUTE_DETAIL')

    return CanonicalExtensionV2(
        extension_schema_version=version,
        base_schema_version=BASE_SCHEMA_VERSION,
        source_plane_reference=source_plane,
        openings=openings,
        panels=panels,
        symbol_details=symbol_details,
        route_details=route_details,
    )


def compose_canonical_view(
    base_document: CanonicalGeometryDocument,
    extension: CanonicalExtensionV2 | None = None,
) -> dict[str, object]:
    result = base_document.to_dict()
    result["extension"] = extension.to_dict() if extension is not None else None
    return result


