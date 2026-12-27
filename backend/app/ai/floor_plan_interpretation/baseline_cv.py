from __future__ import annotations

from dataclasses import asdict, dataclass
from math import hypot

import cv2
import numpy as np

from app.ai.floor_plan_interpretation.candidate import (
    AffineTransform,
    CandidateCollection,
    CandidateWarning,
    EvidenceRegion,
    FloorPlanInterpretationPayload,
    ObservedRoutes,
    PageAssessment,
    PageSignals,
    PixelBounds,
    PixelPoint,
    RoomCandidate,
    SCHEMA_VERSION,
    SourcePlane,
    SymbolCandidate,
    WallCandidate,
)
from app.ai.wall_detection.config import WallDetectionParameters
from app.ai.wall_detection.detector import detect_wall_lines
from app.ai.floor_plan_interpretation.chromatic_walls import CONFIGURATION as CHROMATIC_CONFIGURATION
from app.ai.wall_detection.paired_boundaries import CONFIGURATION as PAIRED_CONFIGURATION
from app.ai.floor_plan_interpretation.fixture_wiring import CONFIGURATION as FIXTURE_WIRING_CONFIGURATION


MAXIMUM_IMAGE_EDGE = 4096
MAXIMUM_IMAGE_PIXELS = 60_000_000
SAFE_ERROR_MESSAGE = "The local floor-plan interpretation failed."
# Bump when preprocessing/structural evidence changes; independent of symbol weights.
EVIDENCE_VERSION = "cv-raster-tolerant-paired-wall-bands-v18"


class BaselineCVError(RuntimeError):
    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__(SAFE_ERROR_MESSAGE)


@dataclass(frozen=True)
class BaselineCVParameters:
    maximum_walls: int = 300
    maximum_rooms: int = 100
    maximum_symbols: int = 500
    minimum_room_area_ratio: float = 0.002
    maximum_room_area_ratio: float = 0.80

    def __post_init__(self) -> None:
        if (
            any(
                not isinstance(value, int) or isinstance(value, bool) or value <= 0
                for value in (
                    self.maximum_walls,
                    self.maximum_rooms,
                    self.maximum_symbols,
                )
            )
            or not 0 < self.minimum_room_area_ratio < self.maximum_room_area_ratio < 1
        ):
            raise BaselineCVError("INVALID_CONFIGURATION")


def wall_parameters(width, height, maximum_walls=300):
    return WallDetectionParameters(
        hough_vote_threshold=max(20, round(min(width, height) * 0.012)),
        minimum_line_length=max(24, min(width, height) * 0.02),
        maximum_line_gap=max(6, min(width, height) * 0.004),
        maximum_candidates=maximum_walls, structural_mode=True)


def preprocessing_configuration(width, height):
    """Actual source-pixel configuration, not a paper-size/DPI assumption."""
    return dict(version=EVIDENCE_VERSION, color='RGB-to-gray', resize='none',
                threshold='adaptive-gaussian', block_size=max(31, round(min(width, height)*.09)) | 1,
                threshold_c=12, continuity_c=8, parameters=asdict(BaselineCVParameters()),
                walls=asdict(wall_parameters(width, height)),
                chromatic_walls=CHROMATIC_CONFIGURATION.copy(), paired_wall_boundaries=PAIRED_CONFIGURATION.copy(), switch_gang_policy='provisional-switch-gang-count-v1', wall_band_geometry='qualified-band-centres-v2',
                wall_junctions='source-supported-overshoot-trim-dedup-v3',
                rooms='final-wall-thickness-bounded-directional-closure-v1',
                fixture_wiring=FIXTURE_WIRING_CONFIGURATION.copy(),
                opencv=cv2.__version__, numpy=np.__version__)


def _validate_image(source: object) -> np.ndarray:
    if (
        not isinstance(source, np.ndarray)
        or source.dtype != np.uint8
        or source.ndim != 3
        or source.shape[2] != 3
        or source.shape[0] <= 0
        or source.shape[1] <= 0
    ):
        raise BaselineCVError("INVALID_IMAGE")
    height, width = source.shape[:2]
    if (
        max(width, height) > MAXIMUM_IMAGE_EDGE
        or width * height > MAXIMUM_IMAGE_PIXELS
    ):
        raise BaselineCVError("UNSAFE_DIMENSIONS")
    return source


def _column_frame_bounds(ink):
    """A repeated architectural-column frame can separate drawing from titles.

    Require a broad four-column top row and two opposing lower columns over a
    substantial page area. Compact device glyphs alone cannot establish scope.
    Never applies to an explicitly selected drawing region.
    """
    height,width=ink.shape
    size=max(3,round(min(width,height)*.01))|1
    core=cv2.erode(ink,np.ones((size,size),np.uint8))
    contours,_=cv2.findContours(core,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    boxes=[cv2.boundingRect(c) for c in contours]
    boxes=[b for b in boxes if min(b[2:])>=size*.85 and max(b[2:])<=size*5
           and .65<=b[2]/b[3]<=1.55]
    if not 8<=len(boxes)<=256:
        return None
    rows=[]
    for box in sorted(boxes,key=lambda b:b[1]+b[3]/2):
        cy=box[1]+box[3]/2
        if not rows or abs(cy-np.mean([b[1]+b[3]/2 for b in rows[-1]]))>size*2:
            rows.append([])
        rows[-1].append(box)
    frames=[]
    for top in rows:
        if len(top)<4:
            continue
        left=min(b[0] for b in top); right=max(b[0]+b[2] for b in top)
        y=min(b[1] for b in top)
        for bottom in rows:
            low=min(b[0] for b in bottom); high=max(b[0]+b[2] for b in bottom)
            end=max(b[1]+b[3] for b in bottom)
            if (len(bottom)<2 or end-y<height*.4 or right-left<width*.25
                    or (right-left)*(end-y)<width*height*.2
                    or abs(low-left)>size*5 or abs(high-right)>size*5):
                continue
            padding=size*2
            x0=max(0,min(left,low)-padding); y0=max(0,y-padding)
            x1=min(width,max(right,high)+padding); y1=min(height,end+padding)
            frames.append((x0,y0,x1-x0,y1-y0))
    return max(frames,key=lambda b:b[2]*b[3]) if frames else None


def _plan_bounds(ink: np.ndarray) -> tuple[int, int, int, int]:
    height, width = ink.shape
    column_frame=_column_frame_bounds(ink)
    if column_frame is not None:
        return column_frame
    working = ink.copy()
    margin = max(2, round(min(width, height) * 0.015))
    working[:margin, :] = 0
    working[-margin:, :] = 0
    working[:, :margin] = 0
    working[:, -margin:] = 0
    join_size = max(3, round(min(width, height) * 0.003))
    if join_size % 2 == 0:
        join_size += 1
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (join_size, join_size))
    joined = cv2.morphologyEx(working, cv2.MORPH_CLOSE, kernel)
    joined = cv2.dilate(joined, kernel, iterations=1)
    count, _, stats, _ = cv2.connectedComponentsWithStats(joined, 8)
    candidates: list[tuple[int, int, int, int, int]] = []
    minimum_component = max(64, round(width * height * 0.0005))
    for index in range(1, count):
        x, y, component_width, component_height, area = (
            int(value) for value in stats[index]
        )
        if area < minimum_component:
            continue
        candidates.append((area, x, y, component_width, component_height))
    if not candidates:
        return margin, margin, width - 2 * margin, max(1, height - 2 * margin)
    _, x, y, component_width, component_height = max(
        candidates,
        key=lambda item: (item[0], item[3] * item[4], -item[2], -item[1]),
    )
    # Keep scope expansion small. Extra border/annotation strokes change the
    # bounded outline vote pool and can erase otherwise continuous walls.
    padding = max(6, round(min(width, height) * 0.01))
    left = max(margin, x - padding)
    top = max(margin, y - padding)
    right = min(width - margin, x + component_width + padding)
    bottom = min(height - margin, y + component_height + padding)
    return left, top, max(1, right - left), max(1, bottom - top)


def _room_boundaries(
    ink: np.ndarray,
    plan_bounds: tuple[int, int, int, int],
    parameters: BaselineCVParameters,
) -> tuple[tuple[tuple[tuple[int, int], ...], ...], bool]:
    x, y, width, height = plan_bounds
    plan_ink = ink[y : y + height, x : x + width]
    barrier_size = max(3, round(min(width, height) * 0.0025))
    if barrier_size % 2 == 0:
        barrier_size += 1
    kernel = cv2.getStructuringElement(
        cv2.MORPH_ELLIPSE,
        (barrier_size, barrier_size),
    )
    # The caller supplies qualified walls, not raw plan ink. Preserve short and
    # angled partitions; directional masks are only for bounded advisory bridges.
    span = max(12, round(min(width, height) * 0.12))
    horizontal = cv2.morphologyEx(plan_ink, cv2.MORPH_OPEN,
                                 cv2.getStructuringElement(cv2.MORPH_RECT, (span, 1)))
    vertical = cv2.morphologyEx(plan_ink, cv2.MORPH_OPEN,
                               cv2.getStructuringElement(cv2.MORPH_RECT, (1, span)))
    distances = cv2.distanceTransform(plan_ink, cv2.DIST_L2, 3)
    radii = distances[distances > 0]
    thickness = float(np.percentile(radii, 75))*2 if radii.size else 1
    span = max(3, min(round(thickness*3), round(min(width,height)*.08))) | 1
    # Closing the union horizontally also joined nearby parallel vertical walls.
    # Close only each direction's own sustained strokes, never the perpendicular
    # family. Wide unsupported openings remain open for review.
    horizontal = cv2.morphologyEx(horizontal, cv2.MORPH_CLOSE,
                                 cv2.getStructuringElement(cv2.MORPH_RECT, (span, 1)))
    vertical = cv2.morphologyEx(vertical, cv2.MORPH_CLOSE,
                               cv2.getStructuringElement(cv2.MORPH_RECT, (1, span)))
    room_ink = cv2.bitwise_or(plan_ink, cv2.bitwise_or(horizontal,vertical))
    barriers = cv2.morphologyEx(room_ink, cv2.MORPH_CLOSE, kernel)
    barriers = cv2.dilate(barriers, kernel, iterations=1)
    free_space = cv2.bitwise_not(barriers)
    component_count, labels, stats, _ = cv2.connectedComponentsWithStats(
        free_space,
        8,
    )
    plan_area = width * height
    minimum_area = plan_area * parameters.minimum_room_area_ratio
    maximum_area = plan_area * parameters.maximum_room_area_ratio
    boundaries: list[tuple[tuple[int, int], ...]] = []
    for index in range(1, component_count):
        component_x, component_y, component_width, component_height, area = (
            int(value) for value in stats[index]
        )
        touches_edge = (
            component_x == 0
            or component_y == 0
            or component_x + component_width >= width
            or component_y + component_height >= height
        )
        if (touches_edge or not minimum_area <= area <= maximum_area
                or min(component_width, component_height) < min(width, height) * 0.06):
            continue
        component = np.where(labels == index, 255, 0).astype(np.uint8)
        contours, hierarchy = cv2.findContours(
            component,
            cv2.RETR_CCOMP,
            cv2.CHAIN_APPROX_SIMPLE,
        )
        if not contours:
            continue
        # The contract has one boundary, not a polygon-with-holes. Filling an
        # exterior contour would swallow enclosed shafts/courts. Keep such a
        # component unresolved rather than inventing a solid floor through it.
        outer = max(range(len(contours)),key=lambda i: cv2.contourArea(contours[i]))
        if hierarchy[0,outer,2] != -1:
            continue
        # Preserve L-shaped interiors rather than filling them with a convex hull.
        contour = contours[outer]
        # Perimeter-proportional simplification alone erased narrow returns and
        # introduced long diagonals on large rooms. Bound deviation by wall ink.
        epsilon = max(.5,min(cv2.arcLength(contour,True)*.002,thickness*.25))
        polygon = cv2.approxPolyDP(contour, epsilon, True).reshape(-1, 2)
        if not 3 <= len(polygon) <= 256:
            continue
        points = tuple((int(px) + x, int(py) + y) for px, py in polygon)
        boundaries.append(points)
    unique = sorted(
        set(boundaries),
        key=lambda points: (
            min(point[1] for point in points),
            min(point[0] for point in points),
            -abs(cv2.contourArea(np.array(points, dtype=np.int32))),
            points,
        ),
    )
    truncated = len(unique) > parameters.maximum_rooms
    return tuple(unique[: parameters.maximum_rooms]), truncated


def with_final_wall_rooms(payload):
    """Rebuild advisory rooms after structural specialists replace wall proposals.

    Never reuse a room polygon derived from superseded walls. Scope each view
    independently; neither the page border nor a region rectangle is a barrier.
    """
    if not payload.walls.items or payload.walls.state in ('failed','unavailable'):
        return payload
    width, height = payload.source_plane.width_pixels, payload.source_plane.height_pixels
    ink = np.zeros((height,width),np.uint8)
    for wall in payload.walls.items:
        cv2.line(ink,(round(wall.start.x),round(wall.start.y)),(round(wall.end.x),round(wall.end.y)),
                 255,max(2,round(wall.estimated_thickness_pixels or 2)))
    rooms, seen, truncated = [], set(), False
    parameters = BaselineCVParameters()
    for region in payload.regions:
        if region.kind != 'plan_region':
            continue
        b = region.bounds
        left,top = max(0,round(b.x)),max(0,round(b.y))
        right,bottom = min(width,round(b.x+b.width)),min(height,round(b.y+b.height))
        if right-left < 3 or bottom-top < 3:
            continue
        boundaries, limited = _room_boundaries(ink,(left,top,right-left,bottom-top),parameters)
        truncated |= limited
        for boundary in boundaries:
            if boundary in seen:
                continue
            seen.add(boundary)
            if len(rooms) >= parameters.maximum_rooms:
                truncated = True
                break
            rooms.append(RoomCandidate(id=f'room-{len(rooms)+1:04d}',label=None,
                boundary=tuple(PixelPoint(x=x,y=y) for x,y in boundary),
                evidence_refs=(f'region:{region.id}',),ambiguity='ambiguous'))
    value = payload.model_copy(update={
        'document_state': 'partial' if rooms and payload.document_state == 'completed'
                          else payload.document_state,
        'rooms':CandidateCollection(
            state='partial' if rooms else 'unavailable',items=tuple(rooms),truncated=truncated)})
    return FloorPlanInterpretationPayload.model_validate(value.model_dump())


def _symbol_circles(
    grayscale: np.ndarray,
    plan_bounds: tuple[int, int, int, int],
    parameters: BaselineCVParameters,
) -> tuple[tuple[tuple[int, int, int], ...], bool]:
    x, y, width, height = plan_bounds
    cropped = grayscale[y : y + height, x : x + width]
    _, ink = cv2.threshold(
        cropped,
        0,
        255,
        cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU,
    )
    contours, _ = cv2.findContours(ink, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    minimum_radius = max(4, round(min(width, height) * 0.0035))
    maximum_radius = max(
        minimum_radius + 1,
        min(48, round(min(width, height) * 0.08)),
    )
    candidates = []
    for contour in contours:
        area = float(cv2.contourArea(contour))
        perimeter = float(cv2.arcLength(contour, True))
        if area <= 0 or perimeter <= 0:
            continue
        center, radius_value = cv2.minEnclosingCircle(contour)
        center_x, center_y = (round(center[0]), round(center[1]))
        radius = round(radius_value)
        circularity = 4 * np.pi * area / (perimeter * perimeter)
        contour_x, contour_y, contour_width, contour_height = cv2.boundingRect(contour)
        aspect_ratio = contour_width / contour_height
        if not (
            minimum_radius <= radius <= maximum_radius
            and circularity >= 0.55
            and 0.65 <= aspect_ratio <= 1.35
            and radius <= center_x < width - radius
            and radius <= center_y < height - radius
        ):
            continue
        candidates.append((center_x + x, center_y + y, radius))
    ordered = sorted(
        set(candidates),
        key=lambda value: (value[1], value[0], value[2]),
    )
    selected: list[tuple[int, int, int]] = []
    for candidate in ordered:
        if any(
            hypot(candidate[0] - other[0], candidate[1] - other[1])
            < max(candidate[2], other[2])
            for other in selected
        ):
            continue
        selected.append(candidate)
    truncated = len(selected) > parameters.maximum_symbols
    return tuple(selected[: parameters.maximum_symbols]), truncated


def _collection_state(items: tuple[object, ...], truncated: bool = False) -> str:
    if truncated:
        return "partial"
    return "completed" if items else "empty"


def interpret_floor_plan_baseline(
    source_rgb: np.ndarray,
    *,
    parameters: BaselineCVParameters | None = None,
    selected_drawing: bool = False,
) -> FloorPlanInterpretationPayload:
    """Produce review-only source-pixel proposals using local deterministic CV."""
    selected = parameters or BaselineCVParameters()
    if not isinstance(selected, BaselineCVParameters) or type(selected_drawing) is not bool:
        raise BaselineCVError("INVALID_CONFIGURATION")
    source = _validate_image(source_rgb)
    height, width = source.shape[:2]
    try:
        grayscale = cv2.cvtColor(source.copy(), cv2.COLOR_RGB2GRAY)
        # Local contrast preserves pale wall fills under uneven scan illumination.
        # A page-global Otsu cutoff can retain dark fixtures but erase those walls.
        block_size = max(31, round(min(width, height) * 0.09))
        if block_size % 2 == 0:
            block_size += 1
        ink = cv2.adaptiveThreshold(
            grayscale, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
            cv2.THRESH_BINARY_INV, block_size, 12,
        )
        # Explicit drawing selection already excludes unrelated page content.
        # Applying the automatic page-border heuristic again can erase valid
        # perimeter strokes at its edges. Never trim that explicit selection.
        plan_bounds = (0, 0, width, height) if selected_drawing else _plan_bounds(ink)
        symbol_circles, symbols_truncated = _symbol_circles(
            grayscale,
            plan_bounds,
            selected,
        )
        masked_binary = np.full_like(grayscale, 255)
        x, y, plan_width, plan_height = plan_bounds
        masked_binary[y : y + plan_height, x : x + plan_width] = cv2.bitwise_not(
            ink[y : y + plan_height, x : x + plan_width]
        )
        # Fainter evidence can extend an existing sustained wall, but cannot
        # independently seed fixtures, text, or new wall candidates.
        continuity = cv2.adaptiveThreshold(
            grayscale, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
            cv2.THRESH_BINARY, block_size, 8,
        )
        masked_continuity = np.full_like(grayscale, 255)
        masked_continuity[y:y + plan_height, x:x + plan_width] = continuity[y:y + plan_height, x:x + plan_width]
        wall_result = detect_wall_lines(
            masked_binary,
            continuity_source=masked_continuity,
            parameters=wall_parameters(width, height, selected.maximum_walls),
        )
        # Room proposals share structural evidence with walls. Raw lighting grids
        # must not independently partition free space into fictitious rooms.
        room_ink = np.zeros_like(ink)
        for wall in wall_result.candidates:
            cv2.line(room_ink, (wall.start.x, wall.start.y), (wall.end.x, wall.end.y),
                     255, max(2, round(wall.estimated_thickness_pixels or 2)))
        room_boundaries, rooms_truncated = _room_boundaries(room_ink, plan_bounds, selected)
    except BaselineCVError:
        raise
    except Exception:
        raise BaselineCVError("INFERENCE_FAILED") from None

    evidence_ref = ("region:region-0001",)
    walls = tuple(
        WallCandidate(
            id=f"wall-{index:04d}",
            start=PixelPoint(x=item.start.x, y=item.start.y),
            end=PixelPoint(x=item.end.x, y=item.end.y),
            estimated_thickness_pixels=item.estimated_thickness_pixels,
            evidence_refs=evidence_ref,
            ambiguity="ambiguous",
        )
        for index, item in enumerate(wall_result.candidates, start=1)
    )
    rooms = tuple(
        RoomCandidate(
            id=f"room-{index:04d}",
            label=None,
            boundary=tuple(PixelPoint(x=px, y=py) for px, py in boundary),
            evidence_refs=evidence_ref,
            ambiguity="ambiguous",
        )
        for index, boundary in enumerate(room_boundaries, start=1)
    )
    symbols = tuple(
        SymbolCandidate(
            id=f"symbol-{index:04d}",
            mapping_state="unknown",
            catalog_class_id=None,
            observed_label="unclassified circular symbol",
            center=PixelPoint(x=center_x, y=center_y),
            bounds=PixelBounds(
                x=center_x - radius,
                y=center_y - radius,
                width=radius * 2,
                height=radius * 2,
            ),
            orientation_degrees=None,
            evidence_refs=evidence_ref,
            ambiguity="ambiguous",
        )
        for index, (center_x, center_y, radius) in enumerate(symbol_circles, start=1)
    )
    any_truncated = wall_result.truncated or rooms_truncated or symbols_truncated
    warnings = (
        CandidateWarning(
            code="review_only_cv",
            severity="warning",
            message="Deterministic CV proposals require designer review and symbol class mapping.",
        ),
    )
    return FloorPlanInterpretationPayload(
        schema_version=SCHEMA_VERSION,
        document_state="partial" if any_truncated else "completed",
        source_plane=SourcePlane(width_pixels=width, height_pixels=height),
        page=PageAssessment(
            page_type="electrical_plan" if symbols else "unknown",
            quality="unknown",
            signals=PageSignals(
                electrical_content="visible" if symbols else "unknown",
                legend="unknown",
                dimensions="unknown",
                scale_evidence="unknown",
                observed_wiring="unknown",
            ),
        ),
        regions=(
            EvidenceRegion(
                id="region-0001",
                kind="plan_region",
                bounds=PixelBounds(
                    x=plan_bounds[0],
                    y=plan_bounds[1],
                    width=plan_bounds[2],
                    height=plan_bounds[3],
                ),
                local_to_source=AffineTransform(a=1, b=0, c=0, d=1, e=0, f=0),
            ),
        ),
        ocr=CandidateCollection(state="unavailable"),
        scales=CandidateCollection(state="unavailable"),
        walls=CandidateCollection(
            state=_collection_state(walls, wall_result.truncated),
            items=walls,
            truncated=wall_result.truncated,
        ),
        rooms=CandidateCollection(
            state=_collection_state(rooms, rooms_truncated),
            items=rooms,
            truncated=rooms_truncated,
        ),
        openings=CandidateCollection(state="unavailable"),
        symbols=CandidateCollection(
            state=_collection_state(symbols, symbols_truncated),
            items=symbols,
            truncated=symbols_truncated,
        ),
        panels=CandidateCollection(state="unavailable"),
        observed_routes=ObservedRoutes(state="unavailable"),
        warnings=warnings,
    )
