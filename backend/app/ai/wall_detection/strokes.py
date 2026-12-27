"""Single strokes: joining and thinning them, and telling walls from grids, stairs and labels."""
from __future__ import annotations

import math
import cv2
import numpy as np

from app.ai.wall_detection.results import _error


def _consolidate_wall_segments(
    segments: list[tuple[int, int, int, int, float, float]],
    width: int,
    height: int,
    max_gap: float,
    evidence_mask: np.ndarray | None = None,
) -> list[tuple[int, int, int, int, float]]:
    if not segments:
        return []

    def line_eq(s: tuple[int, int, int, int, float, float]) -> tuple[float, float, float, float, float]:
        x1, y1, x2, y2, th, l = s
        dx = x2 - x1
        dy = y2 - y1
        length = math.hypot(dx, dy)
        angle = math.degrees(math.atan2(dy, dx)) % 180.0
        if length == 0:
            return angle, 0.0, 0.0, 0.0, 0.0
        a = -dy / length
        b = dx / length
        c = -(a * x1 + b * y1)
        return angle, a, b, c, length

    canon = []
    for x1, y1, x2, y2, th, l in segments:
        if (y2, x2) < (y1, x1):
            x1, y1, x2, y2 = x2, y2, x1, y1
        canon.append((x1, y1, x2, y2, th, l))

    used = [False] * len(canon)
    merged: list[tuple[int, int, int, int, float]] = []
    indices = sorted(range(len(canon)), key=lambda i: canon[i][5], reverse=True)

    for i in indices:
        if used[i]:
            continue
        used[i] = True
        group = [canon[i]]
        ang1, a1, b1, c1, _ = line_eq(canon[i])
        tx = b1
        ty = -a1

        p1_start = canon[i][0] * tx + canon[i][1] * ty
        p1_end = canon[i][2] * tx + canon[i][3] * ty
        if p1_start > p1_end:
            p1_start, p1_end = p1_end, p1_start

        for j in indices:
            if used[j]:
                continue
            ang2, a2, b2, c2, _ = line_eq(canon[j])
            ang_diff = abs(ang1 - ang2)
            if ang_diff > 90:
                ang_diff = 180 - ang_diff
            if ang_diff > 4.0:
                continue

            x1j, y1j, x2j, y2j, _, _ = canon[j]
            d1 = abs(a1 * x1j + b1 * y1j + c1)
            d2 = abs(a1 * x2j + b1 * y2j + c1)
            distance_limit=max(6.0,canon[i][4]*.4) if evidence_mask is None else max(1.0,max(canon[i][4],canon[j][4])*.6)
            if max(d1, d2) > distance_limit:
                continue

            p2_start = x1j * tx + y1j * ty
            p2_end = x2j * tx + y2j * ty
            if p2_start > p2_end:
                p2_start, p2_end = p2_end, p2_start

            gap = max(0.0, max(p1_start, p2_start) - min(p1_end, p2_end))

            if evidence_mask is not None:
                # Spatial tolerance is not proof of a common wall band. Prevent
                # averaging separate parallel walls or closing white openings.
                low,high=max(p1_start,p2_start),min(p1_end,p2_end)
                if high>=low:
                    projections=np.linspace(low,high,max(3,min(128,round(high-low)+1)))
                    anchor_projection=canon[i][0]*tx+canon[i][1]*ty
                    left=np.array(canon[i][:2])+((projections-anchor_projection)[:,None]*np.array([tx,ty]))
                    normal=np.array([a1,b1])
                    offset=np.mean([a1*x1j+b1*y1j+c1,a1*x2j+b1*y2j+c1])
                    corridor=np.array([left+normal*offset*t for t in np.linspace(0,1,5)])
                    xy=np.rint(corridor).astype(int)
                    if ((xy<0).any() or (xy[...,0]>=width).any() or (xy[...,1]>=height).any()
                            or np.mean(evidence_mask[xy[...,1],xy[...,0]]>0)<.95):continue
                elif gap>.5:
                    sample=np.linspace(p1_end,p2_start,max(3,math.ceil(gap)+1)) if p2_start>p1_end else np.linspace(p2_end,p1_start,max(3,math.ceil(gap)+1))
                    anchor_projection=canon[i][0]*tx+canon[i][1]*ty
                    xy=np.rint(np.array(canon[i][:2])+(sample-anchor_projection)[:,None]*np.array([tx,ty])).astype(int)
                    if ((xy<0).any() or (xy[:,0]>=width).any() or (xy[:,1]>=height).any()
                            or np.mean(evidence_mask[xy[:,1],xy[:,0]]>0)<.95):continue

            can_merge = False
            if gap <= max_gap:
                can_merge = True
            elif evidence_mask is not None and gap <= max(max_gap * 4, min(width, height) * 0.12):
                # Check if image evidence supports continuity across the gap
                gap_start = min(p1_end, p2_end)
                gap_end = max(p1_start, p2_start)
                num_gap_pts = max(3, int(round(gap)))
                t_samples = np.linspace(gap_start, gap_end, num_gap_pts)
                anchor_projection = canon[i][0] * tx + canon[i][1] * ty
                gx = np.round(canon[i][0] + (t_samples - anchor_projection) * tx).astype(int)
                gy = np.round(canon[i][1] + (t_samples - anchor_projection) * ty).astype(int)
                gx = np.clip(gx, 0, width - 1)
                gy = np.clip(gy, 0, height - 1)
                ink_support = np.mean(evidence_mask[gy, gx] > 0)
                if ink_support >= 0.95:
                    can_merge = True

            if can_merge:
                group.append(canon[j])
                used[j] = True
                p1_start = min(p1_start, p2_start)
                p1_end = max(p1_end, p2_end)

        all_pts = []
        thicknesses = []
        for g in group:
            all_pts.append((g[0], g[1]))
            all_pts.append((g[2], g[3]))
            thicknesses.append(g[4])

        pts_arr = np.array(all_pts, dtype=np.float32)
        fit_line = cv2.fitLine(pts_arr, cv2.DIST_L2, 0, 0.01, 0.01)
        vx, vy, x0, y0 = (float(v) for v in fit_line.flatten())

        t_vals = [(px - x0) * vx + (py - y0) * vy for px, py in all_pts]
        t_min = min(t_vals)
        t_max = max(t_vals)

        x_start = int(round(x0 + t_min * vx))
        y_start = int(round(y0 + t_min * vy))
        x_end = int(round(x0 + t_max * vx))
        y_end = int(round(y0 + t_max * vy))

        x_start = max(0, min(width - 1, x_start))
        y_start = max(0, min(height - 1, y_start))
        x_end = max(0, min(width - 1, x_end))
        y_end = max(0, min(height - 1, y_end))

        if (y_end, x_end) < (y_start, x_start):
            x_start, y_start, x_end, y_end = x_end, y_end, x_start, y_start

        length = math.hypot(x_end - x_start, y_end - y_start)
        if length > 0:
            avg_thickness = round(float(np.mean(thicknesses)), 2)
            merged.append((x_start, y_start, x_end, y_end, avg_thickness))

    merged.sort(key=lambda item: (item[1], item[0], item[3], item[2]))
    return merged


def _thinning_removal_tables():
    """Encode the unchanged Zhang-Suen predicates for all eight neighbors."""
    codes = np.arange(256, dtype=np.uint16)
    n = tuple(((codes >> bit) & 1).astype(np.uint8) for bit in range(8))
    neighbors = sum(n)
    transitions = sum(((n[i] == 0) & (n[(i + 1) % 8] == 1)).astype(np.uint8)
                      for i in range(8))
    common = (neighbors >= 2) & (neighbors <= 6) & (transitions == 1)
    tables = (common & (n[0] * n[2] * n[4] == 0) & (n[2] * n[4] * n[6] == 0),
              common & (n[0] * n[2] * n[6] == 0) & (n[0] * n[4] * n[6] == 0))
    for table in tables:
        table.setflags(write=False)
    return tables


_THINNING_REMOVAL_TABLES = _thinning_removal_tables()


def _thin_connected_strokes(mask: np.ndarray) -> np.ndarray:
    """Same synchronous thinning and 128-round bound; avoid inactive pixels."""
    work = np.pad((mask > 0).astype(np.uint8), 1)
    height, width = mask.shape
    x, y, box_width, box_height = cv2.boundingRect(work[1:-1, 1:-1])
    if not box_width:
        return np.zeros_like(mask, dtype=np.uint8)
    x0, x1, y0, y1 = x+1, x+box_width+1, y+1, y+box_height+1
    for _ in range(128):
        changed = False
        bx0, by0, bx1, by1 = width+1, height+1, 1, 1
        for phase in (0, 1):
            center = work[y0:y1, x0:x1]
            n = (work[y0-1:y1-1, x0:x1], work[y0-1:y1-1, x0+1:x1+1],
                 work[y0:y1, x0+1:x1+1], work[y0+1:y1+1, x0+1:x1+1],
                 work[y0+1:y1+1, x0:x1], work[y0+1:y1+1, x0-1:x1-1],
                 work[y0:y1, x0-1:x1-1], work[y0-1:y1-1, x0-1:x1-1])
            code = n[0].copy()
            for bit in range(1, 8):
                code |= n[bit] << bit
            remove = _THINNING_REMOVAL_TABLES[phase][code] & (center == 1)
            if np.any(remove):
                center[remove] = 0
                changed = True
                rows, cols = np.any(remove, axis=1), np.any(remove, axis=0)
                by0 = min(by0, y0+int(np.argmax(rows)))
                by1 = max(by1, y1-int(np.argmax(rows[::-1])))
                bx0 = min(bx0, x0+int(np.argmax(cols)))
                bx1 = max(bx1, x1-int(np.argmax(cols[::-1])))
        if not changed:
            return work[1:-1, 1:-1] * 255
        # Only neighbors of deletions can change eligibility. Two phase steps
        # can propagate two pixels; keep that halo and synchronous deletion.
        x0, x1 = max(1, bx0-2), min(width+1, bx1+2)
        y0, y1 = max(1, by0-2), min(height+1, by1+2)
    raise _error("THINNING_BUDGET_EXCEEDED")


def _is_repeated_grid_member(
    segment: tuple[int, int, int, int, float], image: np.ndarray,
) -> bool:
    """Require three equally spaced observed parallels on EACH side, not a wall guess."""
    x1, y1, x2, y2, thickness = segment
    height, width = image.shape
    length = math.hypot(x2 - x1, y2 - y1)
    minimum_pitch = max(8, thickness * 2.5, min(width, height) * 0.015)
    maximum_pitch = min(length / 3, min(width, height) * 0.12)
    if maximum_pitch < minimum_pitch:
        return False
    radius = math.ceil(maximum_pitch * 3.2)
    offsets = np.arange(-radius, radius + 1)
    t = np.linspace(0.1, 0.9, min(256, max(16, round(length))))
    nx, ny = -(y2 - y1) / length, (x2 - x1) / length
    xs = np.rint(x1 + t[None, :] * (x2 - x1) + offsets[:, None] * nx).astype(int)
    ys = np.rint(y1 + t[None, :] * (y2 - y1) + offsets[:, None] * ny).astype(int)
    valid = (xs >= 0) & (xs < width) & (ys >= 0) & (ys < height)
    observed = valid & (image[np.clip(ys, 0, height - 1), np.clip(xs, 0, width - 1)] == 0)
    support = observed.mean(axis=1)
    active = support >= 0.55
    starts = np.flatnonzero(active & ~np.r_[False, active[:-1]])
    ends = np.flatnonzero(active & ~np.r_[active[1:], False])
    peaks = np.array([float(np.average(offsets[a:b + 1], weights=support[a:b + 1]))
                      for a, b in zip(starts, ends)])
    # Scanned lines wander by a few pixels; estimate pitch from both neighbors
    # instead of multiplying one side's offset error through the whole lattice.
    pitches = [float((right - left) / 2) for left in peaks if left < 0
               for right in peaks if right > 0
               if abs(right + left) <= (right - left) * 0.15]
    for pitch in pitches:
        if not minimum_pitch <= pitch <= maximum_pitch:
            continue
        tolerance = max(2.0, pitch * 0.15)
        if all(np.any(np.abs(peaks - multiple * pitch) <= tolerance)
               for multiple in (-3, -2, -1, 1, 2, 3)):
            # Parallel office partitions alone are not a ceiling grid. Require
            # multiple transverse strokes continuing through the candidate.
            left = (offsets < -thickness) & (offsets >= -pitch)
            right = (offsets > thickness) & (offsets <= pitch)
            if not left.any() or not right.any():
                continue
            crossings = ((observed[left].mean(axis=0) >= 0.55)
                         & (observed[right].mean(axis=0) >= 0.55))
            positions = t[crossings] * length
            if positions.size > 1 and positions[-1] - positions[0] >= pitch:
                return True
    return False


def _parallel_ink_runs(segment, image: np.ndarray):
    """Bounded original-pixel transverse profile for sustained parallel ink."""
    x1, y1, x2, y2, thickness = segment
    height, width = image.shape
    length = math.hypot(x2 - x1, y2 - y1)
    if length <= 0:
        return np.array([]), np.array([]), np.array([])
    radius = max(2, round(thickness * 1.5))
    offsets = np.arange(-radius, radius + 1)
    t = np.linspace(0.2, 0.8, 64)
    dx, dy = (x2 - x1) / length, (y2 - y1) / length
    xs = np.rint(x1 + t[None, :] * (x2 - x1) - offsets[:, None] * dy).astype(int)
    ys = np.rint(y1 + t[None, :] * (y2 - y1) + offsets[:, None] * dx).astype(int)
    valid = (xs >= 0) & (xs < width) & (ys >= 0) & (ys < height)
    support = (valid & (image[np.clip(ys, 0, height - 1), np.clip(xs, 0, width - 1)] == 0)).mean(axis=1)
    active = support > 0.65
    starts = np.flatnonzero(active & ~np.r_[False, active[:-1]])
    ends = np.flatnonzero(active & ~np.r_[active[1:], False])
    widths = ends - starts + 1
    centers = (offsets[starts] + offsets[ends]) / 2
    gaps = starts[1:] - ends[:-1] - 1
    return widths, centers, gaps


def _regular_thin_parallel_bars(segment, image: np.ndarray) -> bool:
    widths, centers, gaps = _parallel_ink_runs(segment, image)
    if len(widths) < 3:
        return False
    spacing = np.diff(centers)
    return bool(max(widths) <= max(2, segment[4] * .3)
                and max(widths) <= min(widths) * 2
                and np.all(gaps >= min(widths))
                and max(spacing) <= min(spacing) * 1.25
                and centers[0] < 0 < centers[-1])


def _has_compact_parallel_bars(segment, image: np.ndarray) -> bool:
    """Reject compact bar glyphs, not short solid or double-outline wall strokes."""
    x1, y1, x2, y2, thickness = segment
    length = math.hypot(x2 - x1, y2 - y1)
    if length <= 0 or length > min(image.shape) * .16:
        return False
    widths, centers, gaps = _parallel_ink_runs(segment, image)
    # Three equally thin, separated bars are a compact fixture pattern. Closing
    # can fill their gaps into one apparent wall band; inspect original pixels,
    # not that manufactured band. A solid stroke or two wall outlines do not
    # satisfy this evidence, and long parallel partitions remain untouched.
    if len(widths) == 3:
        spacing = np.diff(centers)
        if (abs(centers[1]) <= thickness * .5
                and max(widths) <= max(2, length * .05)
                and max(widths) <= min(widths) * 2
                and np.all(gaps >= min(widths))
                and max(spacing) <= min(spacing) * 1.25):
            return True
        # Scanned fluorescent/troffer glyphs can have one dark filled body and
        # only one thin outline on each side, rather than two companion bars.
        # Require a compact, centered, symmetric three-stripe pattern; a plain
        # solid wall and an empty double-outline wall still lack this evidence.
        if (abs(centers[1]) <= thickness * .5
                and widths[1] >= max(8, thickness * .4)
                and max(widths[0], widths[2]) <= widths[1] / 3
                and np.all(gaps >= 1)
                and max(spacing) <= min(spacing) * 1.25
                and length <= thickness * 6):
            return True
    # A fixture does not change identity when the surrounding drawing is cropped
    # more tightly. Beyond the old page-relative limit, require a compact body
    # aspect ratio as well as the full two-companion-on-each-side evidence.
    if length > min(image.shape) * .10 and length > thickness * 6:
        return False
    if len(widths) < 5:
        return False
    main = int(np.argmax(widths))
    if main < 2 or main > len(widths) - 3:
        return False
    center = centers[main]
    companions = np.r_[widths[main - 2:main], widths[main + 1:main + 3]]
    # One-pixel outer strokes survive native scan thresholding; requiring two
    # made the same visible glyph pass at 2x but fail at its original resolution.
    return bool(abs(center) <= thickness * 0.5 and widths[main] >= 8
                and np.all(companions >= 1) and np.all(companions <= widths[main] / 3))


def _has_compact_annotated_outline(segment, image: np.ndarray) -> bool:
    """Identify a short closed glyph box using its observed interior mark.

    Plain hollow walls and full-width wiring crossings lack a localized partial-
    width mark. Inspect original pixels after wall fitting so rejecting a glyph
    cannot change the votes or thickness statistics of surrounding walls.
    """
    x1, y1, x2, y2, thickness = segment
    length = math.hypot(x2-x1, y2-y1)
    if length <= 0 or length > min(image.shape) * .16:
        return False
    widths, centers, _ = _parallel_ink_runs(segment, image)
    if len(widths) != 2 or not centers[0] < 0 < centers[1]:
        return False
    separation = centers[1]-centers[0]
    if (not 3 <= length/separation <= 12 or max(widths) > separation*.3
            or max(widths) > min(widths)*2):
        return False
    low = centers[0]+widths[0]/2+.5
    high = centers[1]-widths[1]/2-.5
    if high-low < 2:
        return False
    across = np.linspace(low, high, max(3, math.floor(high-low)+1))
    padding = max(2, math.ceil(min(thickness*.6,length*.2)))
    along = np.arange(-padding, math.ceil(length)+padding+1, dtype=float)
    dx, dy = (x2-x1)/length, (y2-y1)/length
    xs = np.rint(x1+along[:,None]*dx-across[None,:]*dy).astype(int)
    ys = np.rint(y1+along[:,None]*dy+across[None,:]*dx).astype(int)
    if ((xs<0)|(xs>=image.shape[1])|(ys<0)|(ys>=image.shape[0])).any():
        return False
    occupied = np.mean(image[ys,xs]==0, axis=1)
    # A rasterized transverse cap can stagger by a pixel along the axis. Search
    # that small ORIGINAL-pixel neighborhood at caps only; keep interior marks
    # undilated so plain wiring crossings do not acquire glyph-like texture.
    cap_ink = image[ys,xs]==0
    jitter = max(1, math.floor(max(widths)/2))
    cap_support = cap_ink.copy()
    for offset in range(1, jitter+1):
        cap_support[offset:] |= cap_ink[:-offset]
        cap_support[:-offset] |= cap_ink[offset:]
    cap_occupied = np.mean(cap_support, axis=1)
    first = np.flatnonzero((np.abs(along)<=padding)&(cap_occupied>=.8))
    last = np.flatnonzero((np.abs(along-length)<=padding)&(cap_occupied>=.8))
    if first.size == 0 or last.size == 0:
        return False
    start_cap = along[first[np.argmin(np.abs(along[first]))]]
    end_cap = along[last[np.argmin(np.abs(along[last]-length))]]
    margin = max(2, math.ceil(max(widths)))
    interior = (along>start_cap+margin)&(along<end_cap-margin)
    # Isolated raster-edge pixels are insufficient interior glyph evidence.
    partial = along[interior&(occupied>=.2)&(occupied<.8)]
    minimum_mark = max(3, math.ceil(max(widths)*2))
    if len(partial) < minimum_mark:
        return False
    # A small number/mark occupies one bounded part of the box. Repeated or
    # continuous hatching and dispersed crossings are insufficient evidence.
    clusters = np.split(partial,
        np.flatnonzero(np.diff(partial)>max(2,math.ceil(max(widths)*1.5)))+1)
    clusters = [cluster for cluster in clusters if len(cluster)>=max(2,max(widths))]
    marked_rows = sum(len(cluster) for cluster in clusters)
    for cluster in clusters:
        mark_span = cluster[-1]-cluster[0]+1
        if (len(cluster) >= minimum_mark and len(cluster) >= marked_rows*.65
                and mark_span <= min(length*.45,separation*2.5)
                and len(cluster)/mark_span >= .5):
            # Rasterized wires crossing a hollow wall also leave partial rows.
            # An interior glyph must include ink beyond those observed straight
            # crossings. Check both exterior flanks with one-pixel scan jitter.
            crossing = np.ones(cluster.shape, dtype=bool)
            for edge, side in ((centers[0],-1),(centers[1],1)):
                flank = edge + side*np.linspace(separation*.5,separation*2,
                                               min(64,max(3,math.ceil(separation*1.5))))
                observed = np.zeros((len(cluster),len(flank)), dtype=bool)
                for jitter_offset in (-1,0,1):
                    lx = np.rint(x1+(cluster[:,None]+jitter_offset)*dx-flank[None,:]*dy).astype(int)
                    ly = np.rint(y1+(cluster[:,None]+jitter_offset)*dy+flank[None,:]*dx).astype(int)
                    valid = (lx>=0)&(lx<image.shape[1])&(ly>=0)&(ly<image.shape[0])
                    if not valid.all():
                        return False
                    observed |= image[ly,lx]==0
                crossing &= observed.mean(axis=1)>=.65
            if not crossing.all():
                return True
    return False


def _has_intermittent_middle_bar(segment,image):
    """Three stripes qualify only when the observed middle stroke has real gaps."""
    widths,centers,_ = _parallel_ink_runs(segment,image)
    if len(widths) != 3:
        return False
    x1,y1,x2,y2,_ = segment
    length = math.hypot(x2-x1,y2-y1)
    nx,ny = -(y2-y1)/length,(x2-x1)/length
    t = np.linspace(.1,.9,64)
    middle_ink = np.zeros(t.shape,dtype=bool)
    for offset in (centers[1]-1,centers[1],centers[1]+1):
        xs = np.rint(x1+t*(x2-x1)+nx*offset).astype(int)
        ys = np.rint(y1+t*(y2-y1)+ny*offset).astype(int)
        if ((xs<0)|(xs>=image.shape[1])|(ys<0)|(ys>=image.shape[0])).any():
            return False
        middle_ink |= image[ys,xs]==0
    return float(np.mean(~middle_ink)) >= .1
