"""Finds candidate wall lines in a cleaned black and white plan."""
from __future__ import annotations

import math
from typing import TYPE_CHECKING

import cv2
import numpy as np

from app.ai.wall_detection.config import WallDetectionConfigurationError, WallDetectionParameters
from app.ai.wall_detection.junctions import snap_observed_junctions, unique_wall_spans
from app.ai.wall_detection.band_geometry import refine_filled_bands
from app.ai.wall_detection.results import (
    ALGORITHM, _error, CoordinateSpace, WallDetectionResult, _extract_binary_image, _empty_result,
    _canonical_segments, _candidate,
)
from app.ai.wall_detection.strokes import (
    _consolidate_wall_segments, _thin_connected_strokes, _is_repeated_grid_member, _has_compact_parallel_bars,
    _has_compact_annotated_outline,
)
from app.ai.wall_detection.paired_bands import _recover_bracketed_paired_gaps
from app.ai.wall_detection.outlines import _outlined_wall_evidence, _add_verified_outline_bands

if TYPE_CHECKING:
    from app.ai.preprocessing.pipeline import PreprocessedImage


def _detect_structural_wall_lines(
    image: np.ndarray,
    parameters: WallDetectionParameters,
    continuity_image: np.ndarray | None = None,
) -> list[tuple[int, int, int, int, float]]:
    height, width = image.shape
    if np.all(image == image.flat[0]):
        return []

    ink = np.where(image == 0, 255, 0).astype(np.uint8)
    original_ink = ink
    if cv2.countNonZero(ink) == 0:
        return []
    partial_pairs = []
    outlined = _outlined_wall_evidence(ink, parameters,
                                     cv2.bitwise_not(continuity_image) if continuity_image is not None else None,
                                     partial_pairs=partial_pairs)

    # Scans often depict walls as two dark outlines with a lighter fill. A small
    # page-scaled close restores that stroke before measuring its centerline.
    # Keep the radius below the configured continuity gap; door-sized gaps remain.
    close_size = max(1, min(round(min(width, height) * 0.008), round(parameters.maximum_line_gap * 2 + 1)))
    if close_size % 2 == 0:
        close_size += 1
    if close_size > 1:
        ink = cv2.morphologyEx(ink, cv2.MORPH_CLOSE,
                             cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (close_size, close_size)))

    if outlined is not None:
        outline_mask, outline_width = outlined[:2]
        # Keep broad solid/hatched structure as well. On an outlined plan a
        # thinner single stroke is insufficient wall evidence, even if long.
        solid_radius = max(2.5, outline_width * .5)
        # Closing bridges scan gaps but must not manufacture solid-wall evidence
        # from closely packed circuit/fixture strokes.
        solid_core = cv2.distanceTransform(original_ink, cv2.DIST_L2, 5) >= solid_radius
        solid_kernel = round(solid_radius) * 2 + 1
        solid_mask = cv2.dilate(solid_core.astype(np.uint8) * 255,
                               cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (solid_kernel, solid_kernel)))
        ink = cv2.bitwise_or(outline_mask, cv2.bitwise_and(ink, solid_mask))

    dist = cv2.distanceTransform(ink, cv2.DIST_L2, 5)
    continuity_dist = None
    if continuity_image is not None and outlined is None:
        continuity_ink = cv2.bitwise_not(continuity_image)
        if close_size > 1:
            continuity_ink = cv2.morphologyEx(
                continuity_ink, cv2.MORPH_CLOSE,
                cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (close_size, close_size)),
            )
        continuity_dist = cv2.distanceTransform(continuity_ink, cv2.DIST_L2, 5)
    ink_dist = dist[ink > 0]
    if len(ink_dist) == 0:
        return []

    # Compact solid fixtures must not set the page-wide wall stroke cutoff.
    # Measure sustained strokes instead; retain the general fallback for scans
    # containing only diagonal evidence. This is still advisory CV, not semantics.
    span = max(3, round(max(parameters.minimum_line_length * 2, min(width, height) * 0.16)))
    horizontal = cv2.morphologyEx(ink, cv2.MORPH_OPEN,
                                 cv2.getStructuringElement(cv2.MORPH_RECT, (span, 1)))
    vertical = cv2.morphologyEx(ink, cv2.MORPH_OPEN,
                               cv2.getStructuringElement(cv2.MORPH_RECT, (1, span)))
    sustained = cv2.bitwise_or(horizontal, vertical)
    sustained_radii = dist[sustained > 0]
    max_radius = float(np.max(ink_dist))
    if parameters.min_stroke_radius is not None:
        min_stroke_radius = float(parameters.min_stroke_radius)
    elif sustained_radii.size:
        stroke_radius = float(np.percentile(sustained_radii, 90))
        min_stroke_radius = max(1.25, stroke_radius * 0.4) if stroke_radius >= 2 else max(0.5, stroke_radius * 0.6)
    elif max_radius >= 4.0:
        p90 = float(np.percentile(ink_dist, 90))
        min_stroke_radius = max(2.5, min(p90 * 0.6, max_radius * 0.25))
    else:
        min_stroke_radius = max(0.5, max_radius * 0.4)

    min_wall_length = float(parameters.minimum_line_length)
    max_gap = float(parameters.maximum_line_gap)

    core = (dist >= min_stroke_radius).astype(np.uint8) * 255
    if cv2.countNonZero(core) == 0:
        return []

    k_size = int(round(2 * min_stroke_radius + 1))
    if k_size % 2 == 0:
        k_size += 1
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k_size, k_size))
    structural_ink = cv2.bitwise_and(cv2.dilate(core, kernel), ink)

    min_span = max(min_wall_length, min(width, height) * 0.12)
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(structural_ink, 8)
    clean_structural = np.zeros_like(structural_ink)

    for label in range(1, num_labels):
        comp_w = int(stats[label, cv2.CC_STAT_WIDTH])
        comp_h = int(stats[label, cv2.CC_STAT_HEIGHT])
        area = int(stats[label, cv2.CC_STAT_AREA])
        span = max(comp_w, comp_h)
        if span < min_span:
            continue
        if span < min(width, height) * 0.05 and area < (min_span * min_stroke_radius * 4):
            continue
        clean_structural[labels == label] = 255

    if cv2.countNonZero(clean_structural) == 0:
        return []

    skeleton = _thin_connected_strokes(clean_structural)

    vote_threshold = max(10, int(round(min_wall_length * 0.35)))
    try:
        lines = cv2.HoughLinesP(
            skeleton,
            parameters.hough_rho,
            math.radians(parameters.hough_theta_degrees),
            vote_threshold,
            minLineLength=int(round(min_wall_length)),
            maxLineGap=int(round(max_gap)),
        )
    except Exception:
        raise _error("HOUGH_DETECTION_FAILED") from None

    if lines is None or len(lines) == 0:
        return []

    raw_segments = []
    for line in lines:
        row = line[0] if (line.ndim == 2 or line.shape[0] == 1) else line
        x1, y1, x2, y2 = (int(v) for v in row[:4])
        length = math.hypot(x2 - x1, y2 - y1)
        if length < min_wall_length:
            continue

        num_samples = max(2, int(round(length)))
        xs = np.linspace(x1, x2, num_samples).astype(int)
        ys = np.linspace(y1, y2, num_samples).astype(int)
        valid = (xs >= 0) & (xs < width) & (ys >= 0) & (ys < height)
        if not np.any(valid):
            continue

        radii = dist[ys[valid], xs[valid]]
        median_radius = float(np.median(radii))
        if median_radius < min_stroke_radius * 0.75:
            continue

        thickness = round(median_radius * 2.0, 2)
        # Hough voting can stop before an observed stroke ends. Recover only
        # contiguous structural pixels; never extrapolate across a white opening.
        dx, dy = (x2 - x1) / length, (y2 - y1) / length
        extension_limit = max(2, round(min_wall_length),
                              round(min(width, height) * .12) if outlined is not None else 0)
        extended = []
        for ox, oy, direction in ((x1, y1, -1), (x2, y2, 1)):
            last = (ox, oy)
            for step in range(1, extension_limit + 1):
                px, py = round(ox + direction * dx * step), round(oy + direction * dy * step)
                if not (0 <= px < width and 0 <= py < height):
                    break
                supported = bool(clean_structural[py, px])
                if outlined is not None and not supported:
                    # Follow slight raster centerline jitter only within already
                    # qualified wall ink; raw wiring cannot extend this stroke.
                    radius = min(2, max(1, round(thickness * .35)))
                    for offset in range(-radius, radius + 1):
                        qx, qy = round(px - dy * offset), round(py + dx * offset)
                        if 0 <= qx < width and 0 <= qy < height and clean_structural[qy, qx]:
                            supported = True
                            break
                if not supported:
                    break
                last = (px, py)
            extended.append(last)
        (x1, y1), (x2, y2) = extended
        length = math.hypot(x2 - x1, y2 - y1)
        raw_segments.append((x1, y1, x2, y2, thickness, length))

    consolidated = _consolidate_wall_segments(
        raw_segments, width, height, max_gap, evidence_mask=clean_structural
    )
    if outlined is not None:
        # After fitting the outline bands, merge duplicate centerlines that now
        # overlap. Still require the same observed mask across any actual gap.
        consolidated = _consolidate_wall_segments(
            [(x1, y1, x2, y2, thickness, math.hypot(x2 - x1, y2 - y1))
             for x1, y1, x2, y2, thickness in consolidated],
            width, height, max_gap, evidence_mask=clean_structural)
    if continuity_dist is not None:
        recovered = []
        for x1, y1, x2, y2, thickness in consolidated:
            length = math.hypot(x2 - x1, y2 - y1)
            if length >= min(width, height) * 0.15:
                dx, dy = (x2 - x1) / length, (y2 - y1) / length
                endpoints = []
                for ox, oy, direction in ((x1, y1, -1), (x2, y2, 1)):
                    last = (ox, oy)
                    for step in range(1, round(min(width, height) * 0.12) + 1):
                        px, py = round(ox + direction * dx * step), round(oy + direction * dy * step)
                        if not (0 <= px < width and 0 <= py < height):
                            break
                        if continuity_dist[py, px] < max(min_stroke_radius, thickness * 0.25):
                            break
                        last = (px, py)
                    endpoints.append(last)
                (x1, y1), (x2, y2) = endpoints
            recovered.append((x1, y1, x2, y2, thickness, math.hypot(x2 - x1, y2 - y1)))
        # Continuation is evidence-gated too: a later geometry-only merge must
        # not undo the opening/parallel-wall guard applied before extension.
        continuity_evidence = cv2.bitwise_or(clean_structural, cv2.bitwise_not(continuity_image))
        consolidated = _consolidate_wall_segments(recovered, width, height, max_gap,
                                                evidence_mask=continuity_evidence)
    if outlined is not None and outlined[2]:
        # Keep the original stroke statistics, skeleton and Hough votes intact.
        # Excluding the frame before those stages would change unrelated walls.
        retained = []
        for segment in consolidated:
            start, end = np.asarray(segment[:2]), np.asarray(segment[2:4])
            excluded = False
            for (a, b), thickness in outlined[2]:
                a, b = np.asarray(a), np.asarray(b)
                axis = (b - a) / np.linalg.norm(b - a)
                normal = np.array([-axis[1], axis[0]])
                distances = [abs(float((point - a) @ normal)) for point in (start, end)]
                projections = sorted(float((point - a) @ axis) for point in (start, end))
                if (max(distances) <= thickness + 2 and projections[0] >= -thickness - 2
                        and projections[1] <= np.linalg.norm(b - a) + thickness + 2):
                    excluded = True
                    break
            if not excluded:
                retained.append(segment)
        consolidated = retained
    if outlined is not None and outlined[3]:
        # Recovery is endpoint-only. Never alter stroke statistics, skeleton or
        # Hough votes: additional mask ink can otherwise seed panel/wiring walls.
        unchanged, changed = [], []
        recovery_mask = np.zeros_like(ink)
        for (a, b), band_width in outlined[3]:
            cv2.line(recovery_mask,a,b,255,max(2,round(band_width)))
        combined = cv2.bitwise_or(clean_structural,recovery_mask)
        for segment in consolidated:
            x1,y1,x2,y2,thickness = segment
            origin = np.array([x1,y1],dtype=float)
            length = math.hypot(x2-x1,y2-y1)
            axis = np.array([x2-x1,y2-y1],dtype=float)/length
            normal = np.array([-axis[1],axis[0]])
            relevant = np.zeros_like(ink)
            for (a,b),band_width in outlined[3]:
                a,b = np.asarray(a),np.asarray(b)
                other_length = float(np.linalg.norm(b-a))
                if (other_length and abs(float(axis @ ((b-a)/other_length))) >= math.cos(math.radians(2))
                        and max(abs(float((p-origin) @ normal)) for p in (a,b)) <= max(2,thickness*.35)):
                    cv2.line(relevant,tuple(a),tuple(b),255,max(2,round(band_width)))
            endpoints = []
            for point,direction in ((origin,-1),(np.array([x2,y2],dtype=float),1)):
                last = point
                for step in range(1,max(2,round(min(width,height)*.15))+1):
                    next_point = point+axis*direction*step
                    px,py = np.rint(next_point).astype(int)
                    if not (0<=px<width and 0<=py<height and relevant[py,px]):
                        break
                    last = next_point
                endpoints.append(tuple(np.rint(last).astype(int)))
            (a,b),(c,d) = endpoints
            if (a,b,c,d) == segment[:4]:
                unchanged.append(segment)
            else:
                changed.append((a,b,c,d,thickness,math.hypot(c-a,d-b)))
        consolidated = unchanged + _consolidate_wall_segments(changed,width,height,max_gap,evidence_mask=combined)
    if outlined is not None and len(outlined) > 4 and outlined[4]:
        # New mask ink changes global thickness statistics and randomized Hough
        # voting, which can seed fixture/wiring artifacts. Recovery therefore
        # changes only its independently verified band and covered fragments.
        consolidated = _add_verified_outline_bands(consolidated,outlined[4])
    if outlined is not None and len(outlined) > 5 and outlined[5]:
        consolidated = _add_verified_outline_bands(consolidated, outlined[5])
    def passes_final_guards(segment):
        return (not _is_repeated_grid_member(segment, image)
                and not _has_compact_parallel_bars(segment, image)
                and not _has_compact_annotated_outline(segment, image))

    retained = [segment for segment in consolidated if passes_final_guards(segment)]
    if outlined is None:
        # Rejected fixture/grid fragments cannot acquire wall identity merely
        # by joining into a longer band that escapes the compact-glyph guard.
        retained = _recover_bracketed_paired_gaps(retained, partial_pairs,
                                                  original_ink, min_wall_length,
                                                  accept_merge=passes_final_guards)
    if outlined is not None and len(outlined)>6 and outlined[6]:
        # Supplemental original bands can describe the same cavity from its
        # adjacent outline pairs. Collapse overlapping centreline hypotheses;
        # observed evidence still gates any short-gap merge.
        # A shorter native fragment can be 'qualified' while its encompassing
        # frame rule was rejected. Apply that same exclusion AFTER supplements.
        without_frames = []
        for segment in retained:
            start,end = np.asarray(segment[:2]),np.asarray(segment[2:4])
            excluded = False
            for (a,b),thickness in outlined[2]:
                a,b = np.asarray(a),np.asarray(b)
                length = float(np.linalg.norm(b-a))
                axis = (b-a)/length
                normal = np.array([-axis[1],axis[0]])
                projections = sorted(float((p-a)@axis) for p in (start,end))
                if (max(abs(float((p-a)@normal)) for p in (start,end))<=thickness+2
                        and projections[0]>=-thickness-2 and projections[1]<=length+thickness+2):
                    excluded = True
                    break
            if not excluded:
                without_frames.append(segment)
        retained = _consolidate_wall_segments(
            [(*s, math.hypot(s[2]-s[0],s[3]-s[1])) for s in without_frames],
            width, height, max_gap, evidence_mask=outlined[0])
        retained = [s for s in retained if passes_final_guards(s)]
    if outlined is None:
        # Previously qualified faint continuation must not be trimmed against
        # the stronger seed mask alone. No new segment is seeded here.
        refinement_mask=cv2.bitwise_not(continuity_image) if continuity_dist is not None else clean_structural
        retained=refine_filled_bands(retained,refinement_mask)
    else:
        # Fit to the qualified cavity bands, not to slanted Hough endpoints.
        # Local band sections exclude widened intersections and hatch blobs.
        retained=refine_filled_bands(retained,outlined[0],preserve_width=True)
    snapped = snap_observed_junctions(retained, original_ink, max_gap)
    return unique_wall_spans([after if passes_final_guards(after) else before
            for before, after in zip(retained, snapped)])


def detect_wall_lines(
    source: "PreprocessedImage | np.ndarray",
    *,
    parameters: WallDetectionParameters | None = None,
    continuity_source: np.ndarray | None = None,
) -> WallDetectionResult:
    """Return deterministic candidate segments in raw top-left pixel space."""
    try:
        selected = (
            WallDetectionParameters()
            if parameters is None
            else parameters
        )
    except WallDetectionConfigurationError:
        raise _error("INVALID_CONFIGURATION") from None
    if not isinstance(selected, WallDetectionParameters):
        raise _error("INVALID_CONFIGURATION")
    image = _extract_binary_image(source)
    continuity_image = None
    if continuity_source is not None:
        continuity_image = _extract_binary_image(continuity_source)
        if continuity_image.shape != image.shape:
            raise _error("INVALID_DTYPE_OR_SHAPE")
    height, width = image.shape
    if np.all(image == image.flat[0]):
        return _empty_result(width, height)

    if selected.structural_mode:
        algorithm_name = "structural_stroke_centerline"
        segments_with_th = _detect_structural_wall_lines(image, selected, continuity_image)
        truncated = len(segments_with_th) > selected.maximum_candidates
        limited = segments_with_th[: selected.maximum_candidates]
        candidates = tuple(
            _candidate(
                candidate_id,
                (seg[0], seg[1], seg[2], seg[3]),
                estimated_thickness_pixels=seg[4],
            )
            for candidate_id, seg in enumerate(limited, start=1)
        )
        return WallDetectionResult(
            coordinate_space=CoordinateSpace(width=width, height=height),
            algorithm=algorithm_name,
            truncated=truncated,
            candidates=candidates,
        )

    try:
        edges = cv2.Canny(
            image.copy(),
            selected.canny_low_threshold,
            selected.canny_high_threshold,
            apertureSize=selected.canny_aperture_size,
        )
    except Exception:
        raise _error("EDGE_DETECTION_FAILED") from None
    if (
        not isinstance(edges, np.ndarray)
        or edges.dtype != np.uint8
        or edges.shape != image.shape
    ):
        raise _error("EDGE_DETECTION_FAILED")
    try:
        lines = cv2.HoughLinesP(
            edges,
            selected.hough_rho,
            math.radians(selected.hough_theta_degrees),
            selected.hough_vote_threshold,
            minLineLength=selected.minimum_line_length,
            maxLineGap=selected.maximum_line_gap,
        )
    except Exception:
        raise _error("HOUGH_DETECTION_FAILED") from None

    segments = _canonical_segments(lines, width=width, height=height)
    truncated = len(segments) > selected.maximum_candidates
    limited = segments[: selected.maximum_candidates]
    candidates = tuple(
        _candidate(candidate_id, segment)
        for candidate_id, segment in enumerate(limited, start=1)
    )
    return WallDetectionResult(
        coordinate_space=CoordinateSpace(width=width, height=height),
        algorithm=ALGORITHM,
        truncated=truncated,
        candidates=candidates,
    )
