"""Walls that a scan shows only as outlines."""
from __future__ import annotations

import math
import heapq
import cv2
import numpy as np

from app.ai.wall_detection.results import _error, _canonical_segments
from app.ai.wall_detection.strokes import _regular_thin_parallel_bars, _has_intermittent_middle_bar
from app.ai.wall_detection.paired_bands import (
    _paired_edge_stroke_width, _without_detached_enclosing_bands, _recover_paired_band_ends,
    _has_repeated_band_ties, _has_tied_axis_band, _has_observed_side_cavities, _extend_observed_pair,
    _recover_junction_backed_bands,
)


def _axis_boundary_segments(ink, minimum):
    """Bound deterministic straight-edge proposals on a dense raster.

    Dense Hough voting can choose opposing halves of parallel outlines at a
    doorway. These native pixel runs supplement only an overflowing Hough
    pool; the ordinary paired-cavity checks still decide wall membership.
    """
    result = []
    for horizontal, raster in ((True, ink), (False, ink.T)):
        retained = []
        # Stream rows with a fixed-size heap. A noisy high-resolution image
        # must not materialize millions of start/end coordinate pairs.
        for row, values in enumerate(raster):
            active = np.r_[False, values > 0, False]
            transitions = np.flatnonzero(active[1:] != active[:-1])
            for low, stop in zip(transitions[::2], transitions[1::2]):
                if stop-low < minimum:
                    continue
                # Longest first; ties retain the smallest source coordinates.
                entry = (int(stop-low), -row, -int(low), int(stop-1))
                if len(retained) < 128:
                    heapq.heappush(retained, entry)
                elif entry > retained[0]:
                    heapq.heapreplace(retained, entry)
        runs = [(-row, -low, high) for _, row, low, high
                in sorted(retained, reverse=True)]
        result.extend((int(lo), int(row), int(hi), int(row)) if horizontal
                      else (int(row), int(lo), int(row), int(hi))
                      for row, lo, hi in runs)
    return result


def _outlined_wall_evidence(ink, parameters, continuity_ink=None, *, partial_pairs=None):
    """Bounded paired-ink evidence, not the two edges of one filled wire.

    Only activate the outlined drawing style when long observed pairs exist in
    two directions. Single strokes retain the legacy path on solid-wall plans.
    No sheet-specific coordinates or symbol classifications enter this test.
    """
    height, width = ink.shape
    minimum = max(16, round(parameters.minimum_line_length))
    try:
        raw = cv2.HoughLinesP(ink, 1, math.pi / 180, max(12, minimum // 2),
                              minLineLength=minimum, maxLineGap=round(parameters.maximum_line_gap))
    except Exception:
        raise _error("HOUGH_DETECTION_FAILED") from None
    if raw is None:
        return None
    canonical = _canonical_segments(raw, width=width, height=height)
    axis_segments = set()
    if len(canonical) > 256:
        # On dense weighted scans many pixels of the same stroke crowd other
        # edges out of the 256-line pool. Retry voting on rising ink boundaries
        # only when that pool is exceeded. Sparse drawings keep their exact
        # existing votes; all width/cavity checks still use ORIGINAL ink.
        vote_ink = ink.copy()
        duplicate = ((ink[1:, 1:] > 0) & (ink[:-1, 1:] > 0) & (ink[1:, :-1] > 0))
        vote_ink[1:, 1:][duplicate] = 0
        try:
            raw = cv2.HoughLinesP(vote_ink, 1, math.pi / 180, max(12, minimum // 2),
                                  minLineLength=minimum, maxLineGap=round(parameters.maximum_line_gap))
        except Exception:
            raise _error("HOUGH_DETECTION_FAILED") from None
        if raw is None:
            return None
        canonical = _canonical_segments(raw, width=width, height=height)
        axis_segments = set(_axis_boundary_segments(vote_ink, minimum))
        canonical += list(axis_segments)
    # Reserve evidence in both axes: horizontal duplicates on a wide page must
    # not crowd vertical wall mates out of the bounded pool. Native runs only
    # propose pixels; cavity, width, bundle and tie checks below still qualify.
    native_axes = sorted(set(_axis_boundary_segments(ink, minimum)))
    balanced_axes = _has_tied_axis_band(native_axes,ink,minimum)
    if balanced_axes:
        canonical += native_axes
        axis_segments.update(native_axes)
    lines = []
    for x1, y1, x2, y2 in canonical:
        length = math.hypot(x2 - x1, y2 - y1)
        if length >= minimum:
            lines.append((length, x1, y1, x2, y2))
    ranked = sorted(set(lines), key=lambda row: (-row[0], row[1:]))
    if balanced_axes:
        groups = [[], [], []]
        for row in ranked:
            _, x1, y1, x2, y2 = row
            group = 0 if abs(y2-y1) <= 1 else 1 if abs(x2-x1) <= 1 else 2
            groups[group].append(row)
        reserved = set(groups[0][:96] + groups[1][:96] + groups[2][:64])
        for row in ranked:
            if len(reserved) >= 256:
                break
            reserved.add(row)
        # Keep a shorter native mate of an already retained bank only when its
        # observed strip has wall-like aspect and white side cavities. Reserving
        # every native run would also promote compact device/fixture outlines.
        mates=set()
        maximum=min(64,max(4,min(width,height)*.03))
        for x1,y1,x2,y2 in native_axes:
            horizontal=y1==y2
            for _,ax,ay,bx,by in reserved:
                if horizontal and abs(by-ay)<=1:
                    spacing=abs((ay+by)/2-y1)
                    lo,hi=max(x1,min(ax,bx)),min(x2,max(ax,bx))
                    t=np.linspace(lo+1,hi-1,64)
                    px,qx=t,t;py=np.full(64,y1);qy=np.full(64,(ay+by)/2)
                elif not horizontal and abs(bx-ax)<=1:
                    spacing=abs((ax+bx)/2-x1)
                    lo,hi=max(y1,min(ay,by)),min(y2,max(ay,by))
                    t=np.linspace(lo+1,hi-1,64)
                    px=np.full(64,x1);qx=np.full(64,(ax+bx)/2);py,qy=t,t
                else:
                    continue
                if (2<=spacing<=maximum and hi-lo>=max(minimum*2,spacing*12)
                        and _has_observed_side_cavities(ink,px,py,qx,qy)):
                    mates.add((math.hypot(x2-x1,y2-y1),x1,y1,x2,y2))
                    break
        reserved.update(mates)
        lines = sorted(reserved, key=lambda row: (-row[0], row[1:]))
    else:
        lines = ranked[:256]
    # Native-resolution outlines scale with the drawing. A fixed 32px cap
    # makes the same hollow wall lose its evidence on a higher-resolution
    # upload, then falls back to treating bold circuit strokes as walls. Keep
    # the search page-scaled and bounded; pair cavity/width checks still decide
    # whether the wider gap is observed architectural evidence.
    maximum_separation = min(64, max(4, min(width, height) * .03))
    long_span = max(minimum * 2, min(width, height) * .14)
    nearby_ink = cv2.dilate(ink, np.ones((3, 3), dtype=np.uint8))
    original_binary = cv2.bitwise_not(ink)
    pairs = []
    axis_pairs = []
    tied_pairs = []
    center_obscured = []
    strong_directions = set()
    for index, (length, x1, y1, x2, y2) in enumerate(lines):
        tx, ty = (x2 - x1) / length, (y2 - y1) / length
        for other_length, ax, ay, bx, by in lines[index + 1:]:
            alignment = abs(tx * (bx - ax) + ty * (by - ay)) / other_length
            if alignment < math.cos(math.radians(2)):
                continue
            da = -ty * (ax - x1) + tx * (ay - y1)
            db = -ty * (bx - x1) + tx * (by - y1)
            separation = abs((da + db) / 2)
            if not 2 <= separation <= maximum_separation or abs(da - db) > max(1, separation * .3):
                continue
            ta, tb = tx * (ax - x1) + ty * (ay - y1), tx * (bx - x1) + ty * (by - y1)
            start, end = max(0, min(ta, tb)), min(length, max(ta, tb))
            if end - start < max(minimum, min(length, other_length) * .6):
                continue
            samples = np.linspace(start + 1, end - 1, 64)
            distance = (da + db) / 2
            px, py = x1 + samples * tx, y1 + samples * ty
            qx, qy = px - ty * distance, py + tx * distance
            mx, my = (px + qx) / 2, (py + qy) / 2
            coordinates = [np.rint(v).astype(int) for v in (px, py, qx, qy, mx, my)]
            sx, sy, ex, ey, cx, cy = coordinates
            if (min(sx.min(), ex.min(), cx.min()) < 0 or max(sx.max(), ex.max(), cx.max()) >= width
                    or min(sy.min(), ey.min(), cy.min()) < 0 or max(sy.max(), ey.max(), cy.max()) >= height):
                continue
            # A wire's Canny edges enclose black, not a persistent white cavity.
            if np.mean((nearby_ink[sy, sx] > 0) & (nearby_ink[ey, ex] > 0)) < .8:
                continue
            center_white = float(np.mean(ink[cy,cx]==0))
            obscured = center_white < .45
            if obscured:
                # A construction/hatch stroke can occupy the exact center of a
                # hollow wall. Require white ORIGINAL pixels in both interior
                # lanes, one sustained >=80%; defer acceptance until both ends
                # meet independently established transverse wall bands. This
                # does not accept the filled interior of a thick single wire.
                if center_white < .1 or not _has_observed_side_cavities(ink,px,py,qx,qy):
                    continue
            radius = min(12, max(3, round(separation / 2)))
            edge_widths = [_paired_edge_stroke_width(ink, xx, yy, -ty, tx, radius)
                           for xx, yy in ((px, py), (qx, qy))]
            if min(edge_widths) == 0 or max(edge_widths) > min(edge_widths) * 2.2:
                # A bold circuit beside one thin wall outline is not a wall pair.
                continue
            if (separation > max(edge_widths) * 4
                    and max(edge_widths)-min(edge_widths) > max(1.,min(edge_widths)*.6)):
                # Widely separated, differently weighted strokes are weak pair
                # evidence (e.g. a circuit beside the building boundary). Allow
                # one-pixel raster uncertainty before comparing stroke weights;
                # 1px/2px outlines are not a bold circuit plus a thin boundary.
                continue
            center = (x1 - ty * distance / 2, y1 + tx * distance / 2)
            endpoints = tuple((round(center[0] + t * tx), round(center[1] + t * ty)) for t in (start, end))
            # A repeated bundle of equally thin strokes is not a two-outline
            # wall cavity. Do not fill each neighboring pair into a solid wall.
            band = (*endpoints[0],*endpoints[1],separation+1)
            tied = _has_repeated_band_ties((endpoints,separation+1),ink,minimum)
            if obscured and tied:
                # A centre/datum stroke inside a wall is not an empty cavity.
                # White side lanes PLUS distributed original transverse ties
                # independently qualify the band; do not defer every perimeter
                # to junction anchors that were themselves deferred.
                obscured = False
            if _regular_thin_parallel_bars(band,original_binary):
                # Only an intermittent center stroke between two outer outlines
                # may be rescued by TWO observed wall junctions. Continuous
                # three-wire bundles and all wider repeated bundles stay out.
                if tied:
                    tied_pairs.append((endpoints,separation+1))
                elif (not _has_intermittent_middle_bar(band,original_binary)
                        or not _has_observed_side_cavities(ink,px,py,qx,qy)):
                    continue
                else:
                    obscured = True
            if obscured:
                center_obscured.append((endpoints,separation+1))
                continue
            pairs.append((endpoints, separation + 1))
            if ((x1, y1, x2, y2) in axis_segments
                    and (ax, ay, bx, by) in axis_segments and end-start >= long_span):
                axis_pairs.append((endpoints, separation + 1))
            if end - start >= long_span:
                strong_directions.add('horizontal' if abs(tx) > abs(ty) else 'vertical')
    # Mixed-style drawings may provide clear hollow evidence in only one
    # direction. Preserve those observed pairs for bracketed recovery without
    # switching the page-wide solid/outline inference mode.
    if partial_pairs is not None and len(pairs) <= 512:
        partial_pairs.extend(pairs)
    if len(strong_directions) != 2:
        return None
    # Bound recovery and require an independently established first wave.
    recovered_bands = []
    if len(center_obscured) <= 512:
        supports = tuple(pairs)
        # A compact fixture cannot acquire structural identity merely because
        # its short edges connect to longer circuit strokes. It must be long
        # BEFORE observed-edge recovery as well as after it.
        extended = dict.fromkeys(_extend_observed_pair(pair,nearby_ink)
                                 for pair in dict.fromkeys(center_obscured)
                                 if math.dist(*pair[0]) >= long_span)
        recovered_bands = _recover_junction_backed_bands(extended,supports,long_span,minimum)
    qualified = set(_without_detached_enclosing_bands(pairs))
    rejected = [pair for pair in pairs if pair not in qualified]
    mask = np.zeros_like(ink)
    for (start, end), thickness in pairs:
        cv2.line(mask, start, end, 255, max(2, round(thickness)))
    recovery = _recover_paired_band_ends(pairs,ink,continuity_ink,minimum)
    # Retain independently qualified long axis bands if skeleton voting later
    # misses one door-separated half. This only supplements dense-pool cases.
    axis_pairs = [pair for pair in dict.fromkeys(axis_pairs + tied_pairs) if pair in qualified]
    return mask, float(np.median([thickness for _, thickness in pairs])), rejected, recovery, recovered_bands, axis_pairs, balanced_axes


def _add_verified_outline_bands(segments,bands):
    """Add observed recovery without reseeding Hough votes or unrelated geometry."""
    result = list(segments)
    for (start,end),thickness in bands:
        start,end = np.asarray(start,dtype=float),np.asarray(end,dtype=float)
        length = float(np.linalg.norm(end-start))
        axis = (end-start)/length
        normal = np.array([-axis[1],axis[0]])
        covered = []
        present = False
        for index,segment in enumerate(result):
            a,b = np.asarray(segment[:2]),np.asarray(segment[2:4])
            other_length = float(np.linalg.norm(b-a))
            if (other_length == 0 or abs(float(axis @ ((b-a)/other_length))) < math.cos(math.radians(2))
                    or max(abs(float((p-start) @ normal)) for p in (a,b)) > max(2,thickness*.25)):
                continue
            low,high = sorted(float((point-start) @ axis) for point in (a,b))
            if low <= 1 and high >= length-1:
                present = True
                break
            if low >= -1 and high <= length+1:
                covered.append(index)
        if not present:
            result = [segment for index,segment in enumerate(result) if index not in covered]
            result.append((*map(int,start),*map(int,end),float(thickness)))
    return result
